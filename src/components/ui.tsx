import React, { useState } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BudgetBurnRate, CoupleBalanceSummary } from '../types';
import { formatCurrency } from '../utils/formatters';

export const COLORS = {
  canvas: '#F2F2F7',
  surface: '#FFFFFF',
  obsidian: '#0A0E17',
  obsidianElevated: '#111827',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  electricBlue: '#0A84FF',
  emerald: '#10B981',
  amber: '#F59E0B',
  crimson: '#EF4444',
  borderLight: 'rgba(15, 23, 42, 0.06)',
  borderDark: 'rgba(255, 255, 255, 0.12)',
} as const;

export const RADIUS = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const TYPOGRAPHY = {
  largeTitle: {
    fontSize: 34,
    fontWeight: '800' as const,
    letterSpacing: -0.8,
  },
  title2: {
    fontSize: 20,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
  },
  body: {
    fontSize: 15,
    fontWeight: '500' as const,
    lineHeight: 22,
  },
  caption: {
    fontSize: 12,
    fontWeight: '600' as const,
    color: COLORS.textMuted,
  },
} as const;

interface DynamicIslandBannerProps {
  pendingCount: number;
  syncing: boolean;
  isOfflineError: boolean;
  onPressSync: () => void;
}

export function DynamicIslandBanner({
  pendingCount,
  syncing,
  isOfflineError,
  onPressSync,
}: DynamicIslandBannerProps) {
  const hasQueue = pendingCount > 0;
  if (!hasQueue && !syncing && !isOfflineError) {
    return null;
  }

  const dotColor = syncing
    ? COLORS.amber
    : hasQueue || isOfflineError
      ? COLORS.amber
      : COLORS.emerald;

  const statusText = syncing
    ? 'Sincronizando cola offline…'
    : hasQueue
      ? `Modo Offline · ${pendingCount} ${pendingCount === 1 ? 'gasto en cola' : 'gastos en cola'} (tocar para sincronizar)`
      : 'Sin conexión · Guardando en dispositivo';

  return (
    <TouchableOpacity
      style={styles.islandCapsule}
      onPress={onPressSync}
      disabled={syncing}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={statusText}
      accessibilityHint="Toca para verificar la conexión y sincronizar los gastos pendientes"
      accessibilityState={{ busy: syncing }}
    >
      <View style={[styles.islandDot, { backgroundColor: dotColor }]} />
      <Text style={styles.islandText} numberOfLines={1}>
        {statusText}
      </Text>
      {syncing ? (
        <ActivityIndicator size="small" color="#FFFFFF" style={styles.islandSpinner} />
      ) : (
        <Ionicons name="cloud-upload-outline" size={16} color={COLORS.amber} />
      )}
    </TouchableOpacity>
  );
}

interface ObsidianWalletPassProps {
  periodLabel: string;
  totalSpent: number;
  burnRate: BudgetBurnRate;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onOpenStats: () => void;
  onOpenBudgetModal: () => void;
  isCurrentMonth?: boolean;
  onResetToToday?: () => void;
}

export function ObsidianWalletPass({
  periodLabel,
  totalSpent,
  burnRate,
  onPrevMonth,
  onNextMonth,
  onOpenStats,
  onOpenBudgetModal,
  isCurrentMonth = true,
  onResetToToday,
}: ObsidianWalletPassProps) {
  const burnColor =
    burnRate.level === 'exceeded'
      ? COLORS.crimson
      : burnRate.level === 'warning'
        ? COLORS.amber
        : COLORS.emerald;

  const clampedBarWidth = Math.min(Math.max(burnRate.spentPercentage, 0), 100);
  const clampedElapsedMarker = Math.min(Math.max(burnRate.monthElapsedPercentage, 0), 100);

  return (
    <View style={styles.walletCard}>
      {/* Top Action Bar */}
      <View style={styles.walletTopBar}>
        {!isCurrentMonth && onResetToToday ? (
          <TouchableOpacity
            style={styles.walletTodayPill}
            onPress={onResetToToday}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Volver al mes actual"
            accessibilityHint="Regresa al mes y año en curso"
          >
            <Text style={styles.walletTodayPillText}>Hoy</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.walletTopSpacer} accessible={false} />
        )}

        {/* Interactive Month/Year Switcher */}
        <View style={styles.monthSelector}>
          <TouchableOpacity
            style={styles.monthChevronButton}
            onPress={onPrevMonth}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Mes anterior"
            accessibilityHint="Muestra los gastos del mes anterior"
          >
            <Ionicons name="chevron-back" size={17} color="#FFFFFF" />
          </TouchableOpacity>

          <Text
            style={styles.monthLabel}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.8}
            accessibilityRole="header"
          >
            {periodLabel}
          </Text>

          <TouchableOpacity
            style={styles.monthChevronButton}
            onPress={onNextMonth}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Mes siguiente"
            accessibilityHint="Muestra los gastos del mes siguiente"
          >
            <Ionicons name="chevron-forward" size={17} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={styles.walletIconButton}
          onPress={onOpenStats}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Ver estadísticas del período"
          accessibilityHint="Abre el desglose detallado por categoría y pareja"
        >
          <Ionicons name="pie-chart-outline" size={19} color="#E2E8F0" />
        </TouchableOpacity>
      </View>

      {/* Hero Total Display */}
      <View style={styles.walletHeroSection}>
        <Text style={styles.walletEyebrow}>BILLETERA COMPARTIDA</Text>
        <Text
          style={styles.walletAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={`Gasto total en ${periodLabel}: ${formatCurrency(totalSpent)}`}
        >
          {formatCurrency(totalSpent)}
        </Text>
      </View>

      {/* Sleek Subtle Hairline Divider */}
      <View style={styles.hairlineDivider} accessible={false} />

      {/* Live Budget Burn-Rate Footer */}
      <View style={styles.burnRateSection}>
        <View style={styles.burnRateHeaderRow}>
          <View style={[styles.burnStatusPill, { backgroundColor: `${burnColor}22` }]}>
            <View style={[styles.burnStatusDot, { backgroundColor: burnColor }]} />
            <Text style={[styles.burnStatusText, { color: burnColor }]} numberOfLines={1}>
              {burnRate.statusLabel}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.budgetGoalButton}
            onPress={onOpenBudgetModal}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={`Configurar meta mensual, actual ${formatCurrency(burnRate.budget)}`}
            accessibilityHint="Abre el diálogo para ajustar el presupuesto mensual del hogar"
          >
            <Ionicons name="options-outline" size={15} color="#94A3B8" />
            <Text style={styles.budgetGoalButtonText} numberOfLines={1}>
              Meta: {formatCurrency(burnRate.budget)}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.burnBarTrack}>
          <View
            style={[
              styles.burnBarFill,
              { width: `${clampedBarWidth}%`, backgroundColor: burnColor },
            ]}
          />
          <View
            style={[
              styles.elapsedMarker,
              { left: `${clampedElapsedMarker}%` },
            ]}
          />
        </View>

        <View style={styles.burnMetricsRow}>
          <Text style={styles.burnGuidanceText} numberOfLines={1}>
            {burnRate.guidanceText}
          </Text>
          <Text style={styles.burnPercentText} numberOfLines={1}>
            {burnRate.spentPercentage.toFixed(0)}% usado · {burnRate.monthElapsedPercentage.toFixed(0)}% del mes
          </Text>
        </View>
      </View>
    </View>
  );
}

interface CoupleBalanceCardProps {
  balance: CoupleBalanceSummary;
  onSettleBalance?: () => void;
  settling?: boolean;
}

export function CoupleBalanceCard({
  balance,
  onSettleBalance,
  settling = false,
}: CoupleBalanceCardProps) {
  const [showBreakdown, setShowBreakdown] = useState(false);

  if (balance.members.length === 0) {
    return null;
  }

  return (
    <View
      style={styles.balanceCard}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`Termómetro de equidad: ${balance.settlementText}`}
    >
      <View style={styles.balanceHeaderRow}>
        <View style={styles.balanceTitleGroup}>
          <Ionicons name="people-outline" size={18} color={COLORS.electricBlue} />
          <Text style={styles.balanceTitle} numberOfLines={1} ellipsizeMode="tail">
            Termómetro de Equidad (50/50)
          </Text>
        </View>
        <View
          style={[
            styles.equityBadge,
            balance.isBalanced ? styles.equityBadgeBalanced : styles.equityBadgePending,
          ]}
        >
          <Text
            style={[
              styles.equityBadgeText,
              balance.isBalanced
                ? styles.equityBadgeTextBalanced
                : styles.equityBadgeTextPending,
            ]}
          >
            {balance.isBalanced ? 'Al día' : 'Por saldar'}
          </Text>
        </View>
      </View>

      {/* Proportional Member Bar */}
      <View style={styles.dualProgressTrack}>
        {balance.members.map((member) => (
          <View
            key={member.name}
            style={[
              styles.dualProgressSegment,
              {
                flex: Math.max(member.percentage, 4),
                backgroundColor: member.color,
              },
            ]}
          />
        ))}
      </View>

      {/* Member Legend & Amounts */}
      <View style={styles.membersGrid}>
        {balance.members.map((member) => (
          <View key={member.name} style={styles.memberColumn}>
            <View style={styles.memberNameRow}>
              <View style={[styles.memberDot, { backgroundColor: member.color }]} />
              <Text style={styles.memberName} numberOfLines={1}>
                {member.name}
              </Text>
            </View>
            <Text style={styles.memberAmount}>{formatCurrency(member.total)}</Text>
            <Text style={styles.memberShare}>
              {member.percentage.toFixed(0)}% · {member.count}{' '}
              {member.count === 1 ? 'pago' : 'pagos'}
            </Text>
            <View style={styles.memberSubBreakdownBox}>
              <Text style={styles.memberSubBreakdownText}>
                50/50: {formatCurrency(member.shared5050Total)}
              </Text>
              {member.paidForPartnerTotal > 0 ? (
                <Text style={styles.memberSubBreakdownHighlight}>
                  100% Pareja: {formatCurrency(member.paidForPartnerTotal)}
                </Text>
              ) : null}
              {member.personalTotal > 0 ? (
                <Text style={styles.memberSubBreakdownMuted}>
                  Personal: {formatCurrency(member.personalTotal)} (no suma deuda)
                </Text>
              ) : null}
              <Text style={styles.memberCreditText}>
                A favor: {formatCurrency(member.creditGenerated)}
              </Text>
            </View>
          </View>
        ))}
      </View>

      {/* Settlement Callout */}
      <View style={styles.settlementBanner}>
        <Ionicons
          name={balance.isBalanced ? 'checkmark-done-circle' : 'swap-horizontal'}
          size={18}
          color={balance.isBalanced ? COLORS.emerald : COLORS.electricBlue}
        />
        <Text style={styles.settlementText}>{balance.settlementText}</Text>
      </View>

      {/* Action Buttons: ¿Por qué? & Saldar */}
      <View style={styles.balanceActionsRow}>
        <TouchableOpacity
          style={styles.whyButton}
          onPress={() => setShowBreakdown((prev) => !prev)}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={
            showBreakdown
              ? 'Ocultar explicación del cálculo 50/50'
              : 'Ver por qué se debe este monto en el cálculo 50/50'
          }
        >
          <Ionicons
            name={showBreakdown ? 'chevron-up-circle-outline' : 'help-circle-outline'}
            size={16}
            color={COLORS.electricBlue}
          />
          <Text style={styles.whyButtonText}>
            {showBreakdown ? 'Ocultar cálculo' : '¿Por qué este saldo?'}
          </Text>
        </TouchableOpacity>

        {!balance.isBalanced && onSettleBalance ? (
          <TouchableOpacity
            style={styles.settleActionBtn}
            onPress={onSettleBalance}
            disabled={settling}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Saldar ${formatCurrency(balance.transferAmount)} ahora`}
          >
            {settling ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="checkmark-circle" size={16} color="#FFFFFF" />
                <Text style={styles.settleActionBtnText}>
                  Saldar {formatCurrency(balance.transferAmount)}
                </Text>
              </>
            )}
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Expandable Step-by-Step Math Explanation */}
      {showBreakdown ? (
        <View style={styles.breakdownPanel}>
          <Text style={styles.breakdownHeading}>
            Desglose matemático del mes
          </Text>
          {balance.explanationLines.map((line, idx) => (
            <Text key={idx} style={styles.breakdownLine}>
              {line}
            </Text>
          ))}
          <View style={styles.breakdownFormulaNote}>
            <Ionicons name="information-circle-outline" size={15} color="#475569" />
            <Text style={styles.breakdownFormulaText}>
              Regla: cada gasto &quot;50/50&quot; genera 50% de saldo a favor de quien pagó; cada gasto &quot;100% Pareja&quot; genera 100% a favor; y los gastos &quot;100% Mío&quot; son personales ($0 de deuda para la pareja).
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export type AppTabKey = 'Home' | 'Loans' | 'Stats' | 'Household';

interface BottomTabBarProps {
  activeTab: AppTabKey;
  onSelectTab: (tab: AppTabKey) => void;
  onPressAddExpense: () => void;
  activeLoansCount?: number;
  bottomInset?: number;
}

export function BottomTabBar({
  activeTab,
  onSelectTab,
  onPressAddExpense,
  activeLoansCount = 0,
  bottomInset = 0,
}: BottomTabBarProps) {
  const tabs: {
    key: AppTabKey;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    activeIcon: keyof typeof Ionicons.glyphMap;
    badge?: number;
  }[] = [
    {
      key: 'Home',
      label: 'Inicio',
      icon: 'wallet-outline',
      activeIcon: 'wallet',
    },
    {
      key: 'Loans',
      label: 'Préstamos',
      icon: 'swap-horizontal-outline',
      activeIcon: 'swap-horizontal',
      badge: activeLoansCount,
    },
    {
      key: 'Stats',
      label: 'Análisis',
      icon: 'pie-chart-outline',
      activeIcon: 'pie-chart',
    },
    {
      key: 'Household',
      label: 'Hogar',
      icon: 'home-outline',
      activeIcon: 'home',
    },
  ];

  return (
    <View
      style={[
        styles.bottomBarContainer,
        { paddingBottom: Math.max(bottomInset, 10) },
      ]}
    >
      <View style={styles.bottomBarInner}>
        {tabs.slice(0, 2).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              onPress={() => onSelectTab(tab.key)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isActive }}
            >
              <View style={styles.tabIconWrapper}>
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={21}
                  color={isActive ? COLORS.electricBlue : COLORS.textMuted}
                />
                {tab.badge && tab.badge > 0 ? (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>{tab.badge}</Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  isActive && styles.tabLabelActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* Center Primary + Expense Action */}
        <TouchableOpacity
          style={styles.centerAddButton}
          onPress={onPressAddExpense}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Nuevo gasto"
          accessibilityHint="Abre el formulario para registrar un nuevo gasto"
        >
          <Ionicons name="add" size={28} color="#FFFFFF" />
        </TouchableOpacity>

        {tabs.slice(2).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={styles.tabItem}
              onPress={() => onSelectTab(tab.key)}
              activeOpacity={0.75}
              accessibilityRole="tab"
              accessibilityLabel={tab.label}
              accessibilityState={{ selected: isActive }}
            >
              <View style={styles.tabIconWrapper}>
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={21}
                  color={isActive ? COLORS.electricBlue : COLORS.textMuted}
                />
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  isActive && styles.tabLabelActive,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

interface SegmentedControlProps {
  options: string[];
  selected: string;
  onSelect: (option: string) => void;
}

export function SegmentedControl({
  options,
  selected,
  onSelect,
}: SegmentedControlProps) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.segmentedContainer}
      accessibilityRole="tablist"
    >
      {options.map((option) => {
        const isSelected = option === selected;
        return (
          <TouchableOpacity
            key={option}
            style={[
              styles.segmentPill,
              isSelected && styles.segmentPillSelected,
            ]}
            onPress={() => onSelect(option)}
            activeOpacity={0.8}
            accessibilityRole="tab"
            accessibilityLabel={`Filtrar por ${option}`}
            accessibilityState={{ selected: isSelected }}
          >
            <Text
              style={[
                styles.segmentText,
                isSelected && styles.segmentTextSelected,
              ]}
            >
              {option}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  islandCapsule: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.obsidian,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    borderRadius: RADIUS.pill,
    paddingHorizontal: 14,
    minHeight: 44,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  islandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  islandText: {
    color: '#F8FAFC',
    fontSize: 12,
    fontWeight: '600',
    marginRight: 8,
    maxWidth: 260,
  },
  islandSpinner: {
    marginLeft: 2,
  },
  walletCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: COLORS.borderDark,
    padding: 18,
    marginBottom: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.24,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  walletTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  walletTopSpacer: {
    width: 40,
    height: 40,
    flexShrink: 0,
  },
  walletTodayPill: {
    minWidth: 44,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(16, 185, 129, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(52, 211, 153, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  walletTodayPillText: {
    color: '#6EE7B7',
    fontSize: 12,
    fontWeight: '700',
  },
  walletIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexShrink: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  monthSelector: {
    flex: 1,
    maxWidth: 220,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: RADIUS.pill,
    paddingHorizontal: 4,
  },
  monthChevronButton: {
    width: 34,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  monthLabel: {
    flex: 1,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    paddingHorizontal: 4,
  },
  walletHeroSection: {
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 2,
    paddingHorizontal: 8,
  },
  walletEyebrow: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  walletAmount: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  hairlineDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    marginVertical: 14,
  },
  burnRateSection: {
    paddingTop: 0,
  },
  burnRateHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  burnStatusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
  },
  burnStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
    flexShrink: 0,
  },
  burnStatusText: {
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 1,
  },
  budgetGoalButton: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    paddingHorizontal: 8,
  },
  budgetGoalButtonText: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 5,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  burnBarTrack: {
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 4,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 8,
  },
  burnBarFill: {
    height: '100%',
    borderRadius: 4,
  },
  elapsedMarker: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: '#FFFFFF',
  },
  burnMetricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  burnGuidanceText: {
    color: '#94A3B8',
    fontSize: 11,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  burnPercentText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
    flexShrink: 0,
    fontVariant: ['tabular-nums'],
  },
  balanceCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.borderLight,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  balanceHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  balanceTitleGroup: {
    flex: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  balanceTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
    marginLeft: 6,
    flexShrink: 1,
  },
  equityBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADIUS.pill,
    flexShrink: 0,
  },
  equityBadgeBalanced: {
    backgroundColor: '#ECFDF5',
  },
  equityBadgePending: {
    backgroundColor: '#EFF6FF',
  },
  equityBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  equityBadgeTextBalanced: {
    color: '#047857',
  },
  equityBadgeTextPending: {
    color: '#1D4ED8',
  },
  dualProgressTrack: {
    height: 10,
    borderRadius: 5,
    flexDirection: 'row',
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    marginBottom: 12,
    gap: 2,
  },
  dualProgressSegment: {
    height: '100%',
  },
  membersGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  memberColumn: {
    flex: 1,
    paddingRight: 8,
  },
  memberNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  memberDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  memberName: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    flexShrink: 1,
  },
  memberAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  memberShare: {
    fontSize: 12,
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  settlementBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  settlementText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
    marginLeft: 8,
    flex: 1,
    lineHeight: 18,
  },
  segmentedContainer: {
    paddingVertical: 6,
    gap: 8,
  },
  segmentPill: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: RADIUS.pill,
    backgroundColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  segmentPillSelected: {
    backgroundColor: COLORS.obsidian,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  segmentTextSelected: {
    color: '#FFFFFF',
  },
  memberSubBreakdownBox: {
    marginTop: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 2,
  },
  memberSubBreakdownText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  memberSubBreakdownHighlight: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DB2777',
    fontVariant: ['tabular-nums'],
  },
  memberSubBreakdownMuted: {
    fontSize: 10,
    fontWeight: '500',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  memberCreditText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.electricBlue,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  balanceActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  whyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    gap: 5,
  },
  whyButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.electricBlue,
  },
  settleActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.emerald,
    gap: 5,
  },
  settleActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  breakdownPanel: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderRadius: RADIUS.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    gap: 6,
  },
  breakdownHeading: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.textPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  breakdownLine: {
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
    fontWeight: '500',
  },
  breakdownFormulaNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    padding: 8,
    marginTop: 4,
    gap: 6,
  },
  breakdownFormulaText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: '#334155',
    fontWeight: '500',
  },
  bottomBarContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(15, 23, 42, 0.08)',
    paddingTop: 8,
    paddingHorizontal: 12,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: -3 },
    elevation: 12,
  },
  bottomBarInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  tabItem: {
    flex: 1,
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadge: {
    position: 'absolute',
    top: -5,
    right: -10,
    backgroundColor: COLORS.crimson,
    borderRadius: 9,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textMuted,
    marginTop: 2,
  },
  tabLabelActive: {
    color: COLORS.electricBlue,
    fontWeight: '700',
  },
  centerAddButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.electricBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 6,
    shadowColor: COLORS.electricBlue,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
});
