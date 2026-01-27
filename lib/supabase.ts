import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// REEMPLAZA ESTO CON TUS DATOS DE SUPABASE
const supabaseUrl = 'https://pxfblwzbstepbiqhbqfl.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InB4ZmJsd3pic3RlcGJpcWhicWZsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njg4NjU0MzIsImV4cCI6MjA4NDQ0MTQzMn0.-v_EBW0F4uiPAjnf-RomPl8kPeuaKl3EcIDdjabDKh0';

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});