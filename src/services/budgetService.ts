import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CategoryBudgetMap } from '../types';

const MONTHLY_BUDGET_STORAGE_KEY = '@mi_billetera/monthly_budget_v2';
const CATEGORY_BUDGETS_STORAGE_KEY = '@mi_billetera/category_budgets_v1';
export const DEFAULT_MONTHLY_BUDGET = 1500;
export const BUDGET_PRESETS = [300, 500, 1000, 1500, 2500];

export async function getMonthlyBudget(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(MONTHLY_BUDGET_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_MONTHLY_BUDGET;
    }
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_MONTHLY_BUDGET;
  } catch {
    return DEFAULT_MONTHLY_BUDGET;
  }
}

export async function setMonthlyBudget(amount: number): Promise<number> {
  const sanitized =
    Number.isFinite(amount) && amount > 0
      ? Math.round(amount * 100) / 100
      : DEFAULT_MONTHLY_BUDGET;
  await AsyncStorage.setItem(MONTHLY_BUDGET_STORAGE_KEY, String(sanitized));
  return sanitized;
}

export async function getCategoryBudgets(): Promise<CategoryBudgetMap> {
  try {
    const raw = await AsyncStorage.getItem(CATEGORY_BUDGETS_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as CategoryBudgetMap;
    }
    return {};
  } catch {
    return {};
  }
}

export async function setCategoryBudget(
  categoryName: string,
  limitAmount: number | null,
): Promise<CategoryBudgetMap> {
  const current = await getCategoryBudgets();
  const next: CategoryBudgetMap = { ...current };
  if (limitAmount === null || !Number.isFinite(limitAmount) || limitAmount <= 0) {
    delete next[categoryName];
  } else {
    next[categoryName] = Math.round(limitAmount * 100) / 100;
  }
  await AsyncStorage.setItem(CATEGORY_BUDGETS_STORAGE_KEY, JSON.stringify(next));
  return next;
}
