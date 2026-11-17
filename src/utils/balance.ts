import type {
  BudgetBurnRate,
  BurnRateLevel,
  CoupleBalanceSummary,
  Expense,
  MemberContribution,
} from '../types';
import { formatCurrency } from './formatters';

const MEMBER_COLORS = ['#0A84FF', '#10B981', '#F59E0B', '#AF52DE'];

/**
 * Steps a (month, year) pair backward (-1) or forward (+1) across year boundaries.
 */
export function stepMonthYear(
  month: number,
  year: number,
  delta: -1 | 1,
): { month: number; year: number } {
  const nextDate = new Date(year, month + delta, 1);
  return {
    month: nextDate.getMonth(),
    year: nextDate.getFullYear(),
  };
}

/**
 * Computes household/couple equity breakdown and 50/50 settlement recommendation
 * for a given list of expenses.
 */
export function calculateCoupleBalance(expenses: Expense[]): CoupleBalanceSummary {
  if (expenses.length === 0) {
    return {
      totalSpent: 0,
      members: [],
      isBalanced: true,
      settlementText: 'Sin gastos registrados en este período.',
      debtorName: null,
      creditorName: null,
      transferAmount: 0,
      explanationLines: ['No hay gastos registrados en este período.'],
    };
  }

  const map = new Map<
    string,
    {
      total: number;
      count: number;
      shared5050Total: number;
      paidForPartnerTotal: number;
      personalTotal: number;
    }
  >();
  let totalSpent = 0;

  for (const item of expenses) {
    const rawName = item.profiles?.full_name?.trim() || 'Miembro del hogar';
    const amount = Number(item.amount) || 0;
    const split = item.split_ratio || '50_50';
    let current = map.get(rawName);
    if (!current) {
      current = {
        total: 0,
        count: 0,
        shared5050Total: 0,
        paidForPartnerTotal: 0,
        personalTotal: 0,
      };
      map.set(rawName, current);
    }

    current.total += amount;
    current.count += 1;
    if (split === '50_50') {
      current.shared5050Total += amount;
    } else if (split === '100_partner') {
      current.paidForPartnerTotal += amount;
    } else if (split === '100_mine') {
      current.personalTotal += amount;
    }
    totalSpent += amount;
  }

  const members: MemberContribution[] = Array.from(map.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .map(([name, stats], index) => {
      const creditGenerated =
        Math.round((stats.shared5050Total / 2 + stats.paidForPartnerTotal) * 100) / 100;
      return {
        name,
        total: stats.total,
        count: stats.count,
        percentage: totalSpent > 0 ? (stats.total / totalSpent) * 100 : 0,
        color: MEMBER_COLORS[index % MEMBER_COLORS.length],
        shared5050Total: stats.shared5050Total,
        paidForPartnerTotal: stats.paidForPartnerTotal,
        personalTotal: stats.personalTotal,
        creditGenerated,
      };
    });

  if (members.length === 1) {
    const soleMember = members[0];
    const netDebtToSole = soleMember.creditGenerated;
    const explanationLines = [
      `• ${soleMember.name} pagó ${formatCurrency(soleMember.total)} en total: ${formatCurrency(soleMember.shared5050Total)} compartidos 50/50 (su pareja reconoce ${formatCurrency(soleMember.shared5050Total / 2)}), ${formatCurrency(soleMember.paidForPartnerTotal)} cubiertos 100% para su pareja y ${formatCurrency(soleMember.personalTotal)} personales (100% suyos, no generan deuda).`,
    ];

    if (netDebtToSole < 1) {
      explanationLines.push(
        '• Como todos los gastos relevantes fueron personales (100% Mío), no existe deuda pendiente para tu pareja.',
      );
      return {
        totalSpent,
        members,
        isBalanced: true,
        settlementText: `${soleMember.name} registró gastos 100% personales (${formatCurrency(totalSpent)}). No hay saldo pendiente para tu pareja.`,
        debtorName: null,
        creditorName: null,
        transferAmount: 0,
        explanationLines,
      };
    }

    explanationLines.push(
      `• Saldo neto a favor de ${soleMember.name}: ${formatCurrency(netDebtToSole)}.`,
    );

    return {
      totalSpent,
      members,
      isBalanced: false,
      settlementText: `${soleMember.name} cubrió ${formatCurrency(totalSpent)}. Para equilibrar, tu pareja debe transferir ${formatCurrency(netDebtToSole)} a ${soleMember.name}.`,
      debtorName: 'Tu pareja',
      creditorName: soleMember.name,
      transferAmount: netDebtToSole,
      explanationLines,
    };
  }

  const topPayer = members[0];
  const otherMember = members[1];
  const netOwedToTop =
    Math.round((topPayer.creditGenerated - otherMember.creditGenerated) * 100) / 100;

  const buildMemberLine = (m: MemberContribution, partnerName: string): string => {
    const parts: string[] = [];
    parts.push(
      `${formatCurrency(m.shared5050Total)} compartidos 50/50 (${partnerName} le reconoce ${formatCurrency(m.shared5050Total / 2)})`,
    );
    if (m.paidForPartnerTotal > 0) {
      parts.push(
        `${formatCurrency(m.paidForPartnerTotal)} cubiertos 100% para ${partnerName} (${partnerName} le reconoce ${formatCurrency(m.paidForPartnerTotal)})`,
      );
    }
    if (m.personalTotal > 0) {
      parts.push(
        `${formatCurrency(m.personalTotal)} personales (100% suyos, no generan deuda)`,
      );
    }
    return `• ${m.name} pagó ${formatCurrency(m.total)} en total: ${parts.join(', ')}.`;
  };

  const explanationLines: string[] = [
    buildMemberLine(topPayer, otherMember.name),
    buildMemberLine(otherMember, topPayer.name),
  ];

  if (Math.abs(netOwedToTop) < 1) {
    explanationLines.push(
      `• Diferencia neta: ${formatCurrency(topPayer.creditGenerated)} a favor de ${topPayer.name} vs ${formatCurrency(otherMember.creditGenerated)} a favor de ${otherMember.name} = ¡Están 100% equilibrados!`,
    );
    return {
      totalSpent,
      members,
      isBalanced: true,
      settlementText: '¡Están 100% equilibrados este mes!',
      debtorName: null,
      creditorName: null,
      transferAmount: 0,
      explanationLines,
    };
  }

  if (netOwedToTop > 0) {
    explanationLines.push(
      `• Diferencia neta: ${formatCurrency(topPayer.creditGenerated)} a favor de ${topPayer.name} menos ${formatCurrency(otherMember.creditGenerated)} a favor de ${otherMember.name} = ${otherMember.name} transfiere ${formatCurrency(netOwedToTop)} a ${topPayer.name}.`,
    );
    return {
      totalSpent,
      members,
      isBalanced: false,
      settlementText: `Para equilibrar, ${otherMember.name} debe cubrir o transferir ${formatCurrency(netOwedToTop)} a ${topPayer.name}.`,
      debtorName: otherMember.name,
      creditorName: topPayer.name,
      transferAmount: netOwedToTop,
      explanationLines,
    };
  }

  const amountOwed = Math.abs(netOwedToTop);
  explanationLines.push(
    `• Diferencia neta: ${formatCurrency(otherMember.creditGenerated)} a favor de ${otherMember.name} menos ${formatCurrency(topPayer.creditGenerated)} a favor de ${topPayer.name} = ${topPayer.name} transfiere ${formatCurrency(amountOwed)} a ${otherMember.name}.`,
  );

  return {
    totalSpent,
    members,
    isBalanced: false,
    settlementText: `Para equilibrar, ${topPayer.name} debe cubrir o transferir ${formatCurrency(amountOwed)} a ${otherMember.name}.`,
    debtorName: topPayer.name,
    creditorName: otherMember.name,
    transferAmount: amountOwed,
    explanationLines,
  };
}

/**
 * Calculates live monthly budget burn-rate comparing spent share against elapsed days in the month.
 */
export function calculateBudgetBurnRate(
  totalSpent: number,
  monthlyBudget: number,
  targetMonth: number,
  targetYear: number,
): BudgetBurnRate {
  const safeBudget = monthlyBudget > 0 ? monthlyBudget : 1500;
  const safeSpent = Math.max(0, totalSpent);
  const spentPercentage = (safeSpent / safeBudget) * 100;
  const remainingAmount = safeBudget - safeSpent;

  const now = new Date();
  const daysInMonth = new Date(targetYear, targetMonth + 1, 0).getDate();

  let elapsedDays = daysInMonth;
  if (now.getFullYear() === targetYear && now.getMonth() === targetMonth) {
    elapsedDays = Math.max(1, now.getDate());
  } else if (
    targetYear > now.getFullYear() ||
    (targetYear === now.getFullYear() && targetMonth > now.getMonth())
  ) {
    elapsedDays = 1;
  }

  const monthElapsedPercentage = Math.min(100, (elapsedDays / daysInMonth) * 100);

  let level: BurnRateLevel = 'healthy';
  let statusLabel = 'Ritmo saludable';
  let guidanceText = `Disponible ${formatCurrency(Math.max(0, remainingAmount))}`;

  if (safeSpent > safeBudget) {
    level = 'exceeded';
    statusLabel = 'Presupuesto superado';
    guidanceText = `Excedido por ${formatCurrency(Math.abs(remainingAmount))}`;
  } else if (spentPercentage > monthElapsedPercentage + 12 || spentPercentage >= 85) {
    level = 'warning';
    statusLabel = 'Ritmo acelerado';
    guidanceText = `Disponible ${formatCurrency(Math.max(0, remainingAmount))}`;
  }

  return {
    budget: safeBudget,
    spent: safeSpent,
    spentPercentage,
    monthElapsedPercentage,
    remainingAmount,
    level,
    statusLabel,
    guidanceText,
  };
}
