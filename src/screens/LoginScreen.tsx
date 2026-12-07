import React, { useState } from 'react';
import {
  Alert,
  StyleSheet,
  View,
  TextInput,
  TouchableOpacity,
  Text,
  Image,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  parseRecoveryInputAndSession,
  requestPasswordReset,
  signInWithEmail,
  signUpWithEmail,
  updateUserPassword,
} from '../services/authService';
import type { LoginScreenProps } from '../types';

type AuthMode = 'signIn' | 'signUp' | 'recovery';

export default function LoginScreen(_props: LoginScreenProps) {
  const insets = useSafeAreaInsets();
  const [authMode, setAuthMode] = useState<AuthMode>('signIn');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  // Recovery states
  const [recoveryTokenOrUrl, setRecoveryTokenOrUrl] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const isSignUp = authMode === 'signUp';
  const isRecovery = authMode === 'recovery';

  const handleSendRecoveryEmail = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      Alert.alert(
        'Correo requerido',
        'Por favor ingresa tu correo electrónico para enviarte el enlace o código de recuperación.',
      );
      return;
    }

    setSendingEmail(true);
    try {
      await requestPasswordReset(trimmedEmail);
      setRecoverySent(true);
      Alert.alert(
        'Correo enviado',
        'Revisa tu bandeja de entrada o spam. Si el enlace del correo abre una página "localhost" que no carga, simplemente copia la dirección completa de ese enlace (o el código) y pégalo en el Paso 2.',
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudo enviar el correo de recuperación.';
      Alert.alert('Error', message);
    } finally {
      setSendingEmail(false);
    }
  };

  const handleConfirmRecoveryPassword = async () => {
    if (!recoveryTokenOrUrl.trim()) {
      Alert.alert(
        'Código o enlace requerido',
        'Por favor pega el enlace del correo de recuperación (incluso si dice localhost) o escribe el código de 6 dígitos.',
      );
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      Alert.alert(
        'Nueva contraseña inválida',
        'La nueva contraseña debe tener al menos 6 caracteres.',
      );
      return;
    }

    setResettingPassword(true);
    try {
      await parseRecoveryInputAndSession(recoveryTokenOrUrl, email);
      await updateUserPassword(newPassword);
      Alert.alert(
        '¡Contraseña actualizada!',
        'Tu nueva contraseña ha sido guardada y tu sesión está activa.',
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudo restablecer la contraseña.';
      Alert.alert('Error al restablecer', message);
    } finally {
      setResettingPassword(false);
    }
  };

  const handleSubmit = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      Alert.alert('Correo inválido', 'Por favor ingresa un correo electrónico válido.');
      return;
    }

    if (!password || password.length < 6) {
      Alert.alert(
        'Contraseña requerida',
        isSignUp
          ? 'La contraseña debe tener al menos 6 caracteres.'
          : 'Por favor ingresa tu contraseña.',
      );
      return;
    }

    if (isSignUp && !fullName.trim()) {
      Alert.alert('Nombre requerido', 'Por favor ingresa tu nombre completo.');
      return;
    }

    setLoading(true);
    try {
      if (isSignUp) {
        const session = await signUpWithEmail(trimmedEmail, password, fullName.trim());
        if (!session) {
          Alert.alert(
            '¡Cuenta creada con éxito!',
            'Por favor verifica tu correo electrónico si recibiste un enlace de confirmación, o inicia sesión directamente.',
            [{ text: 'Entendido', onPress: () => setAuthMode('signIn') }],
          );
        }
      } else {
        await signInWithEmail(trimmedEmail, password);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : isSignUp
            ? 'No se pudo crear la cuenta. Intenta de nuevo.'
            : 'No se pudo iniciar sesión. Intenta de nuevo.';
      Alert.alert(isSignUp ? 'Error al registrarte' : 'Error al iniciar sesión', message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 24, 48),
            paddingBottom: Math.max(insets.bottom + 24, 40),
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerBlock}>
          <Image
            source={require('../../assets/icon.png')}
            style={styles.brandLogo}
            accessibilityIgnoresInvertColors
          />
          <Text style={styles.title} accessibilityRole="header">
            Mi Billetera
          </Text>
          <Text style={styles.subtitle}>
            {isRecovery
              ? 'Recupera el acceso a tu cuenta y define una nueva contraseña'
              : isSignUp
                ? 'Crea tu cuenta para organizar y dividir los gastos de tu hogar'
                : 'Administra los gastos compartidos de forma clara y sencilla'}
          </Text>
        </View>

        {/* Tab Toggle: Iniciar Sesión vs Crear Cuenta */}
        <View style={styles.tabContainer} accessibilityRole="tablist">
          <TouchableOpacity
            style={[styles.tabButton, authMode === 'signIn' && styles.tabButtonActive]}
            onPress={() => setAuthMode('signIn')}
            disabled={loading || sendingEmail || resettingPassword}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityLabel="Pestaña Iniciar Sesión"
            accessibilityState={{ selected: authMode === 'signIn' }}
          >
            <Text
              style={[
                styles.tabButtonText,
                authMode === 'signIn' && styles.tabButtonTextActive,
              ]}
            >
              Iniciar Sesión
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabButton, isSignUp && styles.tabButtonActive]}
            onPress={() => setAuthMode('signUp')}
            disabled={loading || sendingEmail || resettingPassword}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityLabel="Pestaña Crear Cuenta"
            accessibilityState={{ selected: isSignUp }}
          >
            <Text style={[styles.tabButtonText, isSignUp && styles.tabButtonTextActive]}>
              Crear Cuenta
            </Text>
          </TouchableOpacity>
        </View>

        {isRecovery ? (
          <View style={styles.recoveryCard}>
            <View style={styles.recoveryHeaderRow}>
              <Ionicons name="key-outline" size={22} color="#007AFF" />
              <Text style={styles.recoveryTitle}>Recuperar contraseña</Text>
            </View>

            <Text style={styles.stepTitle}>Paso 1: Solicita tu correo</Text>
            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Tu correo electrónico</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  onChangeText={setEmail}
                  value={email}
                  placeholder="nombre@ejemplo.com"
                  placeholderTextColor="#8E8E93"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  editable={!sendingEmail && !resettingPassword}
                  accessibilityLabel="Correo electrónico para recuperar contraseña"
                />
              </View>
            </View>

            <TouchableOpacity
              style={[styles.secondaryButton, sendingEmail && styles.buttonDisabled]}
              onPress={handleSendRecoveryEmail}
              disabled={sendingEmail || resettingPassword}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Enviar correo de recuperación"
            >
              {sendingEmail ? (
                <ActivityIndicator color="#007AFF" />
              ) : (
                <Text style={styles.secondaryButtonText}>
                  {recoverySent
                    ? 'Reenviar correo de recuperación'
                    : 'Enviar correo de recuperación'}
                </Text>
              )}
            </TouchableOpacity>

            <View style={styles.recoveryDivider} />

            <Text style={styles.stepTitle}>Paso 2: ¿Ya recibiste el correo?</Text>
            <View style={styles.localhostTipBox}>
              <Ionicons name="information-circle-outline" size={18} color="#0369A1" />
              <Text style={styles.localhostTipText}>
                Si al tocar el botón del correo te sale error de{' '}
                <Text style={styles.boldTip}>localhost</Text>, mantén presionado el botón
                del correo (o copia la URL de esa página que empieza con{' '}
                <Text style={styles.boldTip}>http://localhost...</Text>) y pégala aquí abajo.
              </Text>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Enlace copiado del correo o código</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  onChangeText={setRecoveryTokenOrUrl}
                  value={recoveryTokenOrUrl}
                  placeholder="Pega aquí el enlace http://localhost... o código"
                  placeholderTextColor="#8E8E93"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!resettingPassword}
                  accessibilityLabel="Enlace de recuperación o código de 6 dígitos"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Nueva contraseña (mínimo 6 caracteres)</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  onChangeText={setNewPassword}
                  value={newPassword}
                  secureTextEntry={!showNewPassword}
                  placeholder="Escribe tu nueva contraseña"
                  placeholderTextColor="#8E8E93"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!resettingPassword}
                  accessibilityLabel="Nueva contraseña"
                />
                <TouchableOpacity
                  style={styles.visibilityButton}
                  onPress={() => setShowNewPassword((prev) => !prev)}
                  disabled={resettingPassword}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showNewPassword ? 'Ocultar nueva contraseña' : 'Mostrar nueva contraseña'
                  }
                >
                  <Ionicons
                    name={showNewPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color="#64748B"
                  />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={[styles.button, resettingPassword && styles.buttonDisabled]}
              onPress={handleConfirmRecoveryPassword}
              disabled={resettingPassword}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Restablecer contraseña y entrar"
            >
              {resettingPassword ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>Restablecer contraseña y entrar</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.forgotPasswordButton}
              onPress={() => setAuthMode('signIn')}
              disabled={resettingPassword}
              accessibilityRole="button"
              accessibilityLabel="Volver a iniciar sesión"
            >
              <Text style={styles.forgotPasswordText}>← Volver a iniciar sesión</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {isSignUp ? (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Nombre completo</Text>
                <View style={styles.inputContainer}>
                  <TextInput
                    style={styles.input}
                    onChangeText={setFullName}
                    value={fullName}
                    placeholder="Ej. Sofía Hernández"
                    placeholderTextColor="#8E8E93"
                    autoCapitalize="words"
                    autoCorrect={false}
                    textContentType="name"
                    returnKeyType="next"
                    editable={!loading}
                    accessibilityLabel="Nombre completo"
                    accessibilityHint="Ingresa tu nombre para identificarte en los gastos de pareja"
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Correo electrónico</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.input}
                  onChangeText={setEmail}
                  value={email}
                  placeholder="nombre@ejemplo.com"
                  placeholderTextColor="#8E8E93"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  returnKeyType="next"
                  editable={!loading}
                  accessibilityLabel="Correo electrónico"
                  accessibilityHint="Ingresa tu dirección de correo electrónico"
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Contraseña</Text>
              <View style={styles.passwordContainer}>
                <TextInput
                  style={styles.passwordInput}
                  onChangeText={setPassword}
                  value={password}
                  secureTextEntry={!showPassword}
                  placeholder={isSignUp ? 'Mínimo 6 caracteres' : 'Tu contraseña'}
                  placeholderTextColor="#8E8E93"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType={isSignUp ? 'newPassword' : 'password'}
                  returnKeyType="done"
                  onSubmitEditing={handleSubmit}
                  editable={!loading}
                  accessibilityLabel="Contraseña"
                  accessibilityHint="Ingresa tu contraseña"
                />
                <TouchableOpacity
                  style={styles.visibilityButton}
                  onPress={() => setShowPassword((prev) => !prev)}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  accessibilityHint="Alterna la visibilidad de la contraseña"
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color="#64748B"
                  />
                </TouchableOpacity>
              </View>
            </View>

            {!isSignUp ? (
              <TouchableOpacity
                style={styles.forgotPasswordLink}
                onPress={() => setAuthMode('recovery')}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="¿Olvidaste tu contraseña?"
              >
                <Text style={styles.forgotPasswordText}>¿Olvidaste tu contraseña?</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={[styles.button, loading && styles.buttonDisabled]}
              onPress={handleSubmit}
              disabled={loading}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={isSignUp ? 'Crear Cuenta' : 'Entrar'}
              accessibilityHint={
                isSignUp
                  ? 'Registra tu nueva cuenta en Mi Billetera'
                  : 'Inicia sesión con tu correo y contraseña'
              }
              accessibilityState={{ disabled: loading, busy: loading }}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.buttonText}>
                  {isSignUp ? 'Crear Cuenta' : 'Entrar'}
                </Text>
              )}
            </TouchableOpacity>
          </>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: '#F2F2F7',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  headerBlock: {
    marginBottom: 24,
    alignItems: 'center',
  },
  brandLogo: {
    width: 84,
    height: 84,
    borderRadius: 22,
    marginBottom: 14,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
    textAlign: 'center',
    color: '#0F172A',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    color: '#64748B',
    paddingHorizontal: 16,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: 'rgba(15, 23, 42, 0.06)',
    borderRadius: 14,
    padding: 4,
    marginBottom: 24,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  tabButtonActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  tabButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  tabButtonTextActive: {
    color: '#0F172A',
    fontWeight: '700',
  },
  fieldGroup: {
    marginBottom: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 8,
    marginLeft: 4,
  },
  inputContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  input: {
    minHeight: 54,
    paddingHorizontal: 16,
    fontSize: 16,
    color: '#0F172A',
  },
  passwordContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  passwordInput: {
    flex: 1,
    minHeight: 54,
    paddingLeft: 16,
    paddingRight: 8,
    fontSize: 16,
    color: '#0F172A',
  },
  visibilityButton: {
    minWidth: 48,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  button: {
    backgroundColor: '#007AFF',
    minHeight: 56,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
    shadowColor: '#007AFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  forgotPasswordLink: {
    alignSelf: 'flex-end',
    marginTop: -6,
    marginBottom: 8,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  forgotPasswordButton: {
    alignSelf: 'center',
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  forgotPasswordText: {
    color: '#007AFF',
    fontSize: 14,
    fontWeight: '600',
  },
  recoveryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.08)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  recoveryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  recoveryTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  stepTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  secondaryButton: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    minHeight: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#007AFF',
    fontSize: 15,
    fontWeight: '700',
  },
  recoveryDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 18,
  },
  localhostTipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 8,
  },
  localhostTipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: '#0C4A6E',
  },
  boldTip: {
    fontWeight: '700',
  },
});
