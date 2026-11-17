import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  TextInput,
  Modal,
  ScrollView,
  ActivityIndicator,
  type AccessibilityActionEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomTabBar,
  COLORS,
  CoupleBalanceCard,
  DynamicIslandBanner,
  ObsidianWalletPass,
  RADIUS,
  SegmentedControl,
  type AppTabKey,
} from '../components/ui';
import { signOut, updateUserPassword } from '../services/authService';
import {
  BUDGET_PRESETS,
  DEFAULT_MONTHLY_BUDGET,
  getMonthlyBudget,
  setMonthlyBudget,
} from '../services/budgetService';
import {
  createExpense,
  deleteExpense,
  fetchCategories,
  fetchExpenses,
  getCachedExpenses,
  subscribeToExpenses,
  subscribeToLocalExpenses,
} from '../services/expenseService';
import { getHouseholdMembers } from '../services/groupService';
import {
  fetchCoupleLoans,
  getCachedLoansSummary,
  subscribeToLocalLoans,
} from '../services/loanService';
import {
  getOfflineExpenses,
  syncOfflineQueue,
} from '../services/offlineQueueService';
import {
  getRecurringTemplates,
  isRecurringPaidInPeriod,
} from '../services/recurringService';
import type {
  Category,
  CoupleLoansSummary,
  Expense,
  HomeScreenProps,
  Profile,
  RecurringExpenseTemplate,
} from '../types';
import {
  calculateBudgetBurnRate,
  calculateCoupleBalance,
  stepMonthYear,
} from '../utils/balance';
import {
  formatCurrency,
  formatDayGroupLabel,
  formatLocalIsoTimestamp,
  formatMonthYearLabel,
  formatShortDate,
  getDayGroupKey,
  isSameMonthAndYear,
  parseAmountInput,
  resolveCategoryColor,
} from '../utils/formatters';

const ALL_MEMBERS_OPTION = 'Todos';

export default function HomeScreen({ navigation }: HomeScreenProps) {
  const insets = useSafeAreaInsets();
  const now = useMemo(() => new Date(), []);

  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMember, setSelectedMember] = useState<string>(ALL_MEMBERS_OPTION);
  const [searchQuery, setSearchQuery] = useState('');

  const [expenses, setExpenses] = useState<Expense[]>(() => getCachedExpenses());
  const [categories, setCategories] = useState<Category[]>([]);
  const [monthlyBudget, setMonthlyBudgetState] = useState<number>(
    DEFAULT_MONTHLY_BUDGET,
  );
  const [recurringTemplates, setRecurringTemplates] = useState<
    RecurringExpenseTemplate[]
  >([]);
  const [loansSummary, setLoansSummary] = useState<CoupleLoansSummary>(() =>
    getCachedLoansSummary(),
  );

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [settlingBalance, setSettlingBalance] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isNetworkOffline, setIsNetworkOffline] = useState(false);

  const [household, setHousehold] = useState<{
    currentProfile: Profile | null;
    partnerProfile: Profile | null;
  }>({ currentProfile: null, partnerProfile: null });

  const [budgetModalVisible, setBudgetModalVisible] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');

  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [newPasswordDraft, setNewPasswordDraft] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);

  // Instant ("en caliente") local expense & loan subscriptions
  useEffect(() => {
    const unsubscribeLocal = subscribeToLocalExpenses((nextExpenses) => {
      setExpenses(nextExpenses);
    });
    const unsubscribeLoans = subscribeToLocalLoans((nextLoans) => {
      setLoansSummary(nextLoans);
    });
    return () => {
      unsubscribeLocal();
      unsubscribeLoans();
    };
  }, []);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    setIsNetworkOffline(false);

    getMonthlyBudget()
      .then((savedBudget) => {
        setMonthlyBudgetState(savedBudget);
      })
      .catch(() => {});

    getRecurringTemplates()
      .then((templates) => {
        setRecurringTemplates(templates);
      })
      .catch(() => {});

    fetchCategories()
      .then((cats) => {
        setCategories(cats);
      })
      .catch(() => {});

    getHouseholdMembers()
      .then((householdData) => {
        setHousehold(householdData);
      })
      .catch(() => {});

    fetchCoupleLoans().catch(() => {});

    try {
      const loadedExpenses = await fetchExpenses();
      setExpenses(loadedExpenses);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'No se pudieron cargar los gastos.';
      setErrorMessage(message);
      const lower = message.toLowerCase();
      if (
        lower.includes('network') ||
        lower.includes('fetch') ||
        lower.includes('conexión') ||
        lower.includes('offline')
      ) {
        setIsNetworkOffline(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Supabase Realtime Channel Subscription
  useEffect(() => {
    const unsubscribe = subscribeToExpenses(() => {
      loadDashboardData();
    });

    return () => {
      unsubscribe();
    };
  }, [loadDashboardData]);

  useFocusEffect(
    useCallback(() => {
      loadDashboardData();
    }, [loadDashboardData]),
  );

  const handleManualSync = useCallback(async () => {
    const queued = await getOfflineExpenses();
    if (queued.length > 0) {
      setSyncing(true);
    }
    try {
      if (queued.length > 0) {
        await syncOfflineQueue();
      }
      await loadDashboardData();
    } finally {
      setSyncing(false);
    }
  }, [loadDashboardData]);

  const pendingOfflineCount = useMemo(
    () => expenses.filter((item) => item.isPendingSync).length,
    [expenses],
  );

  const periodExpenses = useMemo(
    () =>
      expenses.filter((item) =>
        isSameMonthAndYear(item.date, selectedMonth, selectedYear),
      ),
    [expenses, selectedMonth, selectedYear],
  );

  const totalMonth = useMemo(
    () => periodExpenses.reduce((acc, item) => acc + Number(item.amount), 0),
    [periodExpenses],
  );

  const coupleBalance = useMemo(
    () => calculateCoupleBalance(periodExpenses),
    [periodExpenses],
  );

  const burnRate = useMemo(
    () =>
      calculateBudgetBurnRate(
        totalMonth,
        monthlyBudget,
        selectedMonth,
        selectedYear,
      ),
    [totalMonth, monthlyBudget, selectedMonth, selectedYear],
  );

  const memberFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of periodExpenses) {
      const name = item.profiles?.full_name?.trim();
      if (name) {
        names.add(name);
      }
    }
    return [ALL_MEMBERS_OPTION, ...Array.from(names)];
  }, [periodExpenses]);

  const filteredExpenses = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    return periodExpenses.filter((item) => {
      if (selectedMember !== ALL_MEMBERS_OPTION) {
        const payer = item.profiles?.full_name?.trim() || 'Miembro del hogar';
        if (payer !== selectedMember) {
          return false;
        }
      }

      if (normalizedQuery.length > 0) {
        const descMatch = item.description.toLowerCase().includes(normalizedQuery);
        const catMatch = (item.categories?.name || '')
          .toLowerCase()
          .includes(normalizedQuery);
        const payerMatch = (item.profiles?.full_name || '')
          .toLowerCase()
          .includes(normalizedQuery);
        return descMatch || catMatch || payerMatch;
      }

      return true;
    });
  }, [periodExpenses, selectedMember, searchQuery]);

  // Compute day totals and first-item-of-day flags for daily grouping headers
  const dayGroupMeta = useMemo(() => {
    const totalsByDay = new Map<string, number>();
    const firstExpenseIdByDay = new Map<string, number>();

    for (const exp of filteredExpenses) {
      const dayKey = getDayGroupKey(exp.date);
      totalsByDay.set(dayKey, (totalsByDay.get(dayKey) || 0) + Number(exp.amount));
      if (!firstExpenseIdByDay.has(dayKey)) {
        firstExpenseIdByDay.set(dayKey, exp.id);
      }
    }

    return { totalsByDay, firstExpenseIdByDay };
  }, [filteredExpenses]);

  const handleStepMonth = useCallback(
    (delta: -1 | 1) => {
      const next = stepMonthYear(selectedMonth, selectedYear, delta);
      setSelectedMonth(next.month);
      setSelectedYear(next.year);
      setSelectedMember(ALL_MEMBERS_OPTION);
    },
    [selectedMonth, selectedYear],
  );

  const handleOpenBudgetModal = useCallback(() => {
    setBudgetDraft(String(monthlyBudget));
    setBudgetModalVisible(true);
  }, [monthlyBudget]);

  const handleSaveBudget = useCallback(async () => {
    const parsed = parseAmountInput(budgetDraft);
    if (parsed === null) {
      Alert.alert(
        'Meta inválida',
        'Por favor ingresa un presupuesto mensual mayor a 0.',
      );
      return;
    }
    const updated = await setMonthlyBudget(parsed);
    setMonthlyBudgetState(updated);
    setBudgetModalVisible(false);
  }, [budgetDraft]);

  // 1-Tap Settlement of the 50/50 Monthly Balance
  const handleSettleMonthBalance = useCallback(() => {
    if (coupleBalance.isBalanced || coupleBalance.transferAmount <= 0) {
      return;
    }

    const debtor = coupleBalance.debtorName || 'Deudor';
    const creditor = coupleBalance.creditorName || 'Acreedor';
    const amount = coupleBalance.transferAmount;

    Alert.alert(
      'Saldar balance del mes',
      `¿Confirmas que ${debtor} transfirió o cubrió ${formatCurrency(amount)} a ${creditor}? Se registrará un movimiento de liquidación para dejar el termómetro 50/50 en $0.00.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: `Saldar ${formatCurrency(amount)}`,
          onPress: async () => {
            setSettlingBalance(true);
            try {
              const isPartnerDebtor =
                household.partnerProfile?.full_name?.trim() === debtor;
              const debtorProfileId = isPartnerDebtor
                ? household.partnerProfile?.id
                : household.currentProfile?.id;

              const defaultCat = categories[0] ?? {
                id: 1,
                name: 'Ajuste / Liquidación',
                icon: 'checkmark-done-circle-outline',
                color: '#10B981',
              };

              const targetDate =
                selectedMonth === now.getMonth() &&
                selectedYear === now.getFullYear()
                  ? formatLocalIsoTimestamp(new Date())
                  : formatLocalIsoTimestamp(
                      new Date(selectedYear, selectedMonth, 15, 12, 0, 0),
                    );

              await createExpense(
                {
                  amount,
                  description: `Liquidación 50/50 (${debtor} → ${creditor})`,
                  category_id: defaultCat.id,
                  date: targetDate,
                  split_ratio: '100_partner',
                  paid_by_profile_id: debtorProfileId,
                },
                {
                  category: defaultCat,
                  profileName: debtor,
                },
              );
            } catch (error: unknown) {
              const msg =
                error instanceof Error
                  ? error.message
                  : 'No se pudo registrar la liquidación.';
              Alert.alert('Error', msg);
            } finally {
              setSettlingBalance(false);
            }
          },
        },
      ],
    );
  }, [
    coupleBalance,
    household,
    categories,
    selectedMonth,
    selectedYear,
    now,
  ]);

  // 1-Tap Check-Off for Recurring Fixed Bills
  const handleQuickPayRecurring = useCallback(
    (template: RecurringExpenseTemplate) => {
      const alreadyPaid = isRecurringPaidInPeriod(template, periodExpenses);
      if (alreadyPaid) {
        Alert.alert(
          'Ya registrado este mes',
          `"${template.label}" ya figura como pagado en ${formatMonthYearLabel(selectedMonth, selectedYear)}.`,
        );
        return;
      }

      Alert.alert(
        'Registrar gasto fijo',
        `¿Registrar "${template.label}" por ${formatCurrency(template.defaultAmount)} (${template.splitRatio === '50_50' ? '50/50 Compartido' : template.splitRatio === '100_mine' ? '100% Mío' : '100% Pareja'})?`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Registrar ahora',
            onPress: async () => {
              const matchedCat =
                categories.find((c) =>
                  c.name
                    .toLowerCase()
                    .includes(template.categoryNameHint.toLowerCase()),
                ) ??
                categories[0] ?? {
                  id: 1,
                  name: template.categoryNameHint || 'Servicios',
                  icon: template.icon,
                  color: null,
                };

              const targetDate =
                selectedMonth === now.getMonth() &&
                selectedYear === now.getFullYear()
                  ? formatLocalIsoTimestamp(new Date())
                  : formatLocalIsoTimestamp(
                      new Date(selectedYear, selectedMonth, 10, 12, 0, 0),
                    );

              try {
                await createExpense(
                  {
                    amount: template.defaultAmount,
                    description: template.label,
                    category_id: matchedCat.id,
                    date: targetDate,
                    split_ratio: template.splitRatio,
                    paid_by_profile_id: household.currentProfile?.id,
                  },
                  {
                    category: matchedCat,
                    profileName: household.currentProfile?.full_name || 'Yo',
                  },
                );
              } catch (error: unknown) {
                const msg =
                  error instanceof Error
                    ? error.message
                    : 'No se pudo registrar el gasto fijo.';
                Alert.alert('Error', msg);
              }
            },
          },
        ],
      );
    },
    [periodExpenses, selectedMonth, selectedYear, categories, now, household],
  );

  const handleSaveNewPassword = useCallback(async () => {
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
      const message =
        error instanceof Error
          ? error.message
          : 'No se pudo actualizar la contraseña.';
      Alert.alert('Error', message);
    } finally {
      setChangingPassword(false);
    }
  }, [newPasswordDraft]);

  const confirmDeleteExpense = useCallback(
    (item: Expense) => {
      Alert.alert(
        'Eliminar gasto',
        `¿Estás seguro de que quieres eliminar "${item.description}" por ${formatCurrency(item.amount)}? Esta acción no se puede deshacer.`,
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: 'Eliminar',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteExpense(item.id);
                await loadDashboardData();
              } catch (error: unknown) {
                const message =
                  error instanceof Error ? error.message : 'No se pudo eliminar el gasto.';
                Alert.alert('Error', message);
              }
            },
          },
        ],
      );
    },
    [loadDashboardData],
  );

  const handleExpenseOptions = useCallback(
    (item: Expense) => {
      Alert.alert('Opciones del gasto', `¿Qué quieres hacer con "${item.description}"?`, [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Editar',
          onPress: () => navigation.navigate('AddExpense', { expenseToEdit: item }),
        },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: () => confirmDeleteExpense(item),
        },
      ]);
    },
    [navigation, confirmDeleteExpense],
  );

  const handleSignOut = useCallback(() => {
    Alert.alert('Cerrar sesión', '¿Estás seguro de que deseas cerrar tu sesión?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Cerrar sesión',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch (error: unknown) {
            const message =
              error instanceof Error ? error.message : 'No se pudo cerrar la sesión.';
            Alert.alert('Error', message);
          }
        },
      },
    ]);
  }, []);

  const handleSelectTab = useCallback(
    (tab: AppTabKey) => {
      if (tab === 'Home') {
        return;
      }
      if (tab === 'Stats') {
        navigation.navigate('Stats', {
          month: selectedMonth,
          year: selectedYear,
        });
        return;
      }
      navigation.navigate(tab);
    },
    [navigation, selectedMonth, selectedYear],
  );

  const periodLabel = formatMonthYearLabel(selectedMonth, selectedYear);

  const renderItem = useCallback(
    ({ item, index }: { item: Expense; index: number }) => {
      const categoryName = item.categories?.name || 'Sin categoría';
      const paidBy = item.profiles?.full_name || 'Alguien';
      const formattedDate = formatShortDate(item.date);
      const formattedAmount = formatCurrency(item.amount);
      const badgeColor = resolveCategoryColor(
        item.categories?.color,
        item.categories?.id ?? index,
        categoryName,
      );
      const iconName = (item.categories?.icon ||
        'help-circle-outline') as keyof typeof Ionicons.glyphMap;
      const syncStatusText = item.isPendingSync ? ', en cola offline' : '';

      const dayKey = getDayGroupKey(item.date);
      const isFirstOfDay =
        dayGroupMeta.firstExpenseIdByDay.get(dayKey) === item.id;
      const daySubtotal = dayGroupMeta.totalsByDay.get(dayKey) || 0;
      const dayLabel = formatDayGroupLabel(item.date, now);

      const cardAccessibilityLabel = `${item.description}, categoría ${categoryName}, pagado por ${paidBy}, el ${formattedDate}, monto menos ${formattedAmount}${syncStatusText}`;

      const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
        if (event.nativeEvent.actionName === 'edit') {
          navigation.navigate('AddExpense', { expenseToEdit: item });
        } else if (event.nativeEvent.actionName === 'delete') {
          confirmDeleteExpense(item);
        }
      };

      return (
        <View>
          {isFirstOfDay ? (
            <View style={styles.dayGroupHeader}>
              <Text style={styles.dayGroupTitle}>{dayLabel}</Text>
              <Text style={styles.dayGroupSubtotal}>
                -{formatCurrency(daySubtotal)}
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            onPress={() => navigation.navigate('AddExpense', { expenseToEdit: item })}
            onLongPress={() => handleExpenseOptions(item)}
            activeOpacity={0.75}
            accessible
            accessibilityRole="button"
            accessibilityLabel={cardAccessibilityLabel}
            accessibilityHint="Toca para editar o mantén presionado para más opciones"
            accessibilityActions={[
              { name: 'edit', label: 'Editar gasto' },
              { name: 'delete', label: 'Eliminar gasto' },
            ]}
            onAccessibilityAction={handleAccessibilityAction}
          >
            <View style={styles.card}>
              <View
                style={[
                  styles.iconContainer,
                  { backgroundColor: `${badgeColor}18` },
                ]}
              >
                <Ionicons name={iconName} size={22} color={badgeColor} />
              </View>

              <View style={styles.infoContainer}>
                <View style={styles.titleRow}>
                  <Text style={styles.description} numberOfLines={1}>
                    {item.description}
                  </Text>
                  {item.split_ratio === '100_mine' ? (
                    <View style={styles.splitTagMine}>
                      <Text style={styles.splitTagText}>100% Mío</Text>
                    </View>
                  ) : item.split_ratio === '100_partner' ? (
                    <View style={styles.splitTagPartner}>
                      <Text style={styles.splitTagText}>100% Pareja</Text>
                    </View>
                  ) : null}
                  {item.isPendingSync ? (
                    <View style={styles.offlineBadge}>
                      <Ionicons
                        name="cloud-offline-outline"
                        size={11}
                        color="#B45309"
                      />
                      <Text style={styles.offlineBadgeText}>En cola offline</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.subtext} numberOfLines={1}>
                  {categoryName} • {paidBy}
                </Text>
              </View>

              <View style={styles.rightContainer}>
                <Text style={styles.amount}>-{formattedAmount}</Text>
                <TouchableOpacity
                  style={styles.moreButton}
                  onPress={() => handleExpenseOptions(item)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Más opciones para ${item.description}`}
                  accessibilityHint="Abre el menú para editar o eliminar este gasto"
                >
                  <Ionicons
                    name="ellipsis-horizontal"
                    size={20}
                    color="#64748B"
                  />
                </TouchableOpacity>
              </View>
            </View>
          </TouchableOpacity>
        </View>
      );
    },
    [
      navigation,
      handleExpenseOptions,
      confirmDeleteExpense,
      dayGroupMeta,
      now,
    ],
  );

  const listHeaderComponent = (
    <View style={styles.listHeaderWrapper}>
      <DynamicIslandBanner
        pendingCount={pendingOfflineCount}
        syncing={syncing}
        isOfflineError={isNetworkOffline}
        onPressSync={handleManualSync}
      />

      <ObsidianWalletPass
        periodLabel={periodLabel}
        totalSpent={totalMonth}
        burnRate={burnRate}
        onPrevMonth={() => handleStepMonth(-1)}
        onNextMonth={() => handleStepMonth(1)}
        onOpenStats={() =>
          navigation.navigate('Stats', {
            month: selectedMonth,
            year: selectedYear,
          })
        }
        onOpenBudgetModal={handleOpenBudgetModal}
        onOpenPasswordModal={() => {
          setNewPasswordDraft('');
          setPasswordModalVisible(true);
        }}
        onSignOut={handleSignOut}
      />

      <CoupleBalanceCard
        balance={coupleBalance}
        onSettleBalance={handleSettleMonthBalance}
        settling={settlingBalance}
      />

      {/* Active Loans Quick Callout Pill (if any active loans exist) */}
      {loansSummary.activeLoans.length > 0 ? (
        <TouchableOpacity
          style={styles.activeLoanQuickBanner}
          onPress={() => navigation.navigate('Loans')}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`Ver préstamos activos: ${loansSummary.netSummaryText}`}
        >
          <View style={styles.activeLoanQuickIcon}>
            <Ionicons name="swap-horizontal" size={16} color="#0A84FF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.activeLoanQuickTitle}>
              Préstamos activos ({loansSummary.activeLoans.length})
            </Text>
            <Text style={styles.activeLoanQuickSub} numberOfLines={1}>
              {loansSummary.netSummaryText}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color="#64748B" />
        </TouchableOpacity>
      ) : null}

      {/* Compact 1-Tap Recurring Fixed Bills Strip */}
      {recurringTemplates.length > 0 ? (
        <View style={styles.recurringStripContainer}>
          <View style={styles.recurringStripHeader}>
            <Text style={styles.recurringStripTitle}>
              Gastos fijos de {periodLabel} (1 toque)
            </Text>
            <TouchableOpacity
              onPress={() => navigation.navigate('Household')}
              accessibilityRole="button"
              accessibilityLabel="Editar gastos fijos en Hogar"
            >
              <Text style={styles.recurringStripAction}>Configurar</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.recurringChipsScroll}
          >
            {recurringTemplates.map((tpl) => {
              const isPaid = isRecurringPaidInPeriod(tpl, periodExpenses);
              return (
                <TouchableOpacity
                  key={tpl.id}
                  style={[
                    styles.recurringChip,
                    isPaid && styles.recurringChipPaid,
                  ]}
                  onPress={() => handleQuickPayRecurring(tpl)}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`${tpl.label} ${formatCurrency(tpl.defaultAmount)}, ${isPaid ? 'pagado este mes' : 'tocar para registrar'}`}
                >
                  <Ionicons
                    name={
                      isPaid
                        ? 'checkmark-circle'
                        : ((tpl.icon ||
                            'calendar-outline') as keyof typeof Ionicons.glyphMap)
                    }
                    size={15}
                    color={isPaid ? COLORS.emerald : COLORS.electricBlue}
                  />
                  <Text
                    style={[
                      styles.recurringChipLabel,
                      isPaid && styles.recurringChipLabelPaid,
                    ]}
                  >
                    {tpl.label}
                  </Text>
                  <Text
                    style={[
                      styles.recurringChipAmount,
                      isPaid && styles.recurringChipAmountPaid,
                    ]}
                  >
                    {formatCurrency(tpl.defaultAmount)}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Search & Member Filter Bar */}
      <View style={styles.controlsSection}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={18} color="#64748B" />
          <TextInput
            style={styles.searchInput}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Buscar gasto o categoría..."
            placeholderTextColor="#94A3B8"
            returnKeyType="search"
            accessibilityLabel="Buscar gastos"
            accessibilityHint="Filtra los gastos del mes por descripción, categoría o miembro"
          />
          {searchQuery.length > 0 ? (
            <TouchableOpacity
              style={styles.clearSearchButton}
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>

        {memberFilterOptions.length > 1 ? (
          <SegmentedControl
            options={memberFilterOptions}
            selected={selectedMember}
            onSelect={setSelectedMember}
          />
        ) : null}
      </View>

      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionTitle} accessibilityRole="header">
          Movimientos
        </Text>
        <Text style={styles.sectionCount}>
          {filteredExpenses.length}{' '}
          {filteredExpenses.length === 1 ? 'registro' : 'registros'}
        </Text>
      </View>

      {errorMessage ? (
        <View style={styles.errorBanner} accessibilityRole="alert">
          <View style={styles.errorTextContainer}>
            <Ionicons name="alert-circle-outline" size={20} color="#DC2626" />
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={loadDashboardData}
            accessibilityRole="button"
            accessibilityLabel="Reintentar carga de gastos"
          >
            <Text style={styles.retryButtonText}>Reintentar</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  );

  return (
    <View style={styles.container}>
      <FlatList
        data={filteredExpenses}
        keyExtractor={(item) => item.id.toString()}
        renderItem={renderItem}
        ListHeaderComponent={listHeaderComponent}
        contentContainerStyle={[
          styles.listContentContainer,
          {
            paddingTop: Math.max(insets.top + 8, 24),
            paddingBottom: Math.max(insets.bottom + 110, 125),
          },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={loadDashboardData}
            tintColor="#0A84FF"
          />
        }
        ListEmptyComponent={
          !loading ? (
            <View style={styles.emptyState}>
              <Ionicons name="wallet-outline" size={44} color="#94A3B8" />
              <Text style={styles.emptyTitle}>
                Sin movimientos en {periodLabel}
              </Text>
              <Text style={styles.emptyText}>
                Registra un gasto compartido para activar el termómetro de equidad 50/50.
              </Text>
              <TouchableOpacity
                style={styles.emptyActionButton}
                onPress={() => navigation.navigate('AddExpense')}
                accessibilityRole="button"
                accessibilityLabel="Registrar gasto en este mes"
              >
                <Text style={styles.emptyActionText}>Registrar gasto</Text>
              </TouchableOpacity>
            </View>
          ) : null
        }
      />

      {/* Monthly Budget Configuration Modal with Realistic Presets */}
      <Modal
        visible={budgetModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setBudgetModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle} accessibilityRole="header">
              Meta Mensual del Hogar
            </Text>
            <Text style={styles.modalSubtitle}>
              Elige un presupuesto mensual objetivo en 1 toque o ingresa el monto que prefieran.
            </Text>

            <View style={styles.presetChipsRow}>
              {BUDGET_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.presetChip,
                    budgetDraft === String(preset) && styles.presetChipActive,
                  ]}
                  onPress={() => setBudgetDraft(String(preset))}
                >
                  <Text
                    style={[
                      styles.presetChipText,
                      budgetDraft === String(preset) &&
                        styles.presetChipTextActive,
                    ]}
                  >
                    ${preset.toLocaleString('en-US')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.modalInputRow}>
              <Text style={styles.modalCurrency}>$</Text>
              <TextInput
                style={styles.modalInput}
                value={budgetDraft}
                onChangeText={setBudgetDraft}
                keyboardType="decimal-pad"
                placeholder="1500"
                placeholderTextColor="#94A3B8"
                autoFocus
                accessibilityLabel="Presupuesto mensual objetivo"
              />
            </View>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setBudgetModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancelar edición de meta mensual"
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSaveButton}
                onPress={handleSaveBudget}
                accessibilityRole="button"
                accessibilityLabel="Guardar meta mensual"
              >
                <Text style={styles.modalSaveText}>Guardar meta</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        visible={passwordModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPasswordModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle} accessibilityRole="header">
              Cambiar Contraseña
            </Text>
            <Text style={styles.modalSubtitle}>
              Ingresa tu nueva contraseña (mínimo 6 caracteres) para actualizar el acceso a tu cuenta.
            </Text>

            <View style={styles.modalInputRow}>
              <Ionicons
                name="key-outline"
                size={20}
                color={COLORS.electricBlue}
                style={{ marginRight: 8 }}
              />
              <TextInput
                style={[styles.modalInput, { fontSize: 18 }]}
                value={newPasswordDraft}
                onChangeText={setNewPasswordDraft}
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="Nueva contraseña (mín. 6 caracteres)"
                placeholderTextColor="#94A3B8"
                editable={!changingPassword}
                accessibilityLabel="Nueva contraseña"
              />
            </View>

            <View style={styles.modalActionsRow}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setPasswordModalVisible(false)}
                disabled={changingPassword}
                accessibilityRole="button"
                accessibilityLabel="Cancelar cambio de contraseña"
              >
                <Text style={styles.modalCancelText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.modalSaveButton}
                onPress={handleSaveNewPassword}
                disabled={changingPassword}
                accessibilityRole="button"
                accessibilityLabel="Guardar nueva contraseña"
              >
                {changingPassword ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSaveText}>Actualizar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <BottomTabBar
        activeTab="Home"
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
  listContentContainer: {
    paddingHorizontal: 18,
  },
  listHeaderWrapper: {
    marginBottom: 4,
  },
  activeLoanQuickBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 10,
  },
  activeLoanQuickIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeLoanQuickTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  activeLoanQuickSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  recurringStripContainer: {
    marginBottom: 14,
  },
  recurringStripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  recurringStripTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  recurringStripAction: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.electricBlue,
  },
  recurringChipsScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  recurringChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    gap: 6,
  },
  recurringChipPaid: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
  },
  recurringChipLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  recurringChipLabelPaid: {
    color: '#047857',
  },
  recurringChipAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.electricBlue,
    fontVariant: ['tabular-nums'],
  },
  recurringChipAmountPaid: {
    color: '#059669',
  },
  controlsSection: {
    marginTop: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    height: 46,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    marginBottom: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginLeft: 8,
    height: 44,
    paddingVertical: 0,
    textAlignVertical: 'center',
  },
  clearSearchButton: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 12,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: COLORS.textPrimary,
  },
  sectionCount: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  dayGroupHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    marginTop: 6,
  },
  dayGroupTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  dayGroupSubtotal: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: RADIUS.md,
    padding: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  errorTextContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  errorText: {
    color: '#991B1B',
    fontSize: 13,
    marginLeft: 8,
    flex: 1,
  },
  retryButton: {
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: 12,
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
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: 16,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  infoContainer: {
    flex: 1,
    marginRight: 8,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  description: {
    fontSize: 16,
    fontWeight: '600',
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADIUS.pill,
  },
  offlineBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
    marginLeft: 4,
  },
  subtext: {
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 3,
  },
  rightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  amount: {
    fontSize: 16,
    fontWeight: '700',
    color: '#EF4444',
    fontVariant: ['tabular-nums'],
    marginRight: 2,
  },
  moreButton: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 22,
  },
  emptyState: {
    alignItems: 'center',
    marginTop: 24,
    paddingHorizontal: 24,
    paddingVertical: 28,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  emptyText: {
    textAlign: 'center',
    color: COLORS.textMuted,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },
  emptyActionButton: {
    minHeight: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    backgroundColor: COLORS.obsidian,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyActionText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: 22,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textMuted,
    marginBottom: 14,
  },
  presetChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 14,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.pill,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  presetChipActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  presetChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  presetChipTextActive: {
    color: '#FFFFFF',
  },
  modalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: RADIUS.md,
    paddingHorizontal: 14,
    marginBottom: 20,
  },
  modalCurrency: {
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.textPrimary,
    marginRight: 6,
  },
  modalInput: {
    flex: 1,
    fontSize: 24,
    fontWeight: '800',
    color: COLORS.electricBlue,
    minHeight: 52,
    fontVariant: ['tabular-nums'],
  },
  modalActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  modalCancelButton: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
  },
  modalCancelText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  modalSaveButton: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: RADIUS.md,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.obsidian,
  },
  modalSaveText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  splitTagMine: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  splitTagPartner: {
    backgroundColor: '#FDF2F8',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
    borderWidth: 1,
    borderColor: '#FBCFE8',
  },
  splitTagText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E40AF',
  },
});
