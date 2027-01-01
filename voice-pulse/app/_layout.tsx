import { InterestProvider } from '../lib/interest-context';
import { Stack } from 'expo-router';
import { TamaguiProvider } from 'tamagui';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import tamaguiConfig from '../tamagui.config';
import { AuthProvider } from '../lib/auth-context';
import AppNavigation from '../components/AppNavigation';
export default function RootLayout() {
  return <TamaguiProvider config={tamaguiConfig} defaultTheme="light"><SafeAreaProvider><AuthProvider>
    <InterestProvider><AppNavigation><Stack screenOptions={{ headerShown: false }} /></AppNavigation></InterestProvider>
  </AuthProvider></SafeAreaProvider></TamaguiProvider>;
}
