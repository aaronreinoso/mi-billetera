import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type { Category, Expense, ExpensePayload, OfflineQueuedExpense } from '../types';
import { isNetworkError, reportNetworkStatus } from './networkService';

const OFFLINE_QUEUE_STORAGE_KEY = '@mi_billetera/offline_queue_v1';
const OFFLINE_MUTATIONS_STORAGE_KEY = '@mi_billetera/offline_mutations_v1';

export type OfflineMutation =
  | {
      id: string;
      type: 'UPDATE';
      expenseId: number;
      body: Record<string, unknown>;
      createdAt: string;
    }
  | {
      id: string;
      type: 'DELETE';
      expenseId: number;
      createdAt: string;
    };

async function readQueue(): Promise<OfflineQueuedExpense[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineQueuedExpense[]) : [];
  } catch {
    return [];
  }
}

async function writeQueue(items: OfflineQueuedExpense[]): Promise<void> {
  await AsyncStorage.setItem(OFFLINE_QUEUE_STORAGE_KEY, JSON.stringify(items));
}

async function readMutations(): Promise<OfflineMutation[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_MUTATIONS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineMutation[]) : [];
  } catch {
    return [];
  }
}

async function writeMutations(items: OfflineMutation[]): Promise<void> {
  await AsyncStorage.setItem(OFFLINE_MUTATIONS_STORAGE_KEY, JSON.stringify(items));
}

function mapQueuedToExpense(item: OfflineQueuedExpense): Expense {
  return {
    id: item.localId,
    amount: item.payload.amount,
    description: item.payload.description.trim() || 'Gasto general',
    date: item.payload.date || item.createdAt,
    category_id: item.payload.category_id,
    profile_id: item.payload.paid_by_profile_id || null,
    group_id: null,
    categories: item.categorySnapshot ?? null,
    profiles: { full_name: item.profileNameSnapshot || 'Tú (en cola)' },
    split_ratio: item.payload.split_ratio || '50_50',
    isPendingSync: true,
  };
}

export async function enqueueOfflineExpense(
  payload: ExpensePayload,
  snapshots?: { category?: Category | null; profileName?: string | null },
): Promise<Expense> {
  const queue = await readQueue();
  const nowIso = new Date().toISOString();
  const queuedItem: OfflineQueuedExpense = {
    localId: -Date.now() - Math.floor(Math.random() * 1000),
    payload: {
      ...payload,
      date: payload.date || nowIso,
    },
    createdAt: nowIso,
    categorySnapshot: snapshots?.category ?? null,
    profileNameSnapshot: snapshots?.profileName ?? 'Tú',
  };

  const updated = [queuedItem, ...queue];
  await writeQueue(updated);
  return mapQueuedToExpense(queuedItem);
}

export async function enqueueOfflineUpdate(
  expenseId: number,
  body: Record<string, unknown>,
): Promise<void> {
  const mutations = await readMutations();
  // Coalesce: replace any prior pending UPDATE for the same expenseId
  const filtered = mutations.filter(
    (m) => !(m.type === 'UPDATE' && m.expenseId === expenseId),
  );
  filtered.push({
    id: `upd_${expenseId}_${Date.now()}`,
    type: 'UPDATE',
    expenseId,
    body,
    createdAt: new Date().toISOString(),
  });
  await writeMutations(filtered);
}

export async function enqueueOfflineDelete(expenseId: number): Promise<void> {
  const mutations = await readMutations();
  // Coalesce: drop any pending UPDATE for this expenseId before queuing DELETE
  const filtered = mutations.filter((m) => m.expenseId !== expenseId);
  filtered.push({
    id: `del_${expenseId}_${Date.now()}`,
    type: 'DELETE',
    expenseId,
    createdAt: new Date().toISOString(),
  });
  await writeMutations(filtered);
}

export async function getOfflineExpenses(): Promise<Expense[]> {
  const queue = await readQueue();
  return queue.map(mapQueuedToExpense);
}

export async function getPendingMutationCount(): Promise<number> {
  const [queue, mutations] = await Promise.all([readQueue(), readMutations()]);
  return queue.length + mutations.length;
}

export async function removeOfflineExpense(localId: number): Promise<void> {
  const queue = await readQueue();
  const filtered = queue.filter((item) => item.localId !== localId);
  await writeQueue(filtered);
}

export async function syncOfflineQueue(): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  const [queue, mutations] = await Promise.all([readQueue(), readMutations()]);
  if (queue.length === 0 && mutations.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    if (authError && isNetworkError(authError)) {
      reportNetworkStatus(false);
    }
    return { syncedCount: 0, remainingCount: queue.length + mutations.length };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('group_id')
    .eq('id', user.id)
    .maybeSingle();

  const remainingCreates: OfflineQueuedExpense[] = [];
  const remainingMutations: OfflineMutation[] = [];
  let syncedCount = 0;

  for (const item of queue) {
    const { error } = await supabase.from('expenses').insert({
      amount: item.payload.amount,
      description: item.payload.description.trim() || 'Gasto general',
      category_id: item.payload.category_id,
      profile_id: item.payload.paid_by_profile_id || user.id,
      group_id: profile?.group_id ?? null,
      date: item.payload.date || item.createdAt,
    });

    if (error) {
      if (isNetworkError(error)) {
        reportNetworkStatus(false);
      }
      remainingCreates.push(item);
    } else {
      syncedCount += 1;
    }
  }

  for (const mutation of mutations) {
    const { error } =
      mutation.type === 'UPDATE'
        ? await supabase
            .from('expenses')
            .update(mutation.body)
            .eq('id', mutation.expenseId)
        : await supabase.from('expenses').delete().eq('id', mutation.expenseId);

    if (error) {
      if (isNetworkError(error)) {
        reportNetworkStatus(false);
      }
      remainingMutations.push(mutation);
    } else {
      syncedCount += 1;
    }
  }

  await Promise.all([
    writeQueue(remainingCreates),
    writeMutations(remainingMutations),
  ]);

  if (syncedCount > 0) {
    reportNetworkStatus(true);
  }

  return {
    syncedCount,
    remainingCount: remainingCreates.length + remainingMutations.length,
  };
}
