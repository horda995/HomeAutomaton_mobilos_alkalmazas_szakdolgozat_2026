/**
 * Dashboard for the ESP32 window opener: room and weather data, mode, desired temperature
 * and the window buttons. Mode, temperature and window state always come from the device.
 *
 * Buttons: « » full close/open, ▼ ▲ move while held, ■ stop. Any of them switches to manual.
 * The dot in the first card is green while the device is sending.
 *
 * To the device (/topic/phoneData), every field optional:
 *   {"phoneData": {"command": "open"|"close"|"stop"|"jog_open"|"jog_close"|"status",
 *                  "isAuto": 0|1, "desiredTemperature": 10..30}}
 * "status" just asks for fresh data, sent on connect and when the app comes back on screen.
 */
import React, { useState, useEffect, useRef } from 'react';
import { StyleSheet, View, Text, Pressable, Animated, AppState } from 'react-native';
import FontAwesome from 'react-native-vector-icons/FontAwesome';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { Slider } from '@miblanchard/react-native-slider';
import WeatherIcon from './weatherIcon';
import mqtt from 'precompiled-mqtt';
import { MqttHost, MqttTopic, MqttUser, MqttPassword } from './Credentials';

const PHONE_TOPIC = '/topic/phoneData';
const JOG_REPEAT_MS = 300;        // the device stops 1 s after the last jog
const LOCAL_CHANGE_HOLD_MS = 6000; // ignore the device's old value for a bit after a change
const ACCENT = '#bba96d';
const OFFLINE_AFTER_MS = 5000;     // the device sends every second
const LED_ON = '#3ecf5a';
const LED_OFF = '#e5484d';


// One connection for the app's lifetime. Local Mosquitto over wss://, the CA is trusted
// through plugins/withMqttCa.js.
const client = mqtt.connect(MqttHost, {
  username: MqttUser,
  password: MqttPassword,
  reconnectPeriod: 5000,
});

const WINDOW_STATE_TEXT = {
  open: 'Open',
  closed: 'Closed',
  partial: 'Partly open',
  opening: 'Opening…',
  closing: 'Closing…',
  unknown: 'Unknown',
};

const publish = (phoneData) => {
  client.publish(PHONE_TOPIC, JSON.stringify({ phoneData }));
};

// Ask for fresh data. If we're offline the auto-reconnect will ask on 'connect'.
// Don't call client.reconnect() here: during the first connect it opens a second connection
// with the same client id and the broker keeps kicking one of them.
const requestStatus = () => {
  if (client.connected) publish({ command: 'status' });
};

// Case-insensitive substring check
const contains = (text, word) => String(text).toLowerCase().includes(word);

// Window button: onTap for a tap, onHoldStart/onHoldEnd for hold-to-move
const WindowButton = ({ icon, disabled, highlighted, onTap, onHoldStart, onHoldEnd }) => (
  <Pressable
    disabled={disabled}
    onPress={onTap}
    onPressIn={onHoldStart}
    onPressOut={onHoldEnd}
    style={({ pressed }) => [styles.button, highlighted && styles.buttonHighlighted, pressed && styles.buttonPressed]}
  >
    {({ pressed }) => (
      <MaterialCommunityIcons name={icon} style={[styles.buttonIcon, pressed && styles.buttonContentPressed]} />
    )}
  </Pressable>
);

const App = () => {
  // From the device
  const [internalTemperature, setInternalTemperature] = useState(0);
  const [internalHumidity, setInternalHumidity] = useState(0);
  const [co2, setCo2] = useState(0);
  const [weatherTemperature, setWeatherTemperature] = useState(0);
  const [weatherHumidity, setWeatherHumidity] = useState(0);
  const [weatherWindSpeed, setWeatherWindSpeed] = useState(0);   // m/s
  const [weatherWindDeg, setWeatherWindDeg] = useState(0);
  const [weatherWarnings, setWeatherWarnings] = useState('');
  const [weatherWarningsDesc, setWeatherWarningsDesc] = useState('');

  // Device state
  const [isAuto, setIsAuto] = useState(0);
  const [desiredTemp, setDesiredTemp] = useState(20);
  const [windowState, setWindowState] = useState('unknown');

  const [rotation] = useState(() => new Animated.Value(0));

  // Ignore the device's value until then, so the slider doesn't jump back
  const autoHoldUntil = useRef(0);
  const tempHoldUntil = useRef(0);
  const jogTimer = useRef(null);

  // Status LED
  const lastMessageAt = useRef(0);
  const [online, setOnline] = useState(false);

  // MQTT
  useEffect(() => {
    const onConnect = () => {
      console.log('Successfully connected to the MQTT broker!');
      publish({ command: 'status' });
    };
    const onError = (error) => console.log('MQTT error:', error?.message ?? error);
    const onClose = () => {
      console.log('MQTT connection closed (reconnecting)');
      setOnline(false);
    };
    const onMessage = (topic, payload) => {
      let data;
      try {
        data = JSON.parse(payload.toString());
      } catch (error) {
        console.log('JSON parse error', error);
        return;
      }
      lastMessageAt.current = Date.now();
      setOnline(true);
      const internal = data.internal_data ?? {};
      const weather = data.weather_data ?? {};
      const now = Date.now();

      if (internal.internal_temperature !== undefined) setInternalTemperature(internal.internal_temperature);
      if (internal.internal_humidity !== undefined) setInternalHumidity(internal.internal_humidity);
      if (internal.co2 !== undefined) setCo2(internal.co2);
      if (internal.window_state !== undefined) setWindowState(internal.window_state);
      if (internal.is_auto !== undefined && now > autoHoldUntil.current) setIsAuto(internal.is_auto);
      if (internal.desired_temperature !== undefined && now > tempHoldUntil.current) setDesiredTemp(internal.desired_temperature);

      if (weather.weather_temperature !== undefined) setWeatherTemperature(weather.weather_temperature);
      if (weather.weather_humidity !== undefined) setWeatherHumidity(weather.weather_humidity);
      if (weather.weather_wind_speed !== undefined) setWeatherWindSpeed(weather.weather_wind_speed);
      if (weather.weather_wind_deg !== undefined) setWeatherWindDeg(weather.weather_wind_deg);
      if (weather.weather_alert_event !== undefined) setWeatherWarnings(String(weather.weather_alert_event));
      if (weather.weather_alert_description !== undefined) setWeatherWarningsDesc(String(weather.weather_alert_description));
    };

    client.on('connect', onConnect);
    client.on('error', onError);
    client.on('close', onClose);
    client.on('message', onMessage);
    client.subscribe(MqttTopic, (error) => {
      if (error) console.log('MQTT subscription error:', error);
    });

    // Back on screen: get fresh data
    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') requestStatus();
    });
    // Already connected, e.g. after a live reload
    if (client.connected) publish({ command: 'status' });

    // LED goes red when the device goes quiet
    const watchdog = setInterval(() => {
      setOnline(client.connected && Date.now() - lastMessageAt.current < OFFLINE_AFTER_MS);
    }, 1000);

    return () => {
      clearInterval(watchdog);
      appStateSub.remove();
      client.removeListener('connect', onConnect);
      client.removeListener('error', onError);
      client.removeListener('close', onClose);
      client.removeListener('message', onMessage);
      if (jogTimer.current) clearInterval(jogTimer.current);
    };
  }, []);

  // Wind direction arrow
  useEffect(() => {
    Animated.timing(rotation, {
      toValue: weatherWindDeg,
      duration: 300,
      useNativeDriver: true,
    }).start();
  }, [weatherWindDeg, rotation]);

  const spin = rotation.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  // Weather warnings
  const alertEvent = weatherWarnings;
  const alertDesc = weatherWarningsDesc;
  const warningColor =
    contains(alertEvent, 'red') ? 'firebrick' :
    contains(alertEvent, 'orange') ? 'darkorange' :
    contains(alertEvent, 'yellow') ? 'gold' : 'lightgray';
  // The type is usually in the event ("Fog yellow"), sometimes only in the description
  const alertText = `${alertEvent} ${alertDesc}`;
  const snow = contains(alertText, 'snow') || contains(alertText, 'blizzard');
  const storm = contains(alertText, 'thunderstorm');
  const fog = contains(alertText, 'fog');
  const wind = contains(alertText, 'wind');
  const rain = contains(alertText, 'rain');
  const hail = contains(alertText, 'hail');
  const sleet = contains(alertText, 'sleet');
  const highTemp = contains(alertEvent, 'high temperature');
  const lowTemp = contains(alertEvent, 'low temperature');
  // Smaller icons when there are many
  const warningCount = [snow, storm, fog, wind, rain, hail, sleet, highTemp, lowTemp].filter(Boolean).length;
  const warningIcon = [styles.icons, warningCount > 6 ? { fontSize: 26 } : warningCount > 4 ? { fontSize: 34 } : null];

  // Mode and temperature
  const setMode = (auto) => {
    autoHoldUntil.current = Date.now() + LOCAL_CHANGE_HOLD_MS;
    setIsAuto(auto);
    publish({ isAuto: auto });
  };

  const sendDesiredTemp = (value) => {
    tempHoldUntil.current = Date.now() + LOCAL_CHANGE_HOLD_MS;
    setDesiredTemp(value);
    publish({ desiredTemperature: value });
  };

  // Window commands
  const windowCommand = (command) => {
    autoHoldUntil.current = Date.now() + LOCAL_CHANGE_HOLD_MS;
    setIsAuto(0);
    publish({ command });
  };

  const startJog = (command) => {
    if (jogTimer.current) clearInterval(jogTimer.current);
    windowCommand(command);
    jogTimer.current = setInterval(() => publish({ command }), JOG_REPEAT_MS);
  };

  const stopJog = () => {
    if (!jogTimer.current) return;
    clearInterval(jogTimer.current);
    jogTimer.current = null;
    publish({ command: 'stop' });
  };

  const windowOpen = windowState === 'open' || windowState === 'partial' || windowState === 'opening';
  const moving = windowState === 'opening' || windowState === 'closing';
  const autoActive = isAuto === 1;

  return (
    <>
      <View style={styles.container}>
        <View style={[styles.elements, {flex: 1}]}>
          {/* Status LED */}
          <View
            style={[styles.statusLed, { backgroundColor: online ? LED_ON : LED_OFF, shadowColor: online ? LED_ON : LED_OFF }]}
            accessibilityLabel={online ? 'Device online' : 'Device offline'}
          />
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <MaterialCommunityIcons name='home-thermometer-outline' style={styles.icons} />
            </View>
            <Text style={styles.font}>
              {internalTemperature.toFixed(1)} °C
            </Text>
          </View>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <WeatherIcon name='wi-humidity' style={styles.icons} />
            </View>
            <Text style={styles.font}>
              {internalHumidity.toFixed(0)} %
            </Text>
          </View>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <MaterialCommunityIcons name='molecule-co2' style={styles.icons} />
            </View>
            <Text style={styles.font}>
              {co2} ppm
            </Text>
          </View>
        </View>
        <View style={[styles.elements, {flex: 1.2}]}>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <WeatherIcon name='wi-thermometer' style={styles.icons} />
            </View>
            <Text style={styles.font}>
              {(weatherTemperature).toFixed(1)} °C
            </Text>
          </View>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <WeatherIcon name='wi-humidity' style={styles.icons} />
            </View>
            <Text style={styles.font}>
              {weatherHumidity} %
            </Text>
          </View>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <MaterialCommunityIcons name='windsock' style={styles.icons} />
            </View>
            <View style={[styles.highlight, {alignItems: 'flex-end'}, {flexDirection: 'row'}]}>
              <Animated.View style={[styles.highlight, {alignItems: 'flex-end'}, { transform: [{ rotate: spin }] } ]}>
                <MaterialCommunityIcons name='arrow-up-thin' style={[styles.icons, {paddingRight: 5}]} />
              </Animated.View>
              <Text style={styles.font}>
                {(weatherWindSpeed * 3.6).toFixed(1)} km/h
              </Text>
            </View>
          </View>
          <View style={styles.subelements}>
            <View style={styles.highlight}>
              <FontAwesome name='exclamation-triangle' style={[styles.icons, {fontSize: 37}, {color: warningColor}]} />
            </View>
            <View style={{justifyContent: 'flex-end', alignItems: 'center', flexDirection: 'row', flexShrink: 1}}>
              {/* keeps the row height without warnings */}
              {warningCount === 0 && <WeatherIcon name='wi-snow' style={[styles.icons, {opacity: 0}]} />}
              {snow && <WeatherIcon name='wi-snow' style={warningIcon} />}
              {storm && <WeatherIcon name='wi-thunderstorm' style={warningIcon} />}
              {fog && <WeatherIcon name='wi-fog' style={warningIcon} />}
              {wind && <WeatherIcon name='wi-strong-wind' style={warningIcon} />}
              {rain && <WeatherIcon name='wi-rain' style={warningIcon} />}
              {hail && <WeatherIcon name='wi-hail' style={warningIcon} />}
              {sleet && <WeatherIcon name='wi-sleet' style={warningIcon} />}
              {highTemp && <WeatherIcon name='wi-thermometer' style={warningIcon} />}
              {lowTemp && <WeatherIcon name='wi-thermometer-exterior' style={warningIcon} />}
            </View>
          </View>

        </View>
        <View style={[styles.elements, styles.controlCard]}>
          {/* Mode: Auto | Manual */}
          <View style={styles.segment}>
            {[['Auto', 1], ['Manual', 0]].map(([label, value]) => {
              const active = isAuto === value;
              return (
                <Pressable
                  key={label}
                  onPress={() => !active && setMode(value)}
                  style={[styles.segmentItem, active && styles.segmentItemActive]}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {/* Desired temperature, dimmed in manual */}
          <View style={[styles.controlSection, !autoActive && styles.inactive]}>
            <View style={styles.controlRow}>
              <MaterialCommunityIcons name='thermostat' style={styles.controlIcon} />
              <View style={styles.sliderBox}>
                <Slider
                  step={1}
                  minimumValue={10}
                  maximumValue={30}
                  value={desiredTemp}
                  onValueChange={value => {
                    // don't let incoming data reset the slider while dragging
                    tempHoldUntil.current = Date.now() + LOCAL_CHANGE_HOLD_MS;
                    setDesiredTemp(value[0]);
                  }}
                  onSlidingComplete={value => sendDesiredTemp(value[0])}
                  thumbTintColor={ACCENT}
                  minimumTrackTintColor={ACCENT}
                  disabled={!autoActive}
                />
              </View>
              <Text style={styles.controlValue}>{desiredTemp} °C</Text>
            </View>
          </View>

          {/* Window state and buttons, dimmed in auto */}
          <View style={[styles.controlSection, autoActive && styles.inactive]}>
            <View style={styles.controlRow}>
              <MaterialCommunityIcons
                name={windowOpen ? 'window-open-variant' : 'window-closed-variant'}
                style={styles.controlIcon}
              />
              <Text style={[styles.controlValue, moving && {color: ACCENT}]}>
                {WINDOW_STATE_TEXT[windowState] ?? windowState}
              </Text>
            </View>
            <View style={styles.buttonRow}>
              <WindowButton icon='chevron-double-down' disabled={autoActive}
                highlighted={windowState === 'closing'} onTap={() => windowCommand('close')} />
              <WindowButton icon='arrow-down-bold' disabled={autoActive}
                onHoldStart={() => startJog('jog_close')} onHoldEnd={stopJog} />
              <WindowButton icon='stop' disabled={autoActive}
                onTap={() => windowCommand('stop')} />
              <WindowButton icon='arrow-up-bold' disabled={autoActive}
                onHoldStart={() => startJog('jog_open')} onHoldEnd={stopJog} />
              <WindowButton icon='chevron-double-up' disabled={autoActive}
                highlighted={windowState === 'opening'} onTap={() => windowCommand('open')} />
            </View>
            <Text style={styles.hint}>« » tap: fully  ·  ▼ ▲ hold: move</Text>
          </View>
        </View>
      </View>
    </>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: 5,
    flexDirection: 'column',
  },

  elements: {
    padding: 20,
    paddingLeft: 30,
    paddingRight: 30,
    borderRadius: 35,
    backgroundColor: '#0f0f0f',
    margin: 5,
    flexDirection: 'column',
    justifyContent: 'center',
    flexWrap: 'nowrap',
  },

  subelements: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems:'center',
  },

  sliderelement: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  icons: {
    fontSize: 45,
    alignSelf: 'center',
    color: 'lightgray',
    verticalAlign: 'middle',
  },

  font: {
    color: 'white',
    fontSize: 35,
    fontFamily: 'Oswald-Medium',
    alignSelf: 'center',
    verticalAlign: 'middle',
  },

  highlight: {
    justifyContent: 'center',
    alignItems: 'center',
  },

  statusLed: {
    position: 'absolute',
    top: 18,
    left: 24,
    width: 12,
    height: 12,
    borderRadius: 6,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },

  controlCard: {
    // Fits its content, the other cards share the rest
    flex: 0,
    paddingTop: 16,
    paddingBottom: 12,
  },

  sliderBox: {
    flex: 1,
    marginHorizontal: 14,
  },

  segment: {
    flexDirection: 'row',
    backgroundColor: '#1f1f1f',
    borderRadius: 20,
    padding: 4,
  },

  segmentItem: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 16,
    alignItems: 'center',
  },

  segmentItemActive: {
    backgroundColor: ACCENT,
  },

  segmentText: {
    color: 'lightgray',
    fontSize: 20,
    fontFamily: 'Oswald-Medium',
  },

  segmentTextActive: {
    color: '#0f0f0f',
  },

  controlSection: {
    paddingTop: 8,
  },

  inactive: {
    opacity: 0.35,
  },

  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  controlIcon: {
    fontSize: 38,
    color: 'lightgray',
  },

  controlValue: {
    color: 'white',
    fontSize: 30,
    fontFamily: 'Oswald-Medium',
  },

  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
  },

  button: {
    flex: 1,
    marginHorizontal: 3,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#1f1f1f',
    alignItems: 'center',
  },

  buttonHighlighted: {
    borderColor: ACCENT,
  },

  buttonPressed: {
    backgroundColor: ACCENT,
  },

  buttonIcon: {
    fontSize: 28,
    color: 'lightgray',
  },

  buttonContentPressed: {
    color: '#0f0f0f',
  },

  hint: {
    color: 'grey',
    fontSize: 12,
    textAlign: 'center',
    paddingTop: 6,
  },
});

export default App;
