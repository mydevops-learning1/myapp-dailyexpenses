export type TransactionType = 'expense' | 'income';

export interface Transaction {
  id: string;
  title: string;
  description: string;
  amount: number;
  type: TransactionType;
  category: string;
  date: string; // ISO string
  time: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  budget?: number;
  spent?: number;
}

export interface BudgetThreshold {
  category: string;
  spent: number;
  limit: number;
  label: string;
  status: 'optimized' | 'steady' | 'near-limit';
  icon: string;
}
