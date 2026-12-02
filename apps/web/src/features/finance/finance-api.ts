import { apiRequest } from "@/lib/api-client";
import type {
  FinanceAccount,
  FinanceAccountType,
  FinanceBudgetProgress,
  FinanceCategory,
  FinanceCategoryType,
  FinanceCurrency,
  FinanceOverview,
  FinanceTransaction,
  FinanceTransactionType,
} from "./types";

function queryString(values: Record<string, string | number | boolean | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return query.toString();
}

export const financeApi = {
  overview(from: string, to: string): Promise<FinanceOverview> {
    return apiRequest(`/finance/overview?${queryString({ from, to })}`, { expectedStatus: 200 });
  },
  accounts(archived = false): Promise<{ accounts: FinanceAccount[] }> {
    return apiRequest(`/finance/accounts?${queryString({ archived })}`, { expectedStatus: 200 });
  },
  account(id: string): Promise<{ account: FinanceAccount; transactions: FinanceTransaction[] }> {
    return apiRequest(`/finance/accounts/${encodeURIComponent(id)}`, { expectedStatus: 200 });
  },
  createAccount(input: {
    name: string; type: FinanceAccountType; currency: FinanceCurrency;
    openingBalance: string; openingDate: string; description: string;
  }): Promise<{ account: FinanceAccount }> {
    return apiRequest("/finance/accounts", { method: "POST", body: input, expectedStatus: 201 });
  },
  updateAccount(id: string, input: Partial<{
    name: string; type: FinanceAccountType; currency: FinanceCurrency;
    openingBalance: string; openingDate: string; description: string;
  }>): Promise<{ account: FinanceAccount }> {
    return apiRequest(`/finance/accounts/${encodeURIComponent(id)}`, { method: "PATCH", body: input, expectedStatus: 200 });
  },
  archiveAccount(id: string, archived: boolean): Promise<{ account: FinanceAccount }> {
    return apiRequest(`/finance/accounts/${encodeURIComponent(id)}/archive`, { method: "PATCH", body: { archived }, expectedStatus: 200 });
  },
  categories(archived = false): Promise<{ categories: FinanceCategory[] }> {
    return apiRequest(`/finance/categories?${queryString({ archived })}`, { expectedStatus: 200 });
  },
  createCategory(input: {
    name: string; type: FinanceCategoryType; description: string; color: string | null;
  }): Promise<{ category: FinanceCategory }> {
    return apiRequest("/finance/categories", { method: "POST", body: input, expectedStatus: 201 });
  },
  updateCategory(id: string, input: Partial<{
    name: string; description: string; color: string | null;
  }>): Promise<{ category: FinanceCategory }> {
    return apiRequest(`/finance/categories/${encodeURIComponent(id)}`, { method: "PATCH", body: input, expectedStatus: 200 });
  },
  archiveCategory(id: string, archived: boolean): Promise<{ category: FinanceCategory }> {
    return apiRequest(`/finance/categories/${encodeURIComponent(id)}/archive`, { method: "PATCH", body: { archived }, expectedStatus: 200 });
  },
  transactions(query: {
    page: number; limit: number; from?: string; to?: string; accountId?: string;
    categoryId?: string; type?: FinanceTransactionType; currency?: FinanceCurrency; q?: string;
  }): Promise<{ transactions: FinanceTransaction[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    return apiRequest(`/finance/transactions?${queryString(query)}`, { expectedStatus: 200 });
  },
  createTransaction(input: {
    type: "INCOME" | "EXPENSE"; accountId: string; categoryId: string; amount: string;
    transactionDate: string; description: string; merchant: string;
  }): Promise<{ transaction: FinanceTransaction }> {
    return apiRequest("/finance/transactions", { method: "POST", body: input, expectedStatus: 201 });
  },
  updateTransaction(id: string, input: Record<string, unknown>): Promise<{ transaction: FinanceTransaction }> {
    return apiRequest(`/finance/transactions/${encodeURIComponent(id)}`, { method: "PATCH", body: input, expectedStatus: 200 });
  },
  voidTransaction(id: string): Promise<{ transaction: FinanceTransaction }> {
    return apiRequest(`/finance/transactions/${encodeURIComponent(id)}`, { method: "DELETE", expectedStatus: 200 });
  },
  transactionHistory(id: string): Promise<{ history: Array<Record<string, unknown>>; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    return apiRequest(`/finance/transactions/${encodeURIComponent(id)}/history?page=1&limit=100`, { expectedStatus: 200 });
  },
  recordHistory(recordType: "ACCOUNT" | "CATEGORY" | "BUDGET", id: string): Promise<{ history: Array<Record<string, unknown>>; pagination: { page: number; limit: number; total: number; totalPages: number } }> {
    return apiRequest(`/finance/audit/${recordType}/${encodeURIComponent(id)}?page=1&limit=100`, { expectedStatus: 200 });
  },
  createTransfer(input: {
    sourceAccountId: string; destinationAccountId: string; amount: string;
    transactionDate: string; description: string;
  }): Promise<{ transfer: FinanceTransaction }> {
    return apiRequest("/finance/transfers", { method: "POST", body: input, expectedStatus: 201 });
  },
  updateTransfer(id: string, input: Record<string, unknown>): Promise<{ transfer: FinanceTransaction }> {
    return apiRequest(`/finance/transfers/${encodeURIComponent(id)}`, { method: "PATCH", body: input, expectedStatus: 200 });
  },
  budgets(month: string, archived = false): Promise<{ budgets: FinanceBudgetProgress[] }> {
    return apiRequest(`/finance/budgets?${queryString({ month, archived })}`, { expectedStatus: 200 });
  },
  createBudget(input: {
    name: string; accountId: string | null; categoryId: string | null; amount: string;
    currency: FinanceCurrency; startMonth: string; endMonth: string | null;
  }): Promise<{ budget: Record<string, unknown> }> {
    return apiRequest("/finance/budgets", { method: "POST", body: input, expectedStatus: 201 });
  },
  updateBudget(id: string, input: Record<string, unknown>): Promise<{ budget: Record<string, unknown> }> {
    return apiRequest(`/finance/budgets/${encodeURIComponent(id)}`, { method: "PATCH", body: input, expectedStatus: 200 });
  },
  archiveBudget(id: string, archived: boolean): Promise<{ budget: Record<string, unknown> }> {
    return apiRequest(`/finance/budgets/${encodeURIComponent(id)}/archive`, { method: "PATCH", body: { archived }, expectedStatus: 200 });
  },
};
