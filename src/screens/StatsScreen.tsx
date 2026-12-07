import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Share,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomTabBar,
  COLORS,
  CoupleBalanceCard,
  RADIUS,
  type AppTabKey,
} from '../components/ui';
import {
  getCategoryBudgets,
  setCategoryBudget,
} from '../services/budgetService';
import {
  fetchExpenses,
  getCachedExpenses,
  subscribeToLocalExpenses,
} from '../services/expenseService';
import {
  getCachedLoansSummary,
  subscribeToLocalLoans,
} from '../services/loanService';
import type {
  CategoryBudgetMap,
  CategoryStat,
  Expense,
  StatsScreenProps,
} from '../types';
import { calculateCoupleBalance, stepMonthYear } from '../utils/balance';
import {
  formatCurrency,
  formatMonthYearLabel,
  isSameMonthAndYear,
  parseAmountInput,
  resolveCategoryColor,
} from '../utils/formatters';

const CATEGORY_LIMIT_PRESETS = [50, 100, 200, 300, 500];

export default function StatsScreen({ navigation, route }: StatsScreenProps) {
  const insets = useSafeAreaInsets();
  const now = useMemo(() => new Date(), []);

  const [selectedMonth, setSelectedMonth] = useState(
    route.params?.month ?? now.getMonth(),
  );
  const [selectedYear, setSelectedYear] = useState(
    route.params?.year ?? now.getFullYear(),
  );

  const [allExpenses, setAllExpenses] = useState<Expense[]>(() => getCachedExpenses());
  const [categoryBudgets, setCategoryBudgets] = useState<CategoryBudgetMap>({});
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [editingCategoryName, setEditingCategoryName] = useState<string | null>(null);
  const [categoryLimitDraft, setCategoryLimitDraft] = useState('');

  const [activeLoansCount, setActiveLoansCount] = useState(
    () => getCachedLoansSummary().activeLoans.length,
  );

  useEffect(() => {
    const unsubscribe = subscribeToLocalExpenses((nextExpenses) => {
      setAllExpenses(nextExpenses);
    });
    const unsubscribeLoans = subscribeToLocalLoans((summary) => {
      setActiveLoansCount(summary.activeLoans.length);
    });
    return () => {
      unsubscribe();
      unsubscribeLoans();
    };
  }, []);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      const [expenses, savedLimits] = await Promise.all([
        fetchExpenses(),
        getCategoryBudgets(),
      ]);
      setAllExpenses(expenses);
      setCategoryBudgets(savedLimits);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'No se pudieron cargar las estadísticas.';
      setErrorMessage(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadStats();
    }, [loadStats]),
  );

  const monthlyExpenses = useMemo(
    () =>
      allExpenses.filter((item) =>
        isSameMonthAndYear(item.date, selectedMonth, selectedYear),
      ),
    [allExpenses, selectedMonth, selectedYear],
  );

  const { categoryStats, total } = useMemo(() => {
    const grouped = new Map<
      string,
      { name: string; total: number; count: number; icon: string; color: string | null }
    >();
    let totalSum = 0;

    monthlyExpenses.forEach((item) => {
      const catName = item.categories?.name || 'Otros';
      const amount = Number(item.amount);
      const existing = grouped.get(catName);

      if (existing) {
        existing.total += amount;
        existing.count += 1;
      } else {
        grouped.set(catName, {
          name: catName,
          total: amount,
          count: 1,
          icon: item.categories?.icon || 'help-circle-outline',
          color: item.categories?.color ?? null,
        });
      }

      totalSum += amount;
    });

    const sortedStats: CategoryStat[] = Array.from(grouped.values())
      .sort((a, b) => b.total - a.total)
      .map((entry, index) => ({
        name: entry.name,
        total: entry.total,
        count: entry.count,
        percentage: totalSum > 0 ? (entry.total / totalSum) * 100 : 0,
        icon: entry.icon,
        color: resolveCategoryColor(entry.color, index, entry.name),
      }));

    return { categoryStats: sortedStats, total: totalSum };
  }, [monthlyExpenses]);

  const coupleBalance = useMemo(
    () => calculateCoupleBalance(monthlyExpenses),
    [monthlyExpenses],
  );

  const averageExpense = useMemo(
    () => (monthlyExpenses.length > 0 ? total / monthlyExpenses.length : 0),
    [monthlyExpenses.length, total],
  );

  const handleStepMonth = (delta: -1 | 1) => {
    const next = stepMonthYear(selectedMonth, selectedYear, delta);
    setSelectedMonth(next.month);
    setSelectedYear(next.year);
  };

  const periodLabel = formatMonthYearLabel(selectedMonth, selectedYear);

  const handleShareWhatsAppReport = async () => {
    const topCats = categoryStats
      .slice(0, 4)
      .map((c) => `  • ${c.name}: ${formatCurrency(c.total)} (${c.percentage.toFixed(0)}%)`)
      .join('\n');

    const reportLines = [
      `📊 *Resumen Mensual — ${periodLabel}*`,
      `💰 *Total gastado:* ${formatCurrency(total)} (${monthlyExpenses.length} movimientos)`,
      '',
      `⚖️ *Balance 50/50:*`,
      `  ${coupleBalance.settlementText}`,
      ...coupleBalance.explanationLines.map((l) => `  ${l}`),
      '',
      topCats ? `📂 *Principales categorías:*\n${topCats}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await Share.share({
        message: reportLines,
      });
    } catch {
      // Non-fatal
    }
  };

  const handleOpenCategoryLimitModal = (catName: string) => {
    const existingLimit = categoryBudgets[catName];
    setEditingCategoryName(catName);
    setCategoryLimitDraft(existingLimit ? String(existingLimit) : '');
  };

  const handleSaveCategoryLimit = async () => {
    if (!editingCategoryName) {
      return;
    }
    if (!categoryLimitDraft.trim()) {
      const updated = await setCategoryBudget(editingCategoryName, null);
      setCategoryBudgets(updated);
      setEditingCategoryName(null);
      return;
    }

    const parsed = parseAmountInput(categoryLimitDraft);
    if (parsed === null) {
      Alert.alert('Monto inválido', 'Ingresa un tope válido mayor a $0.');
      return;
    }
    const updated = await setCategoryBudget(editingCategoryName, parsed);
    setCategoryBudgets(updated);
    setEditingCategoryName(null);
  };

  const handleClearCategoryLimit = async () => {
    if (!editingCategoryName) {
      return;
    }
    const updated = await setCategoryBudget(editingCategoryName, null);
    setCategoryBudgets(updated);
    setEditingCategoryName(null);
  };

  const handleSelectTab = (tab: AppTabKey) => {
    if (tab === 'Stats') {
      return;
    }
    navigation.navigate(tab);
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.list,
          {
            paddingTop: Math.max(insets.top + 8, 24),
            paddingBottom: Math.max(insets.bottom + 110, 125),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadStats}
            tintColor="#0A84FF"
          />
        }
      >
        {/* Obsidian Wallet Header Card */}
        <View style={styles.obsidianCard}>
          <View style={styles.headerNavRow}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.navigate('Home')}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Volver a Inicio"
            >
              <Ionicons name="chevron-back" size={20} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">
              Análisis Mensual
            </Text>
            <TouchableOpacity
              style={styles.shareReportBtn}
              onPress={handleShareWhatsAppReport}
              accessibilityRole="button"
              accessibilityLabel="Compartir resumen del mes por WhatsApp"
            >
              <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
              <Text style={styles.shareReportBtnText}>Compartir</Text>
            </TouchableOpacity>
          </View>

          {/* Interactive Month/Year Switcher Pill */}
          <View style={styles.monthSelector}>
            <TouchableOpacity
              style={styles.monthChevronButton}
              onPress={() => handleStepMonth(-1)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Mes anterior"
            >
              <Ionicons name="chevron-back" size={17} color="#FFFFFF" />
            </TouchableOpacity>
            <Text
              style={styles.periodSubtitle}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {periodLabel}
            </Text>
            <TouchableOpacity
              style={styles.monthChevronButton}
              onPress={() => handleStepMonth(1)}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Mes siguiente"
            >
              <Ionicons name="chevron-forward" size={17} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <Text style={styles.totalLabel}>TOTAL DEL MES</Text>
          <Text
            style={styles.totalAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityLabel={`Total del mes ${formatCurrency(total)}`}
          >
            {formatCurrency(total)}
          </Text>

          <View style={styles.hairlineDivider} />

          <View style={styles.summaryBadgesRow}>
            <View style={styles.summaryBadge}>
              <Ionicons name="receipt-outline" size={14} color="#38BDF8" />
              <Text style={styles.summaryBadgeText}>
                {monthlyExpenses.length}{' '}
                {monthlyExpenses.length === 1 ? 'movimiento' : 'movimientos'}
              </Text>
            </View>
            <View style={styles.summaryBadge}>
              <Ionicons name="analytics-outline" size={14} color="#10B981" />
              <Text style={styles.summaryBadgeText}>
                Promedio: {formatCurrency(averageExpense)}
              </Text>
            </View>
          </View>
        </View>

        {errorMessage ? (
          <View style={styles.errorBanner} accessibilityRole="alert">
            <Text style={styles.errorText}>{errorMessage}</Text>
            <TouchableOpacity
              style={styles.retryButton}
              onPress={loadStats}
              accessibilityRole="button"
              accessibilityLabel="Reintentar carga de estadísticas"
            >
              <Text style={styles.retryButtonText}>Reintentar</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {categoryStats.length === 0 && !loading && !errorMessage ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="pie-chart-outline" size={36} color="#64748B" />
            </View>
            <Text style={styles.emptyTitle}>Sin gastos registrados en {periodLabel}</Text>
            <Text style={styles.emptySubtitle}>
              Usa las flechas superiores para consultar otro mes o registra un nuevo gasto.
            </Text>
          </View>
        ) : (
          <>
            <CoupleBalanceCard balance={coupleBalance} />

            <View style={styles.sectionHeaderRow}>
              <View>
                <Text style={styles.sectionHeading} accessibilityRole="header">
                  Desglose por Categoría
                </Text>
                <Text style={styles.sectionSubhint}>
                  Toca una categoría para definir un tope mensual
                </Text>
              </View>
              <Text style={styles.sectionCount}>
                {categoryStats.length}{' '}
                {categoryStats.length === 1 ? 'categoría' : 'categorías'}
              </Text>
            </View>

            {categoryStats.map((cat) => {
              const iconName = (cat.icon ||
                'help-circle-outline') as keyof typeof Ionicons.glyphMap;
              const transactionLabel =
                cat.count === 1 ? '1 transacción' : `${cat.count} transacciones`;

              const catLimit = categoryBudgets[cat.name];
              const hasLimit = typeof catLimit === 'number' && catLimit > 0;
              const limitRatio = hasLimit ? (cat.total / catLimit) * 100 : 0;
              const limitStatus: 'healthy' | 'warning' | 'exceeded' =
                hasLimit && cat.total > catLimit
                  ? 'exceeded'
                  : hasLimit && limitRatio >= 80
                    ? 'warning'
                    : 'healthy';

              const limitBadgeColor =
                limitStatus === 'exceeded'
                  ? COLORS.crimson
                  : limitStatus === 'warning'
                    ? COLORS.amber
                    : COLORS.emerald;

              const limitStatusText =
                limitStatus === 'exceeded'
                  ? `Tope superado (${formatCurrency(catLimit!)})`
                  : limitStatus === 'warning'
                    ? `Atención ${limitRatio.toFixed(0)}% de ${formatCurrency(catLimit!)}`
                    : `Dentro del tope (${formatCurrency(catLimit!)})`;

              return (
                <TouchableOpacity
                  key={cat.name}
                  style={styles.card}
                  activeOpacity={0.8}
                  onPress={() => handleOpenCategoryLimitModal(cat.name)}
                  accessible
                  accessibilityRole="button"
                  accessibilityLabel={`${cat.name}: ${formatCurrency(cat.total)}, ${cat.percentage.toFixed(1)} por ciento del total, ${transactionLabel}. Toca para configurar tope mensual.`}
                >
                  <View style={styles.row}>
                    <View
                      style={[
                        styles.iconContainer,
                        { backgroundColor: `${cat.color}18` },
                      ]}
                    >
                      <Ionicons name={iconName} size={20} color={cat.color} />
                    </View>

                    <View style={styles.info}>
                      <Text style={styles.catName}>{cat.name}</Text>
                      <Text style={styles.count}>{transactionLabel}</Text>
                    </View>

                    <View style={styles.amountContainer}>
                      <Text style={styles.amount}>{formatCurrency(cat.total)}</Text>
                      <View
                        style={[
                          styles.percentagePill,
                          { backgroundColor: `${cat.color}18` },
                        ]}
                      >
                        <Text style={[styles.percentage, { color: cat.color }]}>
                          {cat.percentage.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={styles.progressBarBackground}>
                    <View
                      style={[
                        styles.progressBarFill,
                        {
                          width: `${Math.min(
                            Math.max(hasLimit ? limitRatio : cat.percentage, 0),
                            100,
                          )}%`,
                          backgroundColor: hasLimit ? limitBadgeColor : cat.color,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.limitFooterRow}>
                    {hasLimit ? (
                      <View
                        style={[
                          styles.limitStatusBadge,
                          { backgroundColor: `${limitBadgeColor}18` },
                        ]}
                      >
                        <View
                          style={[
                            styles.limitStatusDot,
                            { backgroundColor: limitBadgeColor },
                          ]}
                        />
                        <Text
                          style={[
                            styles.limitStatusLabel,
                            { color: limitBadgeColor },
                          ]}
                        >
                          {limitStatusText}
                        </Text>
                      </View>
                    ) : (
                      <Text style={styles.setLimitPromptText}>
                        + Definir tope mensual para {cat.name}
                      </Text>
                    )}
                    <Ionicons name="options-outline" size={14} color="#94A3B8" />
                  </View>
                </TouchableOpacity>
              );
            })}
          </>
        )}
      </ScrollView>

      {/* Category Monthly Limit Modal */}
      <Modal
        visible={Boolean(editingCategoryName)}
        transparent
        animationType="fade"
        onRequestClose={() => setEditingCategoryName(null)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Tope para {editingCategoryName}
            </Text>
            <Text style={styles.modalSubtitle}>
              Recibe alertas visuales cuando el gasto mensual en esta categoría supere el 80% o el 100% de tu límite.
            </Text>

            <View style={styles.modalInputRow}>
              <Text style={styles.modalCurrency}>$</Text>
              <TextInput
                style={styles.modalInput}
                value={categoryLimitDraft}
                onChangeText={setCategoryLimitDraft}
                keyboardType="decimal-pad"
                placeholder="200.00"
                placeholderTextColor="#94A3B8"
                autoFocus
              />
            </View>

            <View style={styles.presetChipsRow}>
              {CATEGORY_LIMIT_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={styles.presetChip}
                  onPress={() => setCategoryLimitDraft(String(preset))}
                >
                  <Text style={styles.presetChipText}>${preset}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalActionsRow}>
              {editingCategoryName && categoryBudgets[editingCategoryName] ? (
                <TouchableOpacity
                  style={styles.removeLimitBtn}
                  onPress={handleClearCategoryLimit}
                >
                  <Text style={styles.removeLimitText}>Quitar tope</Text>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setEditingCategoryName(null)}
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSaveBtn}
                onPress={handleSaveCategoryLimit}
              >
                <Text style={styles.modalSaveText}>Guardar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <BottomTabBar
        activeTab="Stats"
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
  list: {
    paddingHorizontal: 18,
  },
  obsidianCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 18,
    marginBottom: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  headerNavRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  shareReportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.electricBlue,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  shareReportBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  monthSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 6,
    height: 38,
    minWidth: 190,
    maxWidth: 240,
    marginBottom: 14,
  },
  monthChevronButton: {
    width: 34,
    height: 38,
    justifyContent: 'center',
    alignItems: 'center',
  },
  periodSubtitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    paddingHorizontal: 8,
    textAlign: 'center',
  },
  totalLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  totalAmount: {
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  hairlineDivider: {
    width: '100%',
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    marginVertical: 14,
  },
  summaryBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  summaryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.pill,
    gap: 6,
  },
  summaryBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#E2E8F0',
    fontVariant: ['tabular-nums'],
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  sectionSubhint: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    padding: 14,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorText: {
    color: '#991B1B',
    fontSize: 13,
    flex: 1,
    marginRight: 12,
  },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: 14,
    backgroundColor: '#DC2626',
    borderRadius: RADIUS.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  emptyIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted,
    marginTop: 6,
    textAlign: 'center',
  },
  card: {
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  info: {
    flex: 1,
    marginRight: 8,
  },
  catName: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  count: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  amountContainer: {
    alignItems: 'flex-end',
  },
  amount: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  percentagePill: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  percentage: {
    fontSize: 11,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  progressBarBackground: {
    height: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  limitFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  limitStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.pill,
    gap: 5,
  },
  limitStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  limitStatusLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  setLimitPromptText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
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
    lineHeight: 19,
    color: COLORS.textMuted,
    marginBottom: 14,
  },
  modalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  modalCurrency: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginRight: 6,
  },
  modalInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.electricBlue,
    minHeight: 46,
    fontVariant: ['tabular-nums'],
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  presetChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
  },
  removeLimitBtn: {
    marginRight: 'auto',
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  removeLimitText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.crimson,
  },
  modalCancelBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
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
    paddingHorizontal: 16,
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
