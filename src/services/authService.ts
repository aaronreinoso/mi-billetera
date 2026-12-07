import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabase';
import { extractRecoveryParamsFromUrlOrCode } from '../utils/formatters';

function formatAuthError(error: unknown, fallbackMessage: string): string {
  const rawMessage = error instanceof Error ? error.message : String(error ?? '');
  if (
    /network request failed|failed to fetch|networkerror|load failed/i.test(rawMessage)
  ) {
    return 'No se pudo conectar con el servidor. Verifica tu conexión a internet e inténtalo nuevamente.';
  }
  return rawMessage || fallbackMessage;
}

export async function signInWithEmail(email: string, password: string): Promise<Session | null> {
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (error) {
      throw new Error(formatAuthError(error, 'No se pudo iniciar sesión.'));
    }

    return data.session;
  } catch (err: unknown) {
    throw new Error(formatAuthError(err, 'No se pudo iniciar sesión.'));
  }
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string,
): Promise<Session | null> {
  const normalizedEmail = email.trim().toLowerCase();
  const trimmedName = fullName.trim();

  try {
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: {
          full_name: trimmedName,
        },
      },
    });

    if (error) {
      throw new Error(formatAuthError(error, 'No se pudo crear la cuenta.'));
    }

    if (data.user) {
      try {
        await supabase.from('profiles').upsert({
          id: data.user.id,
          full_name: trimmedName,
        });
      } catch {
        // Continue even if profile table upsert fails (e.g. handled by DB trigger or offline)
      }
    }

    return data.session;
  } catch (err: unknown) {
    throw new Error(formatAuthError(err, 'No se pudo crear la cuenta.'));
  }
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(formatAuthError(error, 'No se pudo cerrar la sesión.'));
  }
}

export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_my_account');
  if (error) {
    throw new Error(
      'No se pudo eliminar tu cuenta en el servidor. Verifica tu conexión o contacta a soporte.',
    );
  }
  await AsyncStorage.clear().catch(() => {});
  await supabase.auth.signOut().catch(() => {});
}

export async function getCurrentUser(): Promise<User> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new Error(error?.message || 'Tu sesión expiró. Por favor vuelve a iniciar sesión.');
  }

  return user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Por favor ingresa un correo electrónico válido.');
  }

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: 'mibilletera://reset-password',
    });

    if (error) {
      throw new Error(
        formatAuthError(error, 'No se pudo enviar el correo de recuperación.'),
      );
    }
  } catch (err: unknown) {
    throw new Error(
      formatAuthError(err, 'No se pudo enviar el correo de recuperación.'),
    );
  }
}

export async function parseRecoveryInputAndSession(
  rawInput: string,
  email?: string,
): Promise<void> {
  const parsed = extractRecoveryParamsFromUrlOrCode(rawInput);
  if (!parsed) {
    throw new Error(
      'Ingresa el código de 6 dígitos o pega el enlace completo que recibiste en tu correo.',
    );
  }

  try {
    if (parsed.kind === 'session') {
      const { error } = await supabase.auth.setSession({
        access_token: parsed.accessToken,
        refresh_token: parsed.refreshToken,
      });
      if (error) {
        throw new Error(
          formatAuthError(error, 'El enlace de recuperación expiró o no es válido.'),
        );
      }
      return;
    }

    if (parsed.kind === 'token_hash') {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: parsed.tokenHash,
        type: 'recovery',
      });
      if (error) {
        throw new Error(
          formatAuthError(error, 'El token de recuperación expiró o no es válido.'),
        );
      }
      return;
    }

    if (parsed.kind === 'code') {
      const { error } = await supabase.auth.exchangeCodeForSession(parsed.code);
      if (error) {
        throw new Error(
          formatAuthError(error, 'El código de enlace expiró o no es válido.'),
        );
      }
      return;
    }

    if (parsed.kind === 'otp') {
      const normalizedEmail = (email || '').trim().toLowerCase();
      if (!normalizedEmail || !normalizedEmail.includes('@')) {
        throw new Error(
          'Por favor ingresa tu correo electrónico para verificar el código de recuperación.',
        );
      }
      const { error } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: parsed.token,
        type: 'recovery',
      });
      if (error) {
        throw new Error(
          formatAuthError(error, 'El código ingresado es incorrecto o ha expirado.'),
        );
      }
    }
  } catch (err: unknown) {
    throw new Error(
      formatAuthError(err, 'No se pudo validar el código o enlace de recuperación.'),
    );
  }
}

export async function updateUserPassword(newPassword: string): Promise<void> {
  if (!newPassword || newPassword.length < 6) {
    throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
  }

  try {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) {
      throw new Error(
        formatAuthError(error, 'No se pudo actualizar la contraseña.'),
      );
    }
  } catch (err: unknown) {
    throw new Error(
      formatAuthError(err, 'No se pudo actualizar la contraseña.'),
    );
  }
}
