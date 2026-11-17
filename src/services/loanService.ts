import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type {
  CoupleLoan,
  CoupleLoansSummary,
  LoanRecordMeta,
  Profile,
  RawLoanExpenseRow,
} from '../types';
import { getCurrentUser } from './authService';
import {
  aggregateCoupleLoans,
  encodeLoanRecordDescription,
  formatLocalIsoTimestamp,
  isLoanRecordDescription,
} from '../utils/formatters';

const LOANS_CACHE_KEY = '@mi_billetera/cached_loan_rows_v1';
const HOUSEHOLD_CACHE_KEY = '@mi_billetera/cached_household_profile';

let cachedLoanRows: RawLoanExpenseRow[] = [];
let cachedSummary: CoupleLoansSummary = aggregateCoupleLoans([]);
const loanListeners = new Set<(summary: CoupleLoansSummary) => void>();
let fallbackCategoryIdCache: number | null = null;

function notifyLoanListeners(rows: RawLoanExpenseRow[]): CoupleLoansSummary {
  cachedLoanRows = rows;
  cachedSummary = aggregateCoupleLoans(rows);
  loanListeners.forEach((listener) => {
    try {
      listener(cachedSummary);
    } catch {
      // Ignore listener errors
    }
  });
  return cachedSummary;
}

export function getCachedLoansSummary(): CoupleLoansSummary {
  return cachedSummary;
}

export function subscribeToLocalLoans(
  listener: (summary: CoupleLoansSummary) => void,
): () => void {
  loanListeners.add(listener);
  listener(cachedSummary);
  return () => {
    loanListeners.delete(listener);
  };
}

async function persistLoanRows(rows: RawLoanExpenseRow[]): Promise<void> {
  try {
    await AsyncStorage.setItem(LOANS_CACHE_KEY, JSON.stringify(rows));
  } catch {
    // Non-fatal
  }
}

async function readPersistedLoanRows(): Promise<RawLoanExpenseRow[]> {
  try {
    const raw = await AsyncStorage.getItem(LOANS_CACHE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RawLoanExpenseRow[]) : [];
  } catch {
    return [];
  }
}

export async function ingestRemoteLoanRows(
  remoteRows: RawLoanExpenseRow[],
): Promise<CoupleLoansSummary> {
  const persisted = await readPersistedLoanRows();
  // Keep any local unsynced rows (id < 0) whose loanId+type+amount aren't already in remoteRows
  const localPending = persisted.filter((localRow) => {
    if (localRow.id >= 0) {
      return false;
    }
    const matchedRemote = remoteRows.some(
      (rem) =>
        rem.description === localRow.description &&
        Number(rem.amount) === Number(localRow.amount),
    );
    return !matchedRemote;
  });

  const merged = [...localPending, ...remoteRows];
  await persistLoanRows(merged);
  return notifyLoanListeners(merged);
}

async function resolveFastUserGroupAndCategory(): Promise<{
  userId: string;
  groupId: string | null;
  categoryId: number | null;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const user = session?.user ?? (await getCurrentUser());

  let groupId: string | null = null;
  try {
    const cachedRaw = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as Partial<Profile>;
      if (parsed.id === user.id && parsed.group_id) {
        groupId = String(parsed.group_id);
      }
    }
  } catch {
    // Fallback to DB
  }

  if (!groupId) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('group_id')
      .eq('id', user.id)
      .maybeSingle();
    if (profile?.group_id) {
      groupId = String(profile.group_id);
    }
  }

  if (fallbackCategoryIdCache === null) {
    try {
      const { data: cat } = await supabase
        .from('categories')
        .select('id')
        .limit(1)
        .maybeSingle();
      if (cat?.id) {
        fallbackCategoryIdCache = Number(cat.id);
      }
    } catch {
      // Ignore
    }
  }

  return {
    userId: user.id,
    groupId,
    categoryId: fallbackCategoryIdCache,
  };
}

export async function fetchCoupleLoans(): Promise<CoupleLoansSummary> {
  const persisted = await readPersistedLoanRows();
  if (persisted.length > 0 && cachedLoanRows.length === 0) {
    notifyLoanListeners(persisted);
  }

  const { data, error } = await supabase
    .from('expenses')
    .select('id, amount, description, date, profile_id, group_id')
    .order('date', { ascending: false });

  if (error) {
    const fallback = cachedLoanRows.length > 0 ? cachedLoanRows : persisted;
    return notifyLoanListeners(fallback);
  }

  const loanRows: RawLoanExpenseRow[] = (data ?? [])
    .filter((row) => isLoanRecordDescription(String(row.description ?? '')))
    .map((row) => ({
      id: Number(row.id),
      amount: Number(row.amount),
      description: String(row.description ?? ''),
      date: String(row.date ?? ''),
      profile_id: row.profile_id ? String(row.profile_id) : null,
      group_id: row.group_id ? String(row.group_id) : null,
    }));

  return ingestRemoteLoanRows(loanRows);
}

export async function createCoupleLoan(params: {
  amount: number;
  note: string;
  lenderId: string;
  lenderName: string;
  borrowerId: string;
  borrowerName: string;
}): Promise<{ synced: boolean; summary: CoupleLoansSummary }> {
  const loanId = `loan_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = formatLocalIsoTimestamp(new Date());
  const meta: LoanRecordMeta = {
    loanId,
    type: 'loan',
    lenderId: params.lenderId,
    lenderName: params.lenderName.trim() || 'Yo',
    borrowerId: params.borrowerId,
    borrowerName: params.borrowerName.trim() || 'Tu pareja',
    note: params.note.trim() || 'Préstamo personal',
  };

  const encodedDescription = encodeLoanRecordDescription(meta);
  const tempId = -Date.now() - Math.floor(Math.random() * 1000);

  const optimisticRow: RawLoanExpenseRow = {
    id: tempId,
    amount: params.amount,
    description: encodedDescription,
    date: nowIso,
    profile_id: params.lenderId || null,
    group_id: null,
  };

  const optimisticRows = [optimisticRow, ...cachedLoanRows];
  notifyLoanListeners(optimisticRows);
  await persistLoanRows(optimisticRows);

  try {
    const { userId, groupId, categoryId } = await resolveFastUserGroupAndCategory();
    const insertBody: Record<string, unknown> = {
      amount: params.amount,
      description: encodedDescription,
      profile_id: params.lenderId || userId,
      group_id: groupId,
      date: nowIso,
    };
    if (categoryId !== null) {
      insertBody.category_id = categoryId;
    }

    const { data: inserted, error } = await supabase
      .from('expenses')
      .insert(insertBody)
      .select('id, amount, description, date, profile_id, group_id')
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    const confirmedRow: RawLoanExpenseRow = inserted
      ? {
          id: Number(inserted.id),
          amount: Number(inserted.amount),
          description: String(inserted.description ?? encodedDescription),
          date: String(inserted.date ?? nowIso),
          profile_id: inserted.profile_id ? String(inserted.profile_id) : userId,
          group_id: inserted.group_id ? String(inserted.group_id) : groupId,
        }
      : { ...optimisticRow, id: Math.abs(tempId), group_id: groupId };

    const updatedRows = [
      confirmedRow,
      ...cachedLoanRows.filter((r) => r.id !== tempId && r.id !== confirmedRow.id),
    ];
    await persistLoanRows(updatedRows);
    return { synced: true, summary: notifyLoanListeners(updatedRows) };
  } catch {
    return { synced: false, summary: cachedSummary };
  }
}

export async function registerLoanPayment(params: {
  loan: CoupleLoan;
  amount: number;
  note?: string;
}): Promise<{ synced: boolean; summary: CoupleLoansSummary }> {
  const safeAmount = Math.min(
    params.loan.remainingAmount,
    Math.round(params.amount * 100) / 100,
  );
  if (safeAmount <= 0) {
    throw new Error('El monto del abono debe ser mayor a $0.00.');
  }

  const nowIso = formatLocalIsoTimestamp(new Date());
  const meta: LoanRecordMeta = {
    loanId: params.loan.loanId,
    type: 'payment',
    lenderId: params.loan.lenderId,
    lenderName: params.loan.lenderName,
    borrowerId: params.loan.borrowerId,
    borrowerName: params.loan.borrowerName,
    note: (params.note || 'Abono a préstamo').trim(),
  };

  const encodedDescription = encodeLoanRecordDescription(meta);
  const tempId = -Date.now() - Math.floor(Math.random() * 1000);

  const optimisticRow: RawLoanExpenseRow = {
    id: tempId,
    amount: safeAmount,
    description: encodedDescription,
    date: nowIso,
    profile_id: params.loan.borrowerId || null,
    group_id: null,
  };

  const optimisticRows = [optimisticRow, ...cachedLoanRows];
  notifyLoanListeners(optimisticRows);
  await persistLoanRows(optimisticRows);

  try {
    const { userId, groupId, categoryId } = await resolveFastUserGroupAndCategory();
    const insertBody: Record<string, unknown> = {
      amount: safeAmount,
      description: encodedDescription,
      profile_id: userId,
      group_id: groupId,
      date: nowIso,
    };
    if (categoryId !== null) {
      insertBody.category_id = categoryId;
    }

    const { data: inserted, error } = await supabase
      .from('expenses')
      .insert(insertBody)
      .select('id, amount, description, date, profile_id, group_id')
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    const confirmedRow: RawLoanExpenseRow = inserted
      ? {
          id: Number(inserted.id),
          amount: Number(inserted.amount),
          description: String(inserted.description ?? encodedDescription),
          date: String(inserted.date ?? nowIso),
          profile_id: inserted.profile_id ? String(inserted.profile_id) : userId,
          group_id: inserted.group_id ? String(inserted.group_id) : groupId,
        }
      : { ...optimisticRow, id: Math.abs(tempId), group_id: groupId };

    const updatedRows = [
      confirmedRow,
      ...cachedLoanRows.filter((r) => r.id !== tempId && r.id !== confirmedRow.id),
    ];
    await persistLoanRows(updatedRows);
    return { synced: true, summary: notifyLoanListeners(updatedRows) };
  } catch {
    return { synced: false, summary: cachedSummary };
  }
}

export async function deleteCoupleLoan(loan: CoupleLoan): Promise<CoupleLoansSummary> {
  const rowIdsToDelete = new Set<number>([
    loan.rowId,
    ...loan.payments.map((p) => p.id),
  ]);

  const remainingRows = cachedLoanRows.filter((row) => !rowIdsToDelete.has(row.id));
  notifyLoanListeners(remainingRows);
  await persistLoanRows(remainingRows);

  const remoteIds = Array.from(rowIdsToDelete).filter((id) => id > 0);
  if (remoteIds.length > 0) {
    const { error } = await supabase.from('expenses').delete().in('id', remoteIds);
    if (error) {
      throw new Error(error.message || 'No se pudo eliminar el préstamo.');
    }
  }

  return cachedSummary;
}
