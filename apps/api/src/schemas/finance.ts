import { z } from "zod";

export const financeIdSchema = z.uuid();

export const financeCurrencies = [
  "AED", "ARS", "AUD", "BDT", "BHD", "BRL", "CAD", "CHF", "CLP", "CNY",
  "COP", "CZK", "DKK", "EGP", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS",
  "INR", "IQD", "JOD", "JPY", "KES", "KRW", "KWD", "LKR", "MAD", "MXN",
  "MYR", "NGN", "NOK", "NPR", "NZD", "OMR", "PEN", "PHP", "PKR", "PLN",
  "QAR", "RON", "RSD", "RUB", "SAR", "SEK", "SGD", "THB", "TRY", "TWD",
  "TZS", "UAH", "UGX", "USD", "VND", "ZAR",
] as const;
export const financeCurrencySchema = z.enum(financeCurrencies);
export const financeAccountTypes = ["CASH", "BANK", "SAVINGS", "DIGITAL_WALLET", "OTHER"] as const;
export const financeCategoryTypes = ["INCOME", "EXPENSE"] as const;
export const financeTransactionTypes = ["INCOME", "EXPENSE", "TRANSFER"] as const;

const amountSchema = z.string().trim().regex(/^\d{1,15}(?:\.\d{1,3})?$/, "Amount must be a positive decimal value.");
const nameSchema = z.string().trim().min(1).max(120);
const dateSchema = z.iso.date();
const monthSchema = z.iso.date().refine((value) => value.endsWith("-01"), "Month must be the first day of a month.");

export const createFinanceAccountSchema = z.object({
  name: nameSchema,
  type: z.enum(financeAccountTypes),
  currency: financeCurrencySchema,
  openingBalance: amountSchema,
  openingDate: dateSchema,
  description: z.string().trim().max(2000).default(""),
}).strict();

export const updateFinanceAccountSchema = z.object({
  name: nameSchema.optional(),
  type: z.enum(financeAccountTypes).optional(),
  currency: financeCurrencySchema.optional(),
  openingBalance: amountSchema.optional(),
  openingDate: dateSchema.optional(),
  description: z.string().trim().max(2000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const createFinanceCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
  type: z.enum(financeCategoryTypes),
  description: z.string().trim().max(2000).default(""),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().default(null),
}).strict();

export const updateFinanceCategorySchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(2000).optional(),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const financeArchiveSchema = z.object({ archived: z.boolean() }).strict();

export const listFinanceTransactionsSchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  from: dateSchema.optional(),
  to: dateSchema.optional(),
  accountId: financeIdSchema.optional(),
  categoryId: financeIdSchema.optional(),
  type: z.enum(financeTransactionTypes).optional(),
  currency: financeCurrencySchema.optional(),
  q: z.string().trim().min(1).max(200).optional(),
}).strict().refine((value) => !value.from || !value.to || value.from <= value.to);

export const createFinanceTransactionSchema = z.object({
  type: z.enum(["INCOME", "EXPENSE"]),
  accountId: financeIdSchema,
  categoryId: financeIdSchema,
  amount: amountSchema,
  transactionDate: dateSchema,
  description: z.string().trim().max(2000).default(""),
  merchant: z.string().trim().max(200).default(""),
}).strict();

export const updateFinanceTransactionSchema = z.object({
  accountId: financeIdSchema.optional(),
  categoryId: financeIdSchema.optional(),
  amount: amountSchema.optional(),
  transactionDate: dateSchema.optional(),
  description: z.string().trim().max(2000).optional(),
  merchant: z.string().trim().max(200).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

export const createFinanceTransferSchema = z.object({
  sourceAccountId: financeIdSchema,
  destinationAccountId: financeIdSchema,
  amount: amountSchema,
  transactionDate: dateSchema,
  description: z.string().trim().max(2000).default(""),
}).strict();

export const updateFinanceTransferSchema = z.object({
  sourceAccountId: financeIdSchema.optional(),
  destinationAccountId: financeIdSchema.optional(),
  amount: amountSchema.optional(),
  transactionDate: dateSchema.optional(),
  description: z.string().trim().max(2000).optional(),
}).strict().refine((value) => Object.keys(value).length > 0);

const budgetFields = {
  name: nameSchema,
  accountId: financeIdSchema.nullable(),
  categoryId: financeIdSchema.nullable(),
  amount: amountSchema,
  currency: financeCurrencySchema,
  startMonth: monthSchema,
  endMonth: monthSchema.nullable(),
};

export const createFinanceBudgetSchema = z.object({
  name: budgetFields.name,
  accountId: budgetFields.accountId.default(null),
  categoryId: budgetFields.categoryId.default(null),
  amount: budgetFields.amount,
  currency: budgetFields.currency,
  startMonth: budgetFields.startMonth,
  endMonth: budgetFields.endMonth.default(null),
}).strict().refine((value) => !value.endMonth || value.endMonth >= value.startMonth);

export const updateFinanceBudgetSchema = z.object({
  name: budgetFields.name.optional(),
  accountId: budgetFields.accountId.optional(),
  categoryId: budgetFields.categoryId.optional(),
  amount: budgetFields.amount.optional(),
  currency: budgetFields.currency.optional(),
  startMonth: budgetFields.startMonth.optional(),
  endMonth: budgetFields.endMonth.optional(),
}).strict().refine((value) => Object.keys(value).length > 0)
  .refine((value) => !value.startMonth || !value.endMonth || !value.endMonth || value.endMonth >= value.startMonth);

export const financeOverviewQuerySchema = z.object({
  from: dateSchema,
  to: dateSchema,
}).strict().refine((value) => value.from <= value.to);

export const financeHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

export const financeBudgetQuerySchema = z.object({
  month: monthSchema,
  archived: z.enum(["true", "false"]).optional().transform((value) => value === "true"),
}).strict();

export type CreateFinanceAccount = z.infer<typeof createFinanceAccountSchema>;
export type UpdateFinanceAccount = z.infer<typeof updateFinanceAccountSchema>;
export type CreateFinanceCategory = z.infer<typeof createFinanceCategorySchema>;
export type UpdateFinanceCategory = z.infer<typeof updateFinanceCategorySchema>;
export type ListFinanceTransactions = z.infer<typeof listFinanceTransactionsSchema>;
export type CreateFinanceTransaction = z.infer<typeof createFinanceTransactionSchema>;
export type UpdateFinanceTransaction = z.infer<typeof updateFinanceTransactionSchema>;
export type CreateFinanceTransfer = z.infer<typeof createFinanceTransferSchema>;
export type CreateFinanceBudget = z.infer<typeof createFinanceBudgetSchema>;
export type UpdateFinanceBudget = z.infer<typeof updateFinanceBudgetSchema>;
