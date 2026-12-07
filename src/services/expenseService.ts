import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type {
  Category,
  Expense,
  ExpensePayload,
  Profile,
  RawLoanExpenseRow,
  SplitRatio,
} from '../types';
import { getCurrentUser } from './authService';
import {
  decodeExpenseDescription,
  encodeExpenseDescription,
  formatLocalIsoTimestamp,
  isLoanRecordDescription,
} from '../utils/formatters';
import { ingestRemoteLoanRows } from './loanService';
import {
  enqueueOfflineDelete,
  enqueueOfflineExpense,
  enqueueOfflineUpdate,
  getOfflineExpenses,
  removeOfflineExpense,
  syncOfflineQueue,
} from './offlineQueueService';
import { isNetworkError, reportNetworkStatus } from './networkService';

const HOUSEHOLD_CACHE_KEY = '@mi_billetera/cached_household_profile';
const EXPENSES_CACHE_KEY = '@mi_billetera/cached_expenses_v1';
const CATEGORIES_CACHE_KEY = '@mi_billetera/cached_categories_v1';

let cachedExpenses: Expense[] = [];
const inFlightOptimisticExpenses = new Map<number, Expense>();
const localListeners = new Set<(expenses: Expense[]) => void>();

async function persistExpensesCache(items: Expense[]): Promise<void> {
  try {
    await AsyncStorage.setItem(EXPENSES_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Non-fatal cache write error
  }
}

async function readPersistedExpensesCache(): Promise<Expense[]> {
  try {
    const raw = await AsyncStorage.getItem(EXPENSES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Expense[]) : [];
  } catch {
    return [];
  }
}

function notifyLocalListeners(nextExpenses: Expense[]): void {
  cachedExpenses = nextExpenses;
  persistExpensesCache(nextExpenses).catch(() => {});
  localListeners.forEach((listener) => {
    try {
      listener(cachedExpenses);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getCachedExpenses(): Expense[] {
  return cachedExpenses;
}

export function subscribeToLocalExpenses(
  listener: (expenses: Expense[]) => void,
): () => void {
  localListeners.add(listener);
  if (cachedExpenses.length > 0) {
    listener(cachedExpenses);
  }
  return () => {
    localListeners.delete(listener);
  };
}

function normalizeRelation<T>(relation: T | T[] | null | undefined): T | null {
  if (!relation) {
    return null;
  }
  return Array.isArray(relation) ? relation[0] ?? null : relation;
}

function mapRowToExpense(
  row: Record<string, unknown>,
  fallbackSnapshots?: { category?: Category | null; profileName?: string | null },
): Expense {
  const rawDesc = String(row.description ?? '');
  const decoded = decodeExpenseDescription(rawDesc);
  const splitRatio = row.split_ratio
    ? (String(row.split_ratio) as SplitRatio)
    : decoded.splitRatio;

  const rawCat = normalizeRelation(
    row.categories as
      | { id: number; name: string; icon: string }
      | { id: number; name: string; icon: string }[]
      | null,
  );

  const normalizedProfile = normalizeRelation(
    row.profiles as { full_name: string | null } | { full_name: string | null }[] | null,
  );

  return {
    id: Number(row.id),
    amount: Number(row.amount),
    description: decoded.description,
    rawDescription: rawDesc,
    split_ratio: splitRatio,
    date: String(row.date ?? ''),
    category_id:
      row.category_id !== null && row.category_id !== undefined
        ? Number(row.category_id)
        : null,
    profile_id: row.profile_id ? String(row.profile_id) : null,
    group_id: row.group_id ? String(row.group_id) : null,
    categories: rawCat
      ? {
          id: Number(rawCat.id),
          name: String(rawCat.name),
          icon: String(rawCat.icon || 'pricetag-outline'),
          color: null,
        }
      : fallbackSnapshots?.category ?? null,
    profiles:
      normalizedProfile ??
      (fallbackSnapshots?.profileName
        ? { full_name: fallbackSnapshots.profileName }
        : null),
    isPendingSync: false,
  };
}

/**
 * Subscribes to realtime Postgres changes on the 'expenses' table.
 * Returns an unsubscription callback to clean up the Supabase channel on unmount.
 */
export function subscribeToExpenses(onChange: () => void): () => void {
  const channel = supabase
    .channel('expenses_realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'expenses' },
      () => {
        onChange();
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export async function fetchExpenses(): Promise<Expense[]> {
  // Attempt to flush any queued offline expenses before loading the feed
  try {
    await syncOfflineQueue();
  } catch {
    // Keep queued items intact if offline
  }

  const pendingOffline = await getOfflineExpenses();

  const { data, error } = await supabase
    .from('expenses')
    .select(
      `
        id,
        amount,
        description,
        date,
        category_id,
        profile_id,
        group_id,
        categories (id, name, icon),
        profiles (full_name)
      `,
    )
    .order('date', { ascending: false });

  if (error) {
    if (isNetworkError(error)) {
      reportNetworkStatus(false);
    }
    const persisted =
      cachedExpenses.length > 0 ? cachedExpenses : await readPersistedExpensesCache();
    if (pendingOffline.length > 0 || persisted.length > 0) {
      const mergedFallback =
        persisted.length > 0
          ? [
              ...pendingOffline,
              ...persisted.filter(
                (p) => !pendingOffline.some((o) => o.id === p.id),
              ),
            ]
          : pendingOffline;
      notifyLocalListeners(mergedFallback);
      return mergedFallback;
    }
    throw new Error('No se pudieron cargar los gastos. Verifica tu conexión.');
  }

  reportNetworkStatus(true);

  const normalRows: Record<string, unknown>[] = [];
  const loanRows: RawLoanExpenseRow[] = [];

  for (const rawRow of data ?? []) {
    const row = rawRow as Record<string, unknown>;
    const rawDesc = String(row.description ?? '');
    if (isLoanRecordDescription(rawDesc)) {
      loanRows.push({
        id: Number(row.id),
        amount: Number(row.amount),
        description: rawDesc,
        date: String(row.date ?? ''),
        profile_id: row.profile_id ? String(row.profile_id) : null,
        group_id: row.group_id ? String(row.group_id) : null,
      });
    } else {
      normalRows.push(row);
    }
  }

  ingestRemoteLoanRows(loanRows).catch(() => {});

  const remoteExpenses: Expense[] = normalRows.map((row) => mapRowToExpense(row));

  const inFlight = Array.from(inFlightOptimisticExpenses.values());
  const merged = [...inFlight, ...pendingOffline, ...remoteExpenses];
  notifyLocalListeners(merged);
  return merged;
}

export async function fetchCategories(): Promise<Category[]> {
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, icon')
    .order('name', { ascending: true });

  if (error) {
    try {
      const raw = await AsyncStorage.getItem(CATEGORIES_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached) && cached.length > 0) {
          return cached as Category[];
        }
      }
    } catch {
      // Fall through
    }
    throw new Error('No se pudieron cargar las categorías. Verifica tu conexión.');
  }

  const mapped = (data ?? []).map((cat) => ({
    id: Number(cat.id),
    name: String(cat.name),
    icon: String(cat.icon || 'pricetag-outline'),
    color: null,
  }));

  AsyncStorage.setItem(CATEGORIES_CACHE_KEY, JSON.stringify(mapped)).catch(() => {});
  return mapped;
}

async function resolveFastUserAndGroup(): Promise<{
  userId: string;
  groupId: string | null;
  fullName: string | null;
}> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  const user = session?.user ?? (await getCurrentUser());

  try {
    const cachedRaw = await AsyncStorage.getItem(HOUSEHOLD_CACHE_KEY);
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw) as Partial<Profile>;
      if (parsed.id === user.id && parsed.group_id) {
        return {
          userId: user.id,
          groupId: String(parsed.group_id),
          fullName: parsed.full_name ?? (user.user_metadata?.full_name as string) ?? null,
        };
      }
    }
  } catch {
    // Fallback to DB lookup
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('group_id, full_name')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    throw new Error(profileError.message || 'No se pudo obtener tu perfil.');
  }

  const resolvedGroupId = profile?.group_id ? String(profile.group_id) : null;
  const resolvedFullName = profile?.full_name
    ? String(profile.full_name)
    : (user.user_metadata?.full_name as string) || null;

  if (resolvedGroupId) {
    try {
      await AsyncStorage.setItem(
        HOUSEHOLD_CACHE_KEY,
        JSON.stringify({
          id: user.id,
          full_name: resolvedFullName,
          group_id: resolvedGroupId,
        }),
      );
    } catch {
      // Ignore cache write error
    }
  }

  return {
    userId: user.id,
    groupId: resolvedGroupId,
    fullName: resolvedFullName,
  };
}

export async function createExpense(
  payload: ExpensePayload,
  snapshots?: { category?: Category | null; profileName?: string | null },
): Promise<{ synced: boolean; expense: Expense }> {
  const trimmedDescription = payload.description.trim() || 'Gasto general';
  const targetDate = payload.date || formatLocalIsoTimestamp(new Date());
  const encodedDescription = encodeExpenseDescription(
    trimmedDescription,
    payload.split_ratio,
  );

  // 1. Construct and broadcast optimistic expense immediately in 0ms ("en caliente")
  const tempId = -Date.now() - Math.floor(Math.random() * 1000);
  const optimisticExpense: Expense = {
    id: tempId,
    amount: payload.amount,
    description: trimmedDescription,
    rawDescription: encodedDescription,
    split_ratio: payload.split_ratio || '50_50',
    date: targetDate,
    category_id: payload.category_id,
    profile_id: payload.paid_by_profile_id || null,
    group_id: null,
    categories: snapshots?.category ?? null,
    profiles: { full_name: snapshots?.profileName || 'Tú' },
    isPendingSync: false,
  };

  inFlightOptimisticExpenses.set(tempId, optimisticExpense);
  notifyLocalListeners([
    optimisticExpense,
    ...cachedExpenses.filter((item) => item.id !== tempId),
  ]);

  try {
    const { userId, groupId, fullName } = await resolveFastUserAndGroup();
    const targetProfileId = payload.paid_by_profile_id || userId;
    const effectiveProfileName = snapshots?.profileName || fullName || 'Tú';

    const insertPayload = {
      amount: payload.amount,
      description: encodedDescription,
      category_id: payload.category_id,
      profile_id: targetProfileId,
      group_id: groupId,
      date: targetDate,
    };

    const { data: insertedRow, error } = await supabase
      .from('expenses')
      .insert(insertPayload)
      .select(
        `
          id,
          amount,
          description,
          date,
          category_id,
          profile_id,
          group_id,
          categories (id, name, icon),
          profiles (full_name)
        `,
      )
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    inFlightOptimisticExpenses.delete(tempId);

    const confirmedExpense: Expense = insertedRow
      ? mapRowToExpense(insertedRow as Record<string, unknown>, {
          category: snapshots?.category,
          profileName: effectiveProfileName,
        })
      : {
          ...optimisticExpense,
          id: Math.abs(tempId),
          profile_id: targetProfileId,
          group_id: groupId,
          profiles: { full_name: effectiveProfileName },
        };

    notifyLocalListeners([
      confirmedExpense,
      ...cachedExpenses.filter(
        (item) => item.id !== tempId && item.id !== confirmedExpense.id,
      ),
    ]);

    return { synced: true, expense: confirmedExpense };
  } catch {
    inFlightOptimisticExpenses.delete(tempId);
    const queuedExpense = await enqueueOfflineExpense(
      {
        ...payload,
        description: encodedDescription,
        date: targetDate,
      },
      snapshots,
    );
    notifyLocalListeners([
      queuedExpense,
      ...cachedExpenses.filter(
        (item) => item.id !== tempId && item.id !== queuedExpense.id,
      ),
    ]);
    return { synced: false, expense: queuedExpense };
  }
}

export async function updateExpense(
  expenseId: number,
  payload: ExpensePayload,
  snapshots?: { category?: Category | null; profileName?: string | null },
): Promise<void> {
  if (!Number.isFinite(payload.amount) || payload.amount <= 0) {
    throw new Error('El monto debe ser un número mayor a 0.');
  }

  const trimmedDescription = payload.description.trim() || 'Gasto general';
  const encodedDescription = encodeExpenseDescription(
    trimmedDescription,
    payload.split_ratio,
  );

  // Immediately update local cache in 0ms
  const updatedList = cachedExpenses.map((item) => {
    if (item.id !== expenseId) {
      return item;
    }
    return {
      ...item,
      amount: payload.amount,
      description: trimmedDescription,
      rawDescription: encodedDescription,
      split_ratio: payload.split_ratio || item.split_ratio || '50_50',
      category_id: payload.category_id,
      date: payload.date || item.date,
      profile_id: payload.paid_by_profile_id || item.profile_id,
      categories: snapshots?.category ?? item.categories,
      profiles: snapshots?.profileName
        ? { full_name: snapshots.profileName }
        : item.profiles,
    };
  });
  notifyLocalListeners(updatedList);

  if (expenseId < 0) {
    await removeOfflineExpense(expenseId);
    await enqueueOfflineExpense(
      { ...payload, description: encodedDescription },
      snapshots,
    );
    return;
  }

  const updateBody: Record<string, unknown> = {
    amount: payload.amount,
    description: encodedDescription,
    category_id: payload.category_id,
  };
  if (payload.date) {
    updateBody.date = payload.date;
  }
  if (payload.paid_by_profile_id) {
    updateBody.profile_id = payload.paid_by_profile_id;
  }

  try {
    const { error } = await supabase
      .from('expenses')
      .update(updateBody)
      .eq('id', expenseId);

    if (error) {
      if (isNetworkError(error)) {
        reportNetworkStatus(false);
        await enqueueOfflineUpdate(expenseId, updateBody);
        return;
      }
      throw new Error('No se pudo actualizar el gasto.');
    }
  } catch (err: unknown) {
    if (isNetworkError(err)) {
      reportNetworkStatus(false);
      await enqueueOfflineUpdate(expenseId, updateBody);
      return;
    }
    throw err;
  }
}

export async function deleteExpense(expenseId: number): Promise<void> {
  // Immediately remove from local cache in 0ms
  notifyLocalListeners(cachedExpenses.filter((item) => item.id !== expenseId));

  if (expenseId < 0) {
    await removeOfflineExpense(expenseId);
    return;
  }

  try {
    const { error } = await supabase.from('expenses').delete().eq('id', expenseId);

    if (error) {
      if (isNetworkError(error)) {
        reportNetworkStatus(false);
        await enqueueOfflineDelete(expenseId);
        return;
      }
      throw new Error('No se pudo eliminar el gasto.');
    }
  } catch (err: unknown) {
    if (isNetworkError(err)) {
      reportNetworkStatus(false);
      await enqueueOfflineDelete(expenseId);
      return;
    }
    throw err;
  }
}
