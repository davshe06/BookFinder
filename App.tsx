import 'react-native-url-polyfill/auto';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useColorScheme } from 'react-native';
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SessionProvider, useSession } from './src/context/SessionContext';
import { useSync } from './src/hooks/useSync';
import { AppNavigator } from './src/navigation';

// Sync and the in-memory scan index run at app level so they stay alive
// regardless of which tab is showing.
function SyncManager() {
  const { session } = useSession();
  useSync(session?.listId ?? null);
  return null;
}

export default function App() {
  const scheme = useColorScheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SessionProvider>
        <SyncManager />
        <NavigationContainer theme={scheme === 'dark' ? DarkTheme : DefaultTheme}>
          <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
          <AppNavigator />
        </NavigationContainer>
      </SessionProvider>
    </GestureHandlerRootView>
  );
}
