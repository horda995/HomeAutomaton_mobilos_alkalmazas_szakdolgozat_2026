// Start screen: the dashboard from src/dashboard/App.jsx (ported from the old CLI app).
import { View } from "react-native";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import App from "../dashboard/App";

const BAR_COLOR = "#0f0f0f"; // card colour
const BACKGROUND_COLOR = "#242424"; // same as the config page

export default function Index() {
  const insets = useSafeAreaInsets();

  // Same font names as the old app had linked in, so App.jsx didn't need changes
  const [fontsLoaded] = useFonts({
    "Oswald-Medium": require("./assets/fonts/Oswald-Medium.ttf"),
    icomoon: require("./assets/fonts/icomoon.ttf"), // weather icons
    FontAwesome: require("react-native-vector-icons/Fonts/FontAwesome.ttf"),
    MaterialCommunityIcons: require("react-native-vector-icons/Fonts/MaterialCommunityIcons.ttf"),
  });

  if (!fontsLoaded) return null;

  // Android draws edge-to-edge now. Keep the dashboard in the safe area and colour the bars.
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: BACKGROUND_COLOR,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <StatusBar style="light" />
      <App />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: insets.top, backgroundColor: BAR_COLOR }} />
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: insets.bottom, backgroundColor: BAR_COLOR }} />
    </View>
  );
}
