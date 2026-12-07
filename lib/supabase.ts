import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Configure .env before starting the app.',
  );
}

const SECURE_STORE_CHUNK_SIZE = 1800;

async function clearSecureChunks(key: string): Promise<void> {
  const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
  const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
  if (Number.isFinite(count) && count > 0) {
    await Promise.all(
      Array.from({ length: count }, (_, idx) =>
        SecureStore.deleteItemAsync(`${key}__chunk_${idx}`).catch(() => {}),
      ),
    );
  }
  await SecureStore.deleteItemAsync(`${key}__chunks`).catch(() => {});
  await SecureStore.deleteItemAsync(key).catch(() => {});
}

/**
 * Storage adapter that uses chunked Expo SecureStore on native platforms (iOS/Android)
 * to stay under the 2048-byte SecureStore limit without downgrading sessions to plaintext AsyncStorage.
 * Uses AsyncStorage on Web.
 */
const secureStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(key);
    }
    try {
      const countRaw = await SecureStore.getItemAsync(`${key}__chunks`);
      const count = countRaw ? Number.parseInt(countRaw, 10) : 0;
      if (Number.isFinite(count) && count > 0) {
        const chunks = await Promise.all(
          Array.from({ length: count }, (_, idx) =>
            SecureStore.getItemAsync(`${key}__chunk_${idx}`),
          ),
        );
        if (chunks.every((chunk) => typeof chunk === 'string')) {
          return chunks.join('');
        }
      }
      const directValue = await SecureStore.getItemAsync(key);
      if (directValue !== null) {
        return directValue;
      }
      // One-time migration read if a legacy session existed in AsyncStorage
      const legacyValue = await AsyncStorage.getItem(key);
      if (legacyValue !== null) {
        await secureStorageAdapter.setItem(key, legacyValue);
        await AsyncStorage.removeItem(key).catch(() => {});
      }
      return legacyValue;
    } catch {
      return null;
    }
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await clearSecureChunks(key);
    if (value.length <= SECURE_STORE_CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return;
    }
    const chunks: string[] = [];
    for (let i = 0; i < value.length; i += SECURE_STORE_CHUNK_SIZE) {
      chunks.push(value.slice(i, i + SECURE_STORE_CHUNK_SIZE));
    }
    await Promise.all(
      chunks.map((chunk, idx) =>
        SecureStore.setItemAsync(`${key}__chunk_${idx}`, chunk),
      ),
    );
    await SecureStore.setItemAsync(`${key}__chunks`, String(chunks.length));
  },
  removeItem: async (key: string): Promise<void> => {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    await clearSecureChunks(key);
    await AsyncStorage.removeItem(key).catch(() => {});
  },
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: secureStorageAdapter,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
