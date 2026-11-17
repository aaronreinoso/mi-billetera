import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type { Profile } from '../types';
import { getCurrentUser } from './authService';
import {
  codeToGroupId,
  generateRandomHouseholdCode,
  groupIdToCode,
} from '../utils/formatters';

export { codeToGroupId, generateRandomHouseholdCode, groupIdToCode };

const HOUSEHOLD_CACHE_KEY = '@mi_billetera/cached_household_profile';

/**
 * Retrieves the current user's profile from Supabase with AsyncStorage cache fallback.
 */
export async function getCurrentUserProfile(): Promise<Profile | null> {
  try {
    const user = await getCurrentUser();
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, group_id')
      .eq('id', user.id)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (data) {
      let cachedGroupId: string | null = null;
      try {
        const cachedRaw = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as Partial<Profile>;
          if (parsed.id === String(data.id) && parsed.group_id) {
            cachedGroupId = String(parsed.group_id);
          }
        }
      } catch {
        // Ignore cache read error
      }

      const profile: Profile = {
        id: String(data.id),
        full_name: data.full_name ? String(data.full_name) : null,
        group_id: data.group_id ? String(data.group_id) : cachedGroupId,
      };
      await AsyncStorage.setItem(HOUSEHOLD_CACHE_KEY, JSON.stringify(profile));
      return profile;
    }

    // If profile row doesn't exist yet, attempt to create it safely
    const newProfile: Profile = {
      id: user.id,
      full_name: (user.user_metadata?.full_name as string) || null,
      group_id: null,
    };
    try {
      await supabase.from('profiles').upsert(newProfile);
    } catch {
      // Ignore RLS insert restrictions
    }
    return newProfile;
  } catch {
    const cached = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
    return cached ? (JSON.parse(cached) as Profile) : null;
  }
}

/**
 * Retrieves household members: current user's profile and partner's profile if linked.
 */
export async function getHouseholdMembers(): Promise<{
  currentProfile: Profile | null;
  partnerProfile: Profile | null;
}> {
  const currentProfile = await getCurrentUserProfile();
  if (!currentProfile || !currentProfile.group_id) {
    return {
      currentProfile,
      partnerProfile: null,
    };
  }

  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, group_id')
      .eq('group_id', currentProfile.group_id)
      .neq('id', currentProfile.id)
      .maybeSingle();

    if (error || !data) {
      return {
        currentProfile,
        partnerProfile: null,
      };
    }

    const partnerProfile: Profile = {
      id: String(data.id),
      full_name: data.full_name ? String(data.full_name) : null,
      group_id: data.group_id ? String(data.group_id) : null,
    };

    return {
      currentProfile,
      partnerProfile,
    };
  } catch {
    return {
      currentProfile,
      partnerProfile: null,
    };
  }
}

/**
 * Generates or retrieves the current household code and group ID for the active user.
 */
export async function createOrGetHouseholdGroup(): Promise<{ groupId: string; code: string }> {
  const user = await getCurrentUser();
  const profile = await getCurrentUserProfile();

  if (profile?.group_id) {
    return {
      groupId: profile.group_id,
      code: groupIdToCode(profile.group_id),
    };
  }

  let cachedGroupId: string | null = null;
  try {
    const cachedRaw = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as Partial<Profile>;
      if (parsed.id === user.id && parsed.group_id) {
        cachedGroupId = String(parsed.group_id);
      }
    }
  } catch {
    // Ignore cache read error
  }

  const deterministicCode = groupIdToCode(user.id) || generateRandomHouseholdCode();
  const rawCode = cachedGroupId ? groupIdToCode(cachedGroupId) : deterministicCode;
  const newGroupId = cachedGroupId || codeToGroupId(rawCode);

  try {
    const { data: updatedRows, error: updateError } = await supabase
      .from('profiles')
      .update({ group_id: newGroupId })
      .eq('id', user.id)
      .select('id');

    if (updateError || !updatedRows || updatedRows.length === 0) {
      await supabase.from('profiles').upsert({
        id: user.id,
        full_name:
          profile?.full_name || (user.user_metadata?.full_name as string) || 'Usuario',
        group_id: newGroupId,
      });
    }

    // Update existing user expenses without group_id to associate with new group
    await supabase
      .from('expenses')
      .update({ group_id: newGroupId })
      .eq('profile_id', user.id)
      .is('group_id', null);
  } catch {
    // Non-fatal: still persist locally so the user always gets an active household code
  }

  const updatedProfile: Profile = {
    id: user.id,
    full_name: profile?.full_name || (user.user_metadata?.full_name as string) || null,
    group_id: newGroupId,
  };
  try {
    await AsyncStorage.setItem(HOUSEHOLD_CACHE_KEY, JSON.stringify(updatedProfile));
  } catch {
    // Non-fatal
  }

  return {
    groupId: newGroupId,
    code: rawCode,
  };
}

/**
 * Links the current user to a partner's household by invite code.
 */
export async function joinHouseholdByCode(
  rawCode: string,
): Promise<{ groupId: string; partnerName: string | null }> {
  const user = await getCurrentUser();
  const cleanCode = rawCode.trim().toUpperCase();

  if (cleanCode.length < 6) {
    throw new Error('El código debe tener al menos 6 caracteres.');
  }

  const targetGroupId = codeToGroupId(cleanCode);

  // Look for existing partner in that group
  let partnerName: string | null = null;
  try {
    const { data: partner } = await supabase
      .from('profiles')
      .select('full_name')
      .eq('group_id', targetGroupId)
      .neq('id', user.id)
      .maybeSingle();

    if (partner?.full_name) {
      partnerName = String(partner.full_name);
    }
  } catch {
    // Continue with join even if read query fails
  }

  const { error } = await supabase
    .from('profiles')
    .update({ group_id: targetGroupId })
    .eq('id', user.id);

  if (error) {
    throw new Error(error.message || 'No se pudo vincular al hogar.');
  }

  // Associate past expenses of current user with this household
  try {
    await supabase
      .from('expenses')
      .update({ group_id: targetGroupId })
      .eq('profile_id', user.id)
      .is('group_id', null);
  } catch {
    // Non-fatal
  }

  const cached = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
  const currentObj = cached ? JSON.parse(cached) : {};
  currentObj.group_id = targetGroupId;
  await AsyncStorage.setItem(HOUSEHOLD_CACHE_KEY, JSON.stringify(currentObj));

  return {
    groupId: targetGroupId,
    partnerName,
  };
}

/**
 * Unlinks the current user from their household group.
 */
export async function leaveHouseholdGroup(): Promise<void> {
  const user = await getCurrentUser();
  const { error } = await supabase
    .from('profiles')
    .update({ group_id: null })
    .eq('id', user.id);

  if (error) {
    throw new Error(error.message || 'No se pudo desvincular del hogar.');
  }

  const cached = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
  if (cached) {
    const currentObj = JSON.parse(cached);
    currentObj.group_id = null;
    await AsyncStorage.setItem(HOUSEHOLD_CACHE_KEY, JSON.stringify(currentObj));
  }
}
