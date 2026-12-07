import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Share,
  Modal,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBar, COLORS, RADIUS, type AppTabKey } from '../components/ui';
import { deleteAccount, signOut, updateUserPassword } from '../services/authService';
import {
  BUDGET_PRESETS,
  getMonthlyBudget,
  setMonthlyBudget,
} from '../services/budgetService';
import {
  createOrGetHouseholdGroup,
  getHouseholdMembers,
  groupIdToCode,
  joinHouseholdByCode,
  leaveHouseholdGroup,
} from '../services/groupService';
import { getCachedLoansSummary, subscribeToLocalLoans } from '../services/loanService';
import {
  deleteRecurringTemplate,
  getRecurringTemplates,
  saveRecurringTemplate,
} from '../services/recurringService';
import type {
  HouseholdScreenProps,
  Profile,
  RecurringExpenseTemplate,
  SplitRatio,
} from '../types';
import { formatCurrency, parseAmountInput } from '../utils/formatters';

export default function HouseholdScreen({ navigation }: HouseholdScreenProps) {
  const insets = useSafeAreaInsets();

  const [loading, setLoading] = useState(false);
  const [household, setHousehold] = useState<{
    currentProfile: Profile | null;
    partnerProfile: Profile | null;
  }>({ currentProfile: null, partnerProfile: null });
  const [householdCode, setHouseholdCode] = useState('');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [linkingLoading, setLinkingLoading] = useState(false);

  const [monthlyBudget, setMonthlyBudgetState] = useState(1500);
  const [customBudgetInput, setCustomBudgetInput] = useState('');

  const [recurringTemplates, setRecurringTemplates] = useState<
    RecurringExpenseTemplate[]
  >([]);
  const [recurringModalVisible, setRecurringModalVisible] = useState(false);
  const [recLabelDraft, setRecLabelDraft] = useState('');
  const [recAmountDraft, setRecAmountDraft] = useState('');
  const [recSplitDraft, setRecSplitDraft] = useState<SplitRatio>('50_50');

  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [newPasswordDraft, setNewPasswordDraft] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  const [activeLoansCount, setActiveLoansCount] = useState(
    () => getCachedLoansSummary().activeLoans.length,
  );

  useEffect(() => {
    const unsub = subscribeToLocalLoans((summary) => {
      setActiveLoansCount(summary.activeLoans.length);
    });
    return () => {
      unsub();
    };
  }, []);

  const loadHouseholdData = useCallback(async () => {
    setLoading(true);
    try {
      const [budgetVal, templates] = await Promise.all([
        getMonthlyBudget(),
        getRecurringTemplates(),
      ]);
      setMonthlyBudgetState(budgetVal);
      setCustomBudgetInput(String(budgetVal));
      setRecurringTemplates(templates);

      const members = await getHouseholdMembers();
      setHousehold(members);
      if (members.currentProfile?.group_id) {
        setHouseholdCode(groupIdToCode(members.currentProfile.group_id));
      } else {
        const groupInfo = await createOrGetHouseholdGroup();
        setHouseholdCode(groupInfo.code);
      }
    } catch {
      try {
        const groupInfo = await createOrGetHouseholdGroup();
        setHouseholdCode(groupInfo.code);
      } catch {
        // Ignore
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadHouseholdData();
    }, [loadHouseholdData]),
  );

  const handleShareCode = async () => {
    if (!householdCode) {
      return;
    }
    try {
      await Share.share({
        message: `¡Hola! Únete a nuestro hogar en Finanzas Juntos con este código: ${householdCode}`,
      });
    } catch {
      // Ignore
    }
  };

  const handleJoinHousehold = async () => {
    const clean = joinCodeInput.trim();
    if (!clean) {
      return;
    }
    setLinkingLoading(true);
    try {
      const res = await joinHouseholdByCode(clean);
      const partner = res.partnerName ? ` con ${res.partnerName}` : '';
      Alert.alert(
        '¡Hogar vinculado!',
        `Te has vinculado exitosamente al hogar${partner}.`,
      );
      setJoinCodeInput('');
      await loadHouseholdData();
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'No se pudo vincular el código.';
      Alert.alert('Error', msg);
    } finally {
      setLinkingLoading(false);
    }
  };

  const handleLeaveHousehold = () => {
    Alert.alert(
      'Desvincular hogar',
      '¿Seguro que deseas salir del hogar compartido actual?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desvincular',
          style: 'destructive',
          onPress: async () => {
            try {
              await leaveHouseholdGroup();
              await loadHouseholdData();
            } catch (error: unknown) {
              const msg =
                error instanceof Error ? error.message : 'No se pudo desvincular.';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  };

  const handleSelectBudgetPreset = async (preset: number) => {
    const updated = await setMonthlyBudget(preset);
    setMonthlyBudgetState(updated);
    setCustomBudgetInput(String(updated));
  };

  const handleSaveCustomBudget = async () => {
    const parsed = parseAmountInput(customBudgetInput);
    if (parsed === null) {
      Alert.alert('Monto inválido', 'Ingresa un presupuesto mensual mayor a $0.');
      return;
    }
    const updated = await setMonthlyBudget(parsed);
    setMonthlyBudgetState(updated);
    setCustomBudgetInput(String(updated));
    Alert.alert(
      'Meta actualizada',
      `El presupuesto mensual del hogar ahora es ${formatCurrency(updated)}.`,
    );
  };

  const handleAddRecurringTemplate = async () => {
    const parsedAmount = parseAmountInput(recAmountDraft);
    if (!recLabelDraft.trim() || parsedAmount === null) {
      Alert.alert(
        'Datos incompletos',
        'Ingresa un nombre y un monto mayor a $0 para el gasto fijo.',
      );
      return;
    }

    const next = await saveRecurringTemplate({
      label: recLabelDraft.trim(),
      icon: 'calendar-outline',
      defaultAmount: parsedAmount,
      categoryNameHint: 'Servicios',
      splitRatio: recSplitDraft,
    });
    setRecurringTemplates(next);
    setRecLabelDraft('');
    setRecAmountDraft('');
    setRecurringModalVisible(false);
  };

  const handleDeleteRecurring = (template: RecurringExpenseTemplate) => {
    Alert.alert(
      'Eliminar gasto fijo',
      `¿Deseas quitar "${template.label}" de la lista de gastos fijos mensuales?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            const next = await deleteRecurringTemplate(template.id);
            setRecurringTemplates(next);
          },
        },
      ],
    );
  };

  const handleSaveNewPassword = async () => {
    if (!newPasswordDraft || newPasswordDraft.length < 6) {
      Alert.alert(
        'Contraseña muy corta',
        'La nueva contraseña debe tener al menos 6 caracteres.',
      );
      return;
    }
    setChangingPassword(true);
    try {
      await updateUserPassword(newPasswordDraft);
      setNewPasswordDraft('');
      setPasswordModalVisible(false);
      Alert.alert(
        '¡Contraseña actualizada!',
        'Tu contraseña ha sido cambiada exitosamente.',
      );
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : 'No se pudo actualizar la contraseña.';
      Alert.alert('Error', msg);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSignOut = () => {
    Alert.alert('Cerrar sesión', '¿Estás seguro de que deseas cerrar tu sesión?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Cerrar sesión',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch (error: unknown) {
            const msg =
              error instanceof Error ? error.message : 'No se pudo cerrar sesión.';
            Alert.alert('Error', msg);
          }
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Eliminar cuenta permanentemente',
      'Esta acción eliminará tu cuenta y tus datos locales de forma permanente. No se puede deshacer. ¿Deseas continuar?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar mi cuenta',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteAccount();
            } catch (error: unknown) {
              const msg =
                error instanceof Error
                  ? error.message
                  : 'No se pudo eliminar la cuenta.';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  };

  const handleSelectTab = (tab: AppTabKey) => {
    if (tab === 'Household') {
      return;
    }
    navigation.navigate(tab);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 8, 24),
            paddingBottom: Math.max(insets.bottom + 110, 125),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadHouseholdData}
            tintColor={COLORS.electricBlue}
          />
        }
      >
        {/* Obsidian Household Pass Card */}
        <View style={styles.obsidianCard}>
          <View style={styles.statusPill}>
            <Ionicons
              name={household.partnerProfile ? 'heart' : 'people-outline'}
              size={14}
              color={household.partnerProfile ? '#F472B6' : '#38BDF8'}
            />
            <Text style={styles.statusPillText} numberOfLines={1} ellipsizeMode="tail">
              {household.partnerProfile
                ? `VINCULADO CON ${(household.partnerProfile.full_name || 'TU PAREJA').toUpperCase()}`
                : 'HOGAR LISTO PARA VINCULAR'}
            </Text>
          </View>

          <Text style={styles.codeEyebrow}>CÓDIGO DE HOGAR COMPARTIDO</Text>
          <Text style={styles.codeHero}>{householdCode || 'CARGANDO…'}</Text>

          <TouchableOpacity
            style={styles.shareCodeBtn}
            onPress={handleShareCode}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Compartir código de hogar con tu pareja"
          >
            <Ionicons name="share-social-outline" size={17} color="#FFFFFF" />
            <Text style={styles.shareCodeBtnText}>
              Enviar código a mi pareja
            </Text>
          </TouchableOpacity>
        </View>

        {/* Link or Manage Partner Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="link-outline" size={20} color={COLORS.electricBlue} />
            <Text style={styles.sectionTitle}>Vincular con código de pareja</Text>
          </View>
          <Text style={styles.sectionSubtitle}>
            Si tu pareja te envió su código de 6 caracteres, ingrésalo aquí para compartir gastos y préstamos en tiempo real.
          </Text>

          <View style={styles.joinRow}>
            <TextInput
              style={styles.joinInput}
              value={joinCodeInput}
              onChangeText={(t) => setJoinCodeInput(t.toUpperCase())}
              placeholder="Ej: K7B9X2"
              placeholderTextColor="#94A3B8"
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={36}
            />
            <TouchableOpacity
              style={[
                styles.joinBtn,
                (!joinCodeInput.trim() || linkingLoading) && styles.joinBtnDisabled,
              ]}
              onPress={handleJoinHousehold}
              disabled={!joinCodeInput.trim() || linkingLoading}
            >
              {linkingLoading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.joinBtnText}>Vincular</Text>
              )}
            </TouchableOpacity>
          </View>

          {household.partnerProfile ? (
            <TouchableOpacity
              style={styles.leaveLinkBtn}
              onPress={handleLeaveHousehold}
            >
              <Ionicons name="unlink-outline" size={15} color={COLORS.crimson} />
              <Text style={styles.leaveLinkText}>
                Desvincular de {household.partnerProfile.full_name || 'mi pareja'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Monthly Budget Presets Card */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="speedometer-outline" size={20} color={COLORS.emerald} />
            <Text style={styles.sectionTitle}>
              Meta Mensual ({formatCurrency(monthlyBudget)})
            </Text>
          </View>
          <Text style={styles.sectionSubtitle}>
            Elige un presupuesto mensual realista en 1 toque o escribe un monto personalizado.
          </Text>

          <View style={styles.presetsGrid}>
            {BUDGET_PRESETS.map((preset) => {
              const isSelected = Math.abs(monthlyBudget - preset) < 0.01;
              return (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.presetPill,
                    isSelected && styles.presetPillSelected,
                  ]}
                  onPress={() => handleSelectBudgetPreset(preset)}
                >
                  <Text
                    style={[
                      styles.presetPillText,
                      isSelected && styles.presetPillTextSelected,
                    ]}
                  >
                    ${preset.toLocaleString('en-US')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.customBudgetRow}>
            <TextInput
              style={styles.customBudgetInput}
              value={customBudgetInput}
              onChangeText={setCustomBudgetInput}
              keyboardType="decimal-pad"
              placeholder="1500"
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              style={styles.saveBudgetBtn}
              onPress={handleSaveCustomBudget}
            >
              <Text style={styles.saveBudgetBtnText}>Guardar meta</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Recurring Fixed Monthly Bills Manager */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderSpread}>
            <View style={[styles.sectionHeaderRow, { flex: 1, flexShrink: 1, marginBottom: 0 }]}>
              <Ionicons name="repeat-outline" size={20} color={COLORS.amber} />
              <Text style={styles.sectionTitle} numberOfLines={1}>
                Gastos Fijos del Mes
              </Text>
            </View>
            <TouchableOpacity
              style={styles.addSmallBtn}
              onPress={() => setRecurringModalVisible(true)}
            >
              <Ionicons name="add" size={16} color={COLORS.electricBlue} />
              <Text style={styles.addSmallBtnText}>Agregar</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.sectionSubtitle}>
            Estas plantillas aparecen en Inicio para que puedan registrar pagos fijos (Alquiler, Luz, Internet) en 1 solo toque cada mes.
          </Text>

          {recurringTemplates.map((item) => (
            <View key={item.id} style={styles.recurringRow}>
              <View style={styles.recurringLeft}>
                <View style={styles.recurringIconBox}>
                  <Ionicons
                    name={
                      (item.icon || 'calendar-outline') as keyof typeof Ionicons.glyphMap
                    }
                    size={18}
                    color={COLORS.electricBlue}
                  />
                </View>
                <View style={{ flex: 1, flexShrink: 1 }}>
                  <Text style={styles.recurringLabel} numberOfLines={1}>
                    {item.label}
                  </Text>
                  <Text style={styles.recurringMeta} numberOfLines={1}>
                    {formatCurrency(item.defaultAmount)} ·{' '}
                    {item.splitRatio === '50_50'
                      ? '50/50 Compartido'
                      : item.splitRatio === '100_mine'
                        ? '100% Mío'
                        : '100% Pareja'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                onPress={() => handleDeleteRecurring(item)}
                style={styles.deleteRecBtn}
              >
                <Ionicons name="trash-outline" size={17} color="#94A3B8" />
              </TouchableOpacity>
            </View>
          ))}
        </View>

        {/* Account & Security */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeaderRow}>
            <Ionicons name="shield-outline" size={20} color={COLORS.textPrimary} />
            <Text style={styles.sectionTitle}>Cuenta y Seguridad</Text>
          </View>

          <TouchableOpacity
            style={styles.accountOptionRow}
            onPress={() => {
              setNewPasswordDraft('');
              setPasswordModalVisible(true);
            }}
          >
            <View style={styles.accountOptionLeft}>
              <Ionicons name="key-outline" size={19} color={COLORS.electricBlue} />
              <Text style={styles.accountOptionText}>Cambiar contraseña</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.accountOptionRow}
            onPress={handleSignOut}
          >
            <View style={styles.accountOptionLeft}>
              <Ionicons name="log-out-outline" size={19} color={COLORS.crimson} />
              <Text style={[styles.accountOptionText, { color: COLORS.crimson }]}>
                Cerrar sesión
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.accountOptionRow, { borderBottomWidth: 0 }]}
            onPress={handleDeleteAccount}
            accessibilityRole="button"
            accessibilityLabel="Eliminar cuenta permanentemente"
          >
            <View style={styles.accountOptionLeft}>
              <Ionicons name="trash-outline" size={19} color={COLORS.crimson} />
              <Text style={[styles.accountOptionText, { color: COLORS.crimson }]}>
                Eliminar cuenta
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Add Recurring Fixed Expense Modal */}
      <Modal
        visible={recurringModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRecurringModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nuevo Gasto Fijo Mensual</Text>
            <Text style={styles.modalSubtitle}>
              Configura un pago recurrente para registrarlo en 1 toque cada mes desde Inicio.
            </Text>

            <TextInput
              style={styles.modalTextInput}
              value={recLabelDraft}
              onChangeText={setRecLabelDraft}
              placeholder="Nombre (ej. Alquiler, Gimnasio, Netflix)"
              placeholderTextColor="#94A3B8"
            />

            <TextInput
              style={styles.modalTextInput}
              value={recAmountDraft}
              onChangeText={setRecAmountDraft}
              keyboardType="decimal-pad"
              placeholder="Monto mensual (ej. 45.00)"
              placeholderTextColor="#94A3B8"
            />

            <View style={styles.splitRow}>
              {(
                [
                  { key: '50_50', label: '50/50' },
                  { key: '100_mine', label: '100% Mío' },
                  { key: '100_partner', label: '100% Pareja' },
                ] as const
              ).map((opt) => (
                <TouchableOpacity
                  key={opt.key}
                  style={[
                    styles.splitOptBtn,
                    recSplitDraft === opt.key && styles.splitOptBtnActive,
                  ]}
                  onPress={() => setRecSplitDraft(opt.key)}
                >
                  <Text
                    style={[
                      styles.splitOptText,
                      recSplitDraft === opt.key && styles.splitOptTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setRecurringModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleAddRecurringTemplate}
              >
                <Text style={styles.modalSaveText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Cambiar Contraseña</Text>
            <Text style={styles.modalSubtitle}>
              Ingresa tu nueva contraseña (mínimo 6 caracteres).
            </Text>

            <TextInput
              style={styles.modalTextInput}
              value={newPasswordDraft}
              onChangeText={setNewPasswordDraft}
              secureTextEntry
              autoCapitalize="none"
              placeholder="Nueva contraseña"
              placeholderTextColor="#94A3B8"
            />

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setPasswordModalVisible(false)}
                disabled={changingPassword}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveNewPassword}
                disabled={changingPassword}
              >
                {changingPassword ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Actualizar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BottomTabBar
        activeTab="Household"
        onSelectTab={handleSelectTab}
        onPressAddExpense={() => navigation.navigate('AddExpense')}
        activeLoansCount={activeLoansCount}
        bottomInset={insets.bottom}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  scrollContent: {
    paddingHorizontal: 18,
  },
  obsidianCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 20,
    marginBottom: 14,
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    gap: 6,
    marginBottom: 12,
  },
  statusPillText: {
    color: '#F8FAFC',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    flexShrink: 1,
  },
  codeEyebrow: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 4,
  },
  codeHero: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: 3,
    fontVariant: ['tabular-nums'],
    marginBottom: 14,
  },
  shareCodeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.electricBlue,
    paddingHorizontal: 18,
    minHeight: 42,
    borderRadius: RADIUS.pill,
    gap: 6,
  },
  shareCodeBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  sectionHeaderSpread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  sectionSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textMuted,
    marginBottom: 12,
  },
  joinRow: {
    flexDirection: 'row',
    gap: 8,
  },
  joinInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    backgroundColor: '#F8FAFC',
  },
  joinBtn: {
    backgroundColor: COLORS.obsidian,
    paddingHorizontal: 18,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinBtnDisabled: {
    opacity: 0.5,
  },
  joinBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  leaveLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  leaveLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.crimson,
  },
  presetsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  presetPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetPillSelected: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  presetPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  presetPillTextSelected: {
    color: '#FFFFFF',
  },
  customBudgetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  customBudgetInput: {
    flex: 1,
    height: 42,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
    backgroundColor: '#F8FAFC',
  },
  saveBudgetBtn: {
    backgroundColor: COLORS.emerald,
    paddingHorizontal: 16,
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBudgetBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  addSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    gap: 3,
    flexShrink: 0,
  },
  addSmallBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.electricBlue,
  },
  recurringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  recurringLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  recurringIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recurringLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  recurringMeta: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
  deleteRecBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  accountOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  accountOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 22,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: 20,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: COLORS.textMuted,
    lineHeight: 18,
    marginBottom: 14,
  },
  modalTextInput: {
    height: 44,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 10,
  },
  splitRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  splitOptBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: RADIUS.sm,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  splitOptBtnActive: {
    backgroundColor: COLORS.obsidian,
  },
  splitOptText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  splitOptTextActive: {
    color: '#FFFFFF',
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalSaveBtn: {
    minHeight: 42,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.obsidian,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalSaveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
