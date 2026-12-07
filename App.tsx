import 'react-native-gesture-handler';
import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ActivityIndicator, Linking, Alert, Image, Text, Platform } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { parseRecoveryInputAndSession } from './src/services/authService';
import { initNetworkMonitoring } from './src/services/networkService';
import { syncOfflineQueue } from './src/services/offlineQueueService';
import type { RootStackParamList } from './src/types';

import LoginScreen from './src/screens/LoginScreen';
import HomeScreen from './src/screens/HomeScreen';
import LoansScreen from './src/screens/LoansScreen';
import AddExpenseScreen from './src/screens/AddExpenseScreen';
import StatsScreen from './src/screens/StatsScreen';
import HouseholdScreen from './src/screens/HouseholdScreen';

const Stack = createNativeStackNavigator<RootStackParamList>();

const linking = {
  prefixes: ['mibilletera://', 'https://mibilletera.app'],
  config: {
    screens: {
      Home: '',
      Loans: 'loans',
      AddExpense: 'add',
      Stats: 'stats',
      Household: 'household',
      Login: 'login',
    },
  },
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session: activeSession } }) => {
        if (isMounted) {
          setSession(activeSession);
          setLoading(false);
        }
      })
      .catch(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (isMounted) {
        setSession(nextSession);
        if (event === 'PASSWORD_RECOVERY') {
          Alert.alert(
            'Sesión de recuperación activa',
            'Ve a la pestaña Hogar → Cuenta y Seguridad → Cambiar contraseña para guardar tu nueva contraseña.',
          );
        }
      }
    });

    const handleDeepLinkUrl = async (url: string | null) => {
      if (!url) {
        return;
      }
      if (
        url.includes('access_token=') ||
        url.includes('token_hash=') ||
        url.includes('type=recovery')
      ) {
        try {
          await parseRecoveryInputAndSession(url);
          Alert.alert(
            'Enlace verificado',
            'Tu cuenta ha sido recuperada. Ve a Hogar → Cuenta y Seguridad → Cambiar contraseña para definir tu nueva clave.',
          );
        } catch {
          // Non-fatal if link already consumed
        }
      }
    };

    Linking.getInitialURL()
      .then((initialUrl) => {
        handleDeepLinkUrl(initialUrl);
      })
      .catch(() => {});

    const urlSubscription = Linking.addEventListener('url', (event) => {
      handleDeepLinkUrl(event.url);
    });

    const stopNetworkMonitor = initNetworkMonitoring(() => {
      syncOfflineQueue().catch(() => {});
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      urlSubscription.remove();
      stopNetworkMonitor();
    };
  }, []);

  if (loading) {
    return (
      <SafeAreaProvider>
        <View
          style={styles.loadingContainer}
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Cargando aplicación"
        >
          <Image
            source={require('./assets/icon.png')}
            style={styles.loadingLogo}
            accessibilityIgnoresInvertColors
          />
          <Text style={styles.loadingBrand}>Mi Billetera</Text>
          <ActivityIndicator size="large" color="#10B981" style={{ marginTop: 18 }} />
        </View>
      </SafeAreaProvider>
    );
  }

  const appShell = (
    <SafeAreaProvider>
      <NavigationContainer linking={linking}>
        <Stack.Navigator>
          {session && session.user ? (
            <>
              <Stack.Screen
                name="Home"
                component={HomeScreen}
                options={{ headerShown: false, animation: 'fade' }}
              />
              <Stack.Screen
                name="Loans"
                component={LoansScreen}
                options={{ headerShown: false, animation: 'fade' }}
              />
              <Stack.Screen
                name="AddExpense"
                component={AddExpenseScreen}
                options={{ title: 'Nuevo Gasto', presentation: 'modal' }}
              />
              <Stack.Screen
                name="Stats"
                component={StatsScreen}
                options={{ headerShown: false, animation: 'fade' }}
              />
              <Stack.Screen
                name="Household"
                component={HouseholdScreen}
                options={{ headerShown: false, animation: 'fade' }}
              />
            </>
          ) : (
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              options={{ headerShown: false }}
            />
          )}
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );

  if (Platform.OS === 'web') {
    return (
      <View style={styles.webOuterBackdrop}>
        <View style={styles.webMobileShell}>{appShell}</View>
      </View>
    );
  }

  return appShell;
}

const styles = StyleSheet.create({
  webOuterBackdrop: {
    flex: 1,
    backgroundColor: '#0D1117',
    alignItems: 'center',
  },
  webMobileShell: {
    flex: 1,
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#F2F2F7',
    overflow: 'hidden',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#0D1117',
  },
  loadingLogo: {
    width: 96,
    height: 96,
    borderRadius: 24,
    marginBottom: 14,
  },
  loadingBrand: {
    color: '#F8FAFC',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
});
