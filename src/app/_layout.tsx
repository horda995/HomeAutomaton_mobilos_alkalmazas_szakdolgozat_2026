import { Stack } from "expo-router";

export default function RootLayout() {
  // No header, it's a single full-screen dashboard
  return <Stack screenOptions={{ headerShown: false }} />;
}
