import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../../lib/supabase';
import type { Category, Expense, ExpensePayload, OfflineQueuedExpense } from '../types';

const OFFLINE_QUEUE_STORAGE_KEY = '@mi_billetera/offline_queue_v1';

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

export async function getOfflineExpenses(): Promise<Expense[]> {
  const queue = await readQueue();
  return queue.map(mapQueuedToExpense);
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
  const queue = await readQueue();
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { syncedCount: 0, remainingCount: queue.length };
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('group_id')
    .eq('id', user.id)
    .maybeSingle();

  const remaining: OfflineQueuedExpense[] = [];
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
      remaining.push(item);
    } else {
      syncedCount += 1;
    }
  }

  await writeQueue(remaining);
  return {
    syncedCount,
    remainingCount: remaining.length,
  };
}
