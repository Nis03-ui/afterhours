export type FinanceCurrency =
  | "AED" | "ARS" | "AUD" | "BDT" | "BHD" | "BRL" | "CAD" | "CHF" | "CLP" | "CNY"
  | "COP" | "CZK" | "DKK" | "EGP" | "EUR" | "GBP" | "HKD" | "HUF" | "IDR" | "ILS"
  | "INR" | "IQD" | "JOD" | "JPY" | "KES" | "KRW" | "KWD" | "LKR" | "MAD" | "MXN"
  | "MYR" | "NGN" | "NOK" | "NPR" | "NZD" | "OMR" | "PEN" | "PHP" | "PKR" | "PLN"
  | "QAR" | "RON" | "RSD" | "RUB" | "SAR" | "SEK" | "SGD" | "THB" | "TRY" | "TWD"
  | "TZS" | "UAH" | "UGX" | "USD" | "VND" | "ZAR";

export type FinanceAccountType = "CASH" | "BANK" | "SAVINGS" | "DIGITAL_WALLET" | "OTHER";
export type FinanceCategoryType = "INCOME" | "EXPENSE";
export type FinanceTransactionType = FinanceCategoryType | "TRANSFER";

export interface FinanceAccount {
  id: string;
  name: string;
  type: FinanceAccountType;
  currency: FinanceCurrency;
  openingBalanceMinor: string;
  openingBalance: string;
  openingDate: string;
  description: string;
  archivedAt: string | null;
  currentBalanceMinor: string;
  currentBalance: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceCategory {
  id: string;
  name: string;
  type: FinanceCategoryType;
  description: string;
  color: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceTransaction {
  id: string;
  type: FinanceTransactionType;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amountMinor: string;
  amount: string;
  currency: FinanceCurrency;
  transactionDate: string;
  description: string;
  merchant: string;
  voidedAt: string | null;
  createdAt: string;
  updatedAt: string;
  account?: { id: string; name: string } | null;
  destinationAccount?: { id: string; name: string } | null;
  category?: { id: string; name: string; type: string; color: string | null } | null;
}

export interface FinanceBudgetProgress {
  id: string;
  name: string;
  accountId: string | null;
  categoryId: string | null;
  startMonth: string;
  endMonth: string | null;
  archivedAt: string | null;
  currency: FinanceCurrency;
  amountMinor: string;
  amount: string;
  actualMinor: string;
  actual: string;
  remainingMinor: string;
  remaining: string;
  percentageUsed: number;
  overBudget: boolean;
  category: { id: string; name: string } | null;
  account: { id: string; name: string } | null;
}

export interface FinanceOverview {
  from: string;
  to: string;
  summary: Array<{
    currency: FinanceCurrency;
    balanceMinor: string;
    balance: string;
    incomeMinor: string;
    income: string;
    expensesMinor: string;
    expenses: string;
    netMinor: string;
    net: string;
  }>;
  accounts: FinanceAccount[];
  recentTransactions: FinanceTransaction[];
  budgets: FinanceBudgetProgress[];
}
