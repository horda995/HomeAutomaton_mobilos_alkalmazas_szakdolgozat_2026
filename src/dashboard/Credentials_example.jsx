// Local Mosquitto, WebSocket + TLS listener (the ESP uses mqtts://192.168.1.100:8883).
// The previous broker address is kept below as OldMqttHost.
export const MqttHost = "wss://192.168.1.100:8884/mqtt";
// Same MQTT login as the ESP (MQTT_USERNAME / MQTT_PASSWORD in the firmware's credentials.h)
export const MqttUser = "szakdolgozat";
export const MqttPassword = "szakdolgoza";
export const MqttTopic = "/topic/MCU_data";
