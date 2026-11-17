import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Expense, RecurringExpenseTemplate } from '../types';

const RECURRING_STORAGE_KEY = '@mi_billetera/recurring_templates_v1';

export const DEFAULT_RECURRING_TEMPLATES: RecurringExpenseTemplate[] = [
  {
    id: 'rec_rent',
    label: 'Alquiler / Casa',
    icon: 'home-outline',
    defaultAmount: 400,
    categoryNameHint: 'Hogar',
    splitRatio: '50_50',
  },
  {
    id: 'rec_internet',
    label: 'Internet Wi-Fi',
    icon: 'wifi-outline',
    defaultAmount: 35,
    categoryNameHint: 'Servicios',
    splitRatio: '50_50',
  },
  {
    id: 'rec_electricity',
    label: 'Luz Eléctrica',
    icon: 'flash-outline',
    defaultAmount: 45,
    categoryNameHint: 'Servicios',
    splitRatio: '50_50',
  },
  {
    id: 'rec_streaming',
    label: 'Streaming',
    icon: 'tv-outline',
    defaultAmount: 15,
    categoryNameHint: 'Ocio',
    splitRatio: '50_50',
  },
];

export async function getRecurringTemplates(): Promise<RecurringExpenseTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem(RECURRING_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_RECURRING_TEMPLATES;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as RecurringExpenseTemplate[];
    }
    return DEFAULT_RECURRING_TEMPLATES;
  } catch {
    return DEFAULT_RECURRING_TEMPLATES;
  }
}

export async function saveRecurringTemplate(
  template: Omit<RecurringExpenseTemplate, 'id'> & { id?: string },
): Promise<RecurringExpenseTemplate[]> {
  const existing = await getRecurringTemplates();
  const id = template.id || `rec_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const item: RecurringExpenseTemplate = {
    id,
    label: template.label.trim() || 'Gasto fijo',
    icon: template.icon || 'calendar-outline',
    defaultAmount: Math.max(1, Math.round((Number(template.defaultAmount) || 10) * 100) / 100),
    categoryNameHint: template.categoryNameHint || 'Servicios',
    splitRatio: template.splitRatio || '50_50',
  };

  const index = existing.findIndex((t) => t.id === id);
  const next =
    index >= 0
      ? existing.map((t, i) => (i === index ? item : t))
      : [...existing, item];

  await AsyncStorage.setItem(RECURRING_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export async function deleteRecurringTemplate(
  id: string,
): Promise<RecurringExpenseTemplate[]> {
  const existing = await getRecurringTemplates();
  const next = existing.filter((t) => t.id !== id);
  await AsyncStorage.setItem(RECURRING_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function isRecurringPaidInPeriod(
  template: RecurringExpenseTemplate,
  periodExpenses: Expense[],
): boolean {
  const normLabel = template.label.trim().toLowerCase();
  return periodExpenses.some(
    (exp) => exp.description.trim().toLowerCase() === normLabel,
  );
}
