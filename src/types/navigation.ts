import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { Expense } from './expense';

export type RootStackParamList = {
  Login: undefined;
  Home: undefined;
  Loans: undefined;
  AddExpense: { expenseToEdit?: Expense } | undefined;
  Stats: { month?: number; year?: number } | undefined;
  Household: undefined;
};

export type LoginScreenProps = NativeStackScreenProps<RootStackParamList, 'Login'>;
export type HomeScreenProps = NativeStackScreenProps<RootStackParamList, 'Home'>;
export type LoansScreenProps = NativeStackScreenProps<RootStackParamList, 'Loans'>;
export type AddExpenseScreenProps = NativeStackScreenProps<RootStackParamList, 'AddExpense'>;
export type StatsScreenProps = NativeStackScreenProps<RootStackParamList, 'Stats'>;
export type HouseholdScreenProps = NativeStackScreenProps<RootStackParamList, 'Household'>;
