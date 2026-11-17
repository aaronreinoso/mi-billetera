export interface Category {
  id: number;
  name: string;
  icon: string;
  color?: string | null;
}

export interface Profile {
  id: string;
  full_name: string | null;
  group_id: string | null;
}

export type SplitRatio = '50_50' | '100_mine' | '100_partner';

export interface Expense {
  id: number;
  amount: number;
  description: string;
  date: string;
  category_id: number | null;
  profile_id: string | null;
  group_id: string | null;
  categories?: Category | null;
  profiles?: Pick<Profile, 'full_name'> | null;
  split_ratio?: SplitRatio;
  rawDescription?: string;
  isPendingSync?: boolean;
}

export interface CategoryStat {
  name: string;
  total: number;
  count: number;
  percentage: number;
  icon: string;
  color: string;
}

export interface ExpensePayload {
  amount: number;
  description: string;
  category_id: number;
  date?: string;
  split_ratio?: SplitRatio;
  paid_by_profile_id?: string;
}

export interface HouseholdGroupInfo {
  groupId: string;
  code: string;
  currentProfile: Profile | null;
  partnerProfile: Profile | null;
  isLinked: boolean;
}

export interface OfflineQueuedExpense {
  localId: number;
  payload: ExpensePayload;
  createdAt: string;
  categorySnapshot?: Category | null;
  profileNameSnapshot?: string | null;
}

export interface MemberContribution {
  name: string;
  total: number;
  count: number;
  percentage: number;
  color: string;
  shared5050Total: number;
  paidForPartnerTotal: number;
  personalTotal: number;
  creditGenerated: number;
}

export interface CoupleBalanceSummary {
  totalSpent: number;
  members: MemberContribution[];
  isBalanced: boolean;
  settlementText: string;
  debtorName: string | null;
  creditorName: string | null;
  transferAmount: number;
  explanationLines: string[];
}

export type BurnRateLevel = 'healthy' | 'warning' | 'exceeded';

export interface BudgetBurnRate {
  budget: number;
  spent: number;
  spentPercentage: number;
  monthElapsedPercentage: number;
  remainingAmount: number;
  level: BurnRateLevel;
  statusLabel: string;
  guidanceText: string;
}

export interface LoanRecordMeta {
  loanId: string;
  type: 'loan' | 'payment';
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
  note: string;
}

export interface RawLoanExpenseRow {
  id: number;
  amount: number;
  description: string;
  date: string;
  profile_id: string | null;
  group_id: string | null;
}

export interface LoanPaymentItem {
  id: number;
  loanId: string;
  amount: number;
  date: string;
  note: string;
}

export interface CoupleLoan {
  loanId: string;
  rowId: number;
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
  note: string;
  principalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  progressPercentage: number;
  isSettled: boolean;
  date: string;
  payments: LoanPaymentItem[];
}

export interface CoupleLoansSummary {
  loans: CoupleLoan[];
  activeLoans: CoupleLoan[];
  settledLoans: CoupleLoan[];
  totalActiveDebt: number;
  netDebtorName: string | null;
  netCreditorName: string | null;
  netAmount: number;
  netSummaryText: string;
}

export interface RecurringExpenseTemplate {
  id: string;
  label: string;
  icon: string;
  defaultAmount: number;
  categoryNameHint: string;
  splitRatio: SplitRatio;
}

export type CategoryBudgetMap = Record<string, number>;
