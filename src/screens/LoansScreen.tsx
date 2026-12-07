import React, { useCallback, useEffect, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomTabBar, COLORS, RADIUS, type AppTabKey } from '../components/ui';
import { subscribeToExpenses } from '../services/expenseService';
import { getHouseholdMembers } from '../services/groupService';
import {
  createCoupleLoan,
  deleteCoupleLoan,
  fetchCoupleLoans,
  getCachedLoansSummary,
  registerLoanPayment,
  subscribeToLocalLoans,
} from '../services/loanService';
import type { CoupleLoan, CoupleLoansSummary, LoansScreenProps, Profile } from '../types';
import {
  formatCurrency,
  formatShortDate,
  parseAmountInput,
} from '../utils/formatters';

const QUICK_LOAN_AMOUNTS = [5, 10, 20, 50, 100];
const QUICK_LOAN_NOTES = [
  'Efectivo rápido',
  'Adelanto compra',
  'Transferencia personal',
  'Emergencia / Farmacia',
];

export default function LoansScreen({ navigation }: LoansScreenProps) {
  const insets = useSafeAreaInsets();

  const [loansSummary, setLoansSummary] = useState<CoupleLoansSummary>(() =>
    getCachedLoansSummary(),
  );
  const [loading, setLoading] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'active' | 'settled'>('active');
  const [expandedLoanIds, setExpandedLoanIds] = useState<Record<string, boolean>>({});

  const [household, setHousehold] = useState<{
    currentProfile: Profile | null;
    partnerProfile: Profile | null;
  }>({ currentProfile: null, partnerProfile: null });

  // New Loan Modal State
  const [newLoanModalVisible, setNewLoanModalVisible] = useState(false);
  const [loanDirection, setLoanDirection] = useState<'i_lent' | 'partner_lent'>('i_lent');
  const [loanAmountDraft, setLoanAmountDraft] = useState('');
  const [loanNoteDraft, setLoanNoteDraft] = useState('');
  const [savingLoan, setSavingLoan] = useState(false);

  // Register Repayment (Abono) Modal State
  const [abonoModalLoan, setAbonoModalLoan] = useState<CoupleLoan | null>(null);
  const [abonoAmountDraft, setAbonoAmountDraft] = useState('');
  const [abonoNoteDraft, setAbonoNoteDraft] = useState('');
  const [savingAbono, setSavingAbono] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToLocalLoans((nextSummary) => {
      setLoansSummary(nextSummary);
    });
    return () => {
      unsubscribe();
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      getHouseholdMembers()
        .then((members) => setHousehold(members))
        .catch(() => {});
      await fetchCoupleLoans();
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribeRealtime = subscribeToExpenses(() => {
      fetchCoupleLoans().catch(() => {});
    });
    return () => {
      unsubscribeRealtime();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData]),
  );

  const myName = household.currentProfile?.full_name?.trim() || 'Yo';
  const partnerName = household.partnerProfile?.full_name?.trim() || 'Mi pareja';

  const handleOpenCreateLoan = () => {
    setLoanDirection('i_lent');
    setLoanAmountDraft('');
    setLoanNoteDraft('');
    setNewLoanModalVisible(true);
  };

  const handleQuickAddLoanAmount = (inc: number) => {
    const current = parseAmountInput(loanAmountDraft) ?? 0;
    const next = Math.round((current + inc) * 100) / 100;
    setLoanAmountDraft(String(next));
  };

  const handleSaveNewLoan = async () => {
    const parsedAmount = parseAmountInput(loanAmountDraft);
    if (parsedAmount === null) {
      Alert.alert('Monto inválido', 'Ingresa un monto de préstamo mayor a $0.00.');
      return;
    }

    setSavingLoan(true);
    try {
      const isILent = loanDirection === 'i_lent';
      const lenderId = isILent
        ? household.currentProfile?.id || 'me'
        : household.partnerProfile?.id || 'partner';
      const lenderName = isILent ? myName : partnerName;
      const borrowerId = isILent
        ? household.partnerProfile?.id || 'partner'
        : household.currentProfile?.id || 'me';
      const borrowerName = isILent ? partnerName : myName;

      await createCoupleLoan({
        amount: parsedAmount,
        note: loanNoteDraft.trim() || 'Préstamo personal',
        lenderId,
        lenderName,
        borrowerId,
        borrowerName,
      });

      setNewLoanModalVisible(false);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'No se pudo registrar el préstamo.';
      Alert.alert('Error', msg);
    } finally {
      setSavingLoan(false);
    }
  };

  const handleOpenAbonoModal = (loan: CoupleLoan) => {
    setAbonoModalLoan(loan);
    setAbonoAmountDraft('');
    setAbonoNoteDraft('');
  };

  const handleSaveAbono = async () => {
    if (!abonoModalLoan) {
      return;
    }
    const parsed = parseAmountInput(abonoAmountDraft);
    if (parsed === null) {
      Alert.alert('Monto inválido', 'Ingresa un monto de abono mayor a $0.00.');
      return;
    }
    if (parsed > abonoModalLoan.remainingAmount + 0.01) {
      Alert.alert(
        'Monto excede la deuda',
        `El saldo pendiente de este préstamo es ${formatCurrency(abonoModalLoan.remainingAmount)}.`,
      );
      return;
    }

    setSavingAbono(true);
    try {
      await registerLoanPayment({
        loan: abonoModalLoan,
        amount: parsed,
        note: abonoNoteDraft.trim() || 'Abono parcial',
      });
      setAbonoModalLoan(null);
    } catch (error: unknown) {
      const msg =
        error instanceof Error ? error.message : 'No se pudo registrar el abono.';
      Alert.alert('Error', msg);
    } finally {
      setSavingAbono(false);
    }
  };

  const handleSettleLoanInFull = (loan: CoupleLoan) => {
    Alert.alert(
      'Liquidar préstamo completo',
      `¿Confirmas que ${loan.borrowerName} saldó los ${formatCurrency(loan.remainingAmount)} restantes a ${loan.lenderName}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Liquidar total',
          onPress: async () => {
            try {
              await registerLoanPayment({
                loan,
                amount: loan.remainingAmount,
                note: 'Liquidación total',
              });
            } catch (error: unknown) {
              const msg =
                error instanceof Error ? error.message : 'No se pudo liquidar el préstamo.';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  };

  const handleDeleteLoan = (loan: CoupleLoan) => {
    Alert.alert(
      'Eliminar préstamo',
      `¿Seguro que deseas eliminar el préstamo "${loan.note}" por ${formatCurrency(loan.principalAmount)} y su historial de abonos?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCoupleLoan(loan);
            } catch (error: unknown) {
              const msg =
                error instanceof Error ? error.message : 'No se pudo eliminar el préstamo.';
              Alert.alert('Error', msg);
            }
          },
        },
      ],
    );
  };

  const toggleExpandHistory = (loanId: string) => {
    setExpandedLoanIds((prev) => ({
      ...prev,
      [loanId]: !prev[loanId],
    }));
  };

  const handleSelectTab = (tab: AppTabKey) => {
    if (tab === 'Loans') {
      return;
    }
    navigation.navigate(tab);
  };

  const displayedLoans =
    activeFilter === 'active' ? loansSummary.activeLoans : loansSummary.settledLoans;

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
            onRefresh={loadData}
            tintColor={COLORS.electricBlue}
          />
        }
      >
        {/* Obsidian Wallet Header Card for Couple Loans */}
        <View style={styles.obsidianCard}>
          <View style={styles.obsidianTopRow}>
            <View style={styles.obsidianBadge}>
              <Ionicons name="swap-horizontal" size={15} color="#38BDF8" />
              <Text style={styles.obsidianBadgeText}>PRÉSTAMOS Y ABONOS</Text>
            </View>
            <TouchableOpacity
              style={styles.newLoanTopBtn}
              onPress={handleOpenCreateLoan}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Crear nuevo préstamo"
            >
              <Ionicons name="add-circle" size={17} color="#FFFFFF" />
              <Text style={styles.newLoanTopBtnText}>Nuevo Préstamo</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.heroLabel}>SALDO NETO EN PRÉSTAMOS</Text>
          <Text style={styles.heroAmount}>
            {formatCurrency(loansSummary.netAmount)}
          </Text>

          <View
            style={[
              styles.netStatusPill,
              loansSummary.netAmount > 0
                ? styles.netStatusPillActive
                : styles.netStatusPillClear,
            ]}
          >
            <Ionicons
              name={
                loansSummary.netAmount > 0
                  ? 'time-outline'
                  : 'checkmark-done-circle'
              }
              size={16}
              color={loansSummary.netAmount > 0 ? '#FBBF24' : '#34D399'}
            />
            <Text style={styles.netStatusText}>{loansSummary.netSummaryText}</Text>
          </View>

          <View style={styles.hairlineDivider} />

          <View style={styles.metricsFooterRow}>
            <View style={styles.metricFooterBox}>
              <Text style={styles.metricFooterValue}>
                {loansSummary.activeLoans.length}
              </Text>
              <Text style={styles.metricFooterLabel}>Préstamos activos</Text>
            </View>
            <View style={styles.metricFooterDivider} />
            <View style={styles.metricFooterBox}>
              <Text style={styles.metricFooterValue}>
                {formatCurrency(loansSummary.totalActiveDebt)}
              </Text>
              <Text style={styles.metricFooterLabel}>Total por abonar</Text>
            </View>
            <View style={styles.metricFooterDivider} />
            <View style={styles.metricFooterBox}>
              <Text style={styles.metricFooterValue}>
                {loansSummary.settledLoans.length}
              </Text>
              <Text style={styles.metricFooterLabel}>Liquidados</Text>
            </View>
          </View>
        </View>

        {/* Info Helper Banner */}
        <View style={styles.infoNoteBanner}>
          <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.electricBlue} />
          <Text style={styles.infoNoteText}>
            Los préstamos y abonos se sincronizan en tiempo real con tu pareja y no alteran el presupuesto mensual de gastos.
          </Text>
        </View>

        {/* Filter Tabs: Activos vs Liquidados */}
        <View style={styles.filterTabsRow}>
          <TouchableOpacity
            style={[
              styles.filterTabBtn,
              activeFilter === 'active' && styles.filterTabBtnSelected,
            ]}
            onPress={() => setActiveFilter('active')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeFilter === 'active' }}
          >
            <Text
              style={[
                styles.filterTabText,
                activeFilter === 'active' && styles.filterTabTextSelected,
              ]}
            >
              Activos ({loansSummary.activeLoans.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.filterTabBtn,
              activeFilter === 'settled' && styles.filterTabBtnSelected,
            ]}
            onPress={() => setActiveFilter('settled')}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeFilter === 'settled' }}
          >
            <Text
              style={[
                styles.filterTabText,
                activeFilter === 'settled' && styles.filterTabTextSelected,
              ]}
            >
              Liquidados ({loansSummary.settledLoans.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Loans List */}
        {displayedLoans.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons
                name={
                  activeFilter === 'active'
                    ? 'checkmark-done-circle-outline'
                    : 'archive-outline'
                }
                size={36}
                color="#64748B"
              />
            </View>
            <Text style={styles.emptyTitle}>
              {activeFilter === 'active'
                ? 'Sin préstamos pendientes'
                : 'Aún no hay préstamos liquidados'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeFilter === 'active'
                ? 'Cuando uno le preste dinero al otro, regístralo aquí para llevar el control exacto de abonos y saldo restante.'
                : 'Los préstamos que se abonen al 100% aparecerán aquí como historial.'}
            </Text>
            {activeFilter === 'active' ? (
              <TouchableOpacity
                style={styles.emptyPrimaryBtn}
                onPress={handleOpenCreateLoan}
                accessibilityRole="button"
                accessibilityLabel="Registrar primer préstamo"
              >
                <Ionicons name="add" size={18} color="#FFFFFF" />
                <Text style={styles.emptyPrimaryBtnText}>Registrar préstamo</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : (
          displayedLoans.map((loan) => {
            const isExpanded = Boolean(expandedLoanIds[loan.loanId]);
            return (
              <View key={loan.loanId} style={styles.loanCard}>
                {/* Card Top Header */}
                <View style={styles.loanHeaderRow}>
                  <View style={styles.directionPill}>
                    <Ionicons
                      name="arrow-forward-circle"
                      size={15}
                      color={COLORS.electricBlue}
                    />
                    <Text style={styles.directionPillText} numberOfLines={1} ellipsizeMode="tail">
                      {loan.lenderName} prestó a {loan.borrowerName}
                    </Text>
                  </View>

                  <View style={styles.loanTopRight}>
                    <Text style={styles.loanDateText}>
                      {formatShortDate(loan.date)}
                    </Text>
                    <TouchableOpacity
                      style={styles.deleteLoanIconBtn}
                      onPress={() => handleDeleteLoan(loan)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Eliminar préstamo ${loan.note}`}
                    >
                      <Ionicons name="trash-outline" size={17} color="#94A3B8" />
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={styles.loanNoteTitle}>{loan.note}</Text>

                {/* 3-Column Financial Breakdown */}
                <View style={styles.loanAmountsGrid}>
                  <View style={styles.loanAmountCol}>
                    <Text style={styles.loanAmountColLabel}>PRESTADO</Text>
                    <Text style={styles.loanAmountColValue}>
                      {formatCurrency(loan.principalAmount)}
                    </Text>
                  </View>
                  <View style={styles.loanAmountCol}>
                    <Text style={styles.loanAmountColLabel}>ABONADO</Text>
                    <Text style={[styles.loanAmountColValue, { color: COLORS.emerald }]}>
                      {formatCurrency(loan.paidAmount)}
                    </Text>
                  </View>
                  <View style={styles.loanAmountCol}>
                    <Text style={styles.loanAmountColLabel}>RESTA</Text>
                    <Text
                      style={[
                        styles.loanAmountColValue,
                        {
                          color: loan.isSettled ? COLORS.textMuted : COLORS.crimson,
                        },
                      ]}
                    >
                      {formatCurrency(loan.remainingAmount)}
                    </Text>
                  </View>
                </View>

                {/* Progress Bar */}
                <View style={styles.loanProgressRow}>
                  <View style={styles.loanProgressTrack}>
                    <View
                      style={[
                        styles.loanProgressFill,
                        {
                          width: `${Math.min(Math.max(loan.progressPercentage, 0), 100)}%`,
                          backgroundColor: loan.isSettled
                            ? COLORS.emerald
                            : COLORS.electricBlue,
                        },
                      ]}
                    />
                  </View>
                  <Text style={styles.loanProgressLabel}>
                    {loan.progressPercentage.toFixed(0)}% pagado
                  </Text>
                </View>

                {/* Action Buttons for Active Loans */}
                {!loan.isSettled ? (
                  <View style={styles.loanActionsRow}>
                    <TouchableOpacity
                      style={styles.abonoBtn}
                      onPress={() => handleOpenAbonoModal(loan)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Registrar abono a ${loan.note}`}
                    >
                      <Ionicons name="add-circle-outline" size={17} color="#FFFFFF" />
                      <Text style={styles.abonoBtnText}>Registrar abono</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.settleFullBtn}
                      onPress={() => handleSettleLoanInFull(loan)}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={`Liquidar saldo restante de ${formatCurrency(loan.remainingAmount)}`}
                    >
                      <Ionicons name="checkmark-done" size={17} color="#047857" />
                      <Text style={styles.settleFullBtnText}>Liquidar total</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}

                {/* Payments History Toggle */}
                {loan.payments.length > 0 ? (
                  <View style={styles.paymentsSection}>
                    <TouchableOpacity
                      style={styles.paymentsToggleBtn}
                      onPress={() => toggleExpandHistory(loan.loanId)}
                      accessibilityRole="button"
                      accessibilityLabel="Ver historial de abonos"
                    >
                      <Ionicons
                        name={isExpanded ? 'chevron-up' : 'chevron-down'}
                        size={15}
                        color={COLORS.textSecondary}
                      />
                      <Text style={styles.paymentsToggleText}>
                        Historial de abonos ({loan.payments.length})
                      </Text>
                    </TouchableOpacity>

                    {isExpanded ? (
                      <View style={styles.paymentsList}>
                        {loan.payments.map((payment) => (
                          <View key={payment.id} style={styles.paymentItemRow}>
                            <View style={styles.paymentLeft}>
                              <Ionicons
                                name="checkmark-circle"
                                size={14}
                                color={COLORS.emerald}
                              />
                              <Text style={styles.paymentNoteText} numberOfLines={1}>
                                {payment.note} · {formatShortDate(payment.date)}
                              </Text>
                            </View>
                            <Text style={styles.paymentAmountText}>
                              +{formatCurrency(payment.amount)}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Create New Loan Modal */}
      <Modal
        visible={newLoanModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setNewLoanModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Nuevo Préstamo</Text>
            <Text style={styles.modalSubtitle}>
              Registra dinero prestado entre ustedes para llevar seguimiento de abonos hasta saldarlo.
            </Text>

            <Text style={styles.fieldLabel}>¿QUIÉN PRESTÓ EL DINERO?</Text>
            <View style={styles.directionSelectorRow}>
              <TouchableOpacity
                style={[
                  styles.directionOptionCard,
                  loanDirection === 'i_lent' && styles.directionOptionCardActive,
                ]}
                onPress={() => setLoanDirection('i_lent')}
                accessibilityRole="button"
                accessibilityState={{ selected: loanDirection === 'i_lent' }}
              >
                <Ionicons
                  name="arrow-up-circle-outline"
                  size={20}
                  color={loanDirection === 'i_lent' ? '#FFFFFF' : COLORS.electricBlue}
                />
                <Text
                  style={[
                    styles.directionOptionTitle,
                    loanDirection === 'i_lent' && styles.directionOptionTitleActive,
                  ]}
                  numberOfLines={1}
                >
                  Yo presté a {partnerName}
                </Text>
                <Text
                  style={[
                    styles.directionOptionSub,
                    loanDirection === 'i_lent' && styles.directionOptionSubActive,
                  ]}
                >
                  {partnerName} me debe
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.directionOptionCard,
                  loanDirection === 'partner_lent' && styles.directionOptionCardActive,
                ]}
                onPress={() => setLoanDirection('partner_lent')}
                accessibilityRole="button"
                accessibilityState={{ selected: loanDirection === 'partner_lent' }}
              >
                <Ionicons
                  name="arrow-down-circle-outline"
                  size={20}
                  color={loanDirection === 'partner_lent' ? '#FFFFFF' : COLORS.emerald}
                />
                <Text
                  style={[
                    styles.directionOptionTitle,
                    loanDirection === 'partner_lent' && styles.directionOptionTitleActive,
                  ]}
                  numberOfLines={1}
                >
                  {partnerName} me prestó
                </Text>
                <Text
                  style={[
                    styles.directionOptionSub,
                    loanDirection === 'partner_lent' && styles.directionOptionSubActive,
                  ]}
                >
                  Yo le debo
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>MONTO PRESTADO</Text>
            <View style={styles.amountInputBox}>
              <Text style={styles.currencyPrefix}>$</Text>
              <TextInput
                style={styles.amountInput}
                value={loanAmountDraft}
                onChangeText={setLoanAmountDraft}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#94A3B8"
                accessibilityLabel="Monto del préstamo"
              />
            </View>

            <View style={styles.quickChipsRow}>
              {QUICK_LOAN_AMOUNTS.map((inc) => (
                <TouchableOpacity
                  key={inc}
                  style={styles.quickChip}
                  onPress={() => handleQuickAddLoanAmount(inc)}
                >
                  <Text style={styles.quickChipText}>+${inc}</Text>
                </TouchableOpacity>
              ))}
              {loanAmountDraft.length > 0 ? (
                <TouchableOpacity
                  style={styles.clearChip}
                  onPress={() => setLoanAmountDraft('')}
                >
                  <Text style={styles.clearChipText}>Limpiar</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            <Text style={styles.fieldLabel}>CONCEPTO O MOTIVO</Text>
            <TextInput
              style={styles.noteInput}
              value={loanNoteDraft}
              onChangeText={setLoanNoteDraft}
              placeholder="Ej: Efectivo, adelanto compra, farmacia..."
              placeholderTextColor="#94A3B8"
              accessibilityLabel="Motivo del préstamo"
            />

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.noteSuggestionsRow}
            >
              {QUICK_LOAN_NOTES.map((suggestion) => (
                <TouchableOpacity
                  key={suggestion}
                  style={styles.noteSuggestionChip}
                  onPress={() => setLoanNoteDraft(suggestion)}
                >
                  <Text style={styles.noteSuggestionText}>{suggestion}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setNewLoanModalVisible(false)}
                disabled={savingLoan}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveNewLoan}
                disabled={savingLoan}
              >
                {savingLoan ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Guardar Préstamo</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Register Partial Repayment (Abono) Modal */}
      <Modal
        visible={Boolean(abonoModalLoan)}
        transparent
        animationType="fade"
        onRequestClose={() => setAbonoModalLoan(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Registrar Abono</Text>
            {abonoModalLoan ? (
              <Text style={styles.modalSubtitle}>
                Préstamo: &quot;{abonoModalLoan.note}&quot; ({abonoModalLoan.borrowerName} abona a{' '}
                {abonoModalLoan.lenderName}).{'\n'}Saldo pendiente:{' '}
                <Text style={{ fontWeight: '800', color: COLORS.textPrimary }}>
                  {formatCurrency(abonoModalLoan.remainingAmount)}
                </Text>
              </Text>
            ) : null}

            <View style={styles.amountInputBox}>
              <Text style={styles.currencyPrefix}>$</Text>
              <TextInput
                style={styles.amountInput}
                value={abonoAmountDraft}
                onChangeText={setAbonoAmountDraft}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#94A3B8"
                autoFocus
                accessibilityLabel="Monto del abono"
              />
            </View>

            {abonoModalLoan ? (
              <View style={styles.quickChipsRow}>
                {[
                  {
                    label: '25%',
                    val: Math.round(abonoModalLoan.remainingAmount * 25) / 100,
                  },
                  {
                    label: '50%',
                    val: Math.round(abonoModalLoan.remainingAmount * 50) / 100,
                  },
                  {
                    label: 'Liquidar 100%',
                    val: abonoModalLoan.remainingAmount,
                  },
                ].map((preset) => (
                  <TouchableOpacity
                    key={preset.label}
                    style={styles.quickChip}
                    onPress={() => setAbonoAmountDraft(String(preset.val))}
                  >
                    <Text style={styles.quickChipText}>
                      {preset.label} ({formatCurrency(preset.val)})
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <Text style={styles.fieldLabel}>NOTA DEL ABONO (OPCIONAL)</Text>
            <TextInput
              style={styles.noteInput}
              value={abonoNoteDraft}
              onChangeText={setAbonoNoteDraft}
              placeholder="Ej: Transferencia bancaria, efectivo..."
              placeholderTextColor="#94A3B8"
            />

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setAbonoModalLoan(null)}
                disabled={savingAbono}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.modalSaveBtn, { backgroundColor: COLORS.emerald }]}
                onPress={handleSaveAbono}
                disabled={savingAbono}
              >
                {savingAbono ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Confirmar Abono</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <BottomTabBar
        activeTab="Loans"
        onSelectTab={handleSelectTab}
        onPressAddExpense={() => navigation.navigate('AddExpense')}
        activeLoansCount={loansSummary.activeLoans.length}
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
    padding: 18,
    marginBottom: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  obsidianTopRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 14,
  },
  obsidianBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  obsidianBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    flexShrink: 1,
  },
  newLoanTopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    backgroundColor: COLORS.electricBlue,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  newLoanTopBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  heroLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1.1,
    marginBottom: 4,
  },
  heroAmount: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
    marginBottom: 8,
  },
  netStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    gap: 6,
  },
  netStatusPillActive: {
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
  },
  netStatusPillClear: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  netStatusText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
  },
  hairlineDivider: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    marginVertical: 14,
  },
  metricsFooterRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  metricFooterBox: {
    alignItems: 'center',
    flex: 1,
  },
  metricFooterValue: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metricFooterLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  metricFooterDivider: {
    width: 1,
    height: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
  },
  infoNoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 14,
    gap: 8,
  },
  infoNoteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: '#1E3A8A',
    fontWeight: '500',
  },
  filterTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: RADIUS.md,
    padding: 4,
    marginBottom: 14,
  },
  filterTabBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: RADIUS.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterTabBtnSelected: {
    backgroundColor: COLORS.surface,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  filterTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  filterTabTextSelected: {
    color: COLORS.textPrimary,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    padding: 28,
    alignItems: 'center',
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.obsidian,
    paddingHorizontal: 18,
    minHeight: 44,
    borderRadius: RADIUS.pill,
    gap: 6,
  },
  emptyPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  loanCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  loanHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  directionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  directionPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
    flexShrink: 1,
  },
  loanTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
  },
  loanDateText: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontWeight: '500',
  },
  deleteLoanIconBtn: {
    padding: 4,
  },
  loanNoteTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 12,
  },
  loanAmountsGrid: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  loanAmountCol: {
    flex: 1,
    alignItems: 'center',
  },
  loanAmountColLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  loanAmountColValue: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  loanProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  loanProgressTrack: {
    flex: 1,
    height: 8,
    backgroundColor: '#E2E8F0',
    borderRadius: 4,
    overflow: 'hidden',
  },
  loanProgressFill: {
    height: '100%',
    borderRadius: 4,
  },
  loanProgressLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  loanActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  abonoBtn: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.obsidian,
    borderRadius: RADIUS.md,
    gap: 6,
  },
  abonoBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  settleFullBtn: {
    flex: 1,
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: RADIUS.md,
    gap: 6,
  },
  settleFullBtnText: {
    color: '#047857',
    fontSize: 13,
    fontWeight: '700',
  },
  paymentsSection: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
  },
  paymentsToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  paymentsToggleText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  paymentsList: {
    marginTop: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.sm,
    padding: 8,
    gap: 6,
  },
  paymentItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paymentLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 6,
    marginRight: 8,
  },
  paymentNoteText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '500',
    flex: 1,
  },
  paymentAmountText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.emerald,
    fontVariant: ['tabular-nums'],
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textMuted,
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textMuted,
    letterSpacing: 0.6,
    marginBottom: 6,
    marginTop: 8,
  },
  directionSelectorRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  directionOptionCard: {
    flex: 1,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    padding: 10,
    alignItems: 'center',
  },
  directionOptionCardActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  directionOptionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 4,
  },
  directionOptionTitleActive: {
    color: '#FFFFFF',
  },
  directionOptionSub: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  directionOptionSubActive: {
    color: '#CBD5E1',
  },
  amountInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  currencyPrefix: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginRight: 6,
  },
  amountInput: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.electricBlue,
    minHeight: 48,
    fontVariant: ['tabular-nums'],
  },
  quickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  quickChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  clearChip: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  clearChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.crimson,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 8,
  },
  noteSuggestionsRow: {
    gap: 6,
    paddingBottom: 12,
  },
  noteSuggestionChip: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
  },
  noteSuggestionText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.electricBlue,
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  modalCancelBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  modalSaveBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.obsidian,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
