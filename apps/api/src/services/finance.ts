import { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../lib/prisma.js";
import type {
  CreateFinanceAccount,
  CreateFinanceBudget,
  CreateFinanceCategory,
  CreateFinanceTransaction,
  CreateFinanceTransfer,
  ListFinanceTransactions,
  UpdateFinanceAccount,
  UpdateFinanceBudget,
  UpdateFinanceCategory,
  UpdateFinanceTransaction,
} from "../schemas/finance.js";

export class FinanceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const notFound = (record: string) => new FinanceError(404, "FINANCE_RECORD_NOT_FOUND", `${record} not found.`);
const invalidAmount = () => new FinanceError(400, "INVALID_AMOUNT", "Amount is invalid for this currency.");
const currencyPrecision: Record<string, number> = {
  BHD: 3, IQD: 3, JOD: 3, KWD: 3, OMR: 3, TND: 3,
  CLP: 0, COP: 0, IDR: 0, JPY: 0, KRW: 0, UGX: 0, VND: 0,
};

function scaleFor(currency: string): number {
  return currencyPrecision[currency] ?? 2;
}

function toMinorUnits(value: string, currency: string, allowZero = false): bigint {
  const scale = scaleFor(currency);
  const [whole = "", fraction = ""] = value.split(".");
  if (fraction.length > scale) throw invalidAmount();
  const minor = BigInt(whole) * (10n ** BigInt(scale)) + BigInt(fraction.padEnd(scale, "0") || "0");
  if ((allowZero ? minor < 0n : minor <= 0n) || minor > 9_223_372_036_854_775_807n) throw invalidAmount();
  return minor;
}

function minorToAmount(value: bigint, currency: string): string {
  const scale = scaleFor(currency);
  const sign = value < 0n ? "-" : "";
  const absolute = value < 0n ? -value : value;
  if (scale === 0) return `${sign}${absolute}`;
  const base = 10n ** BigInt(scale);
  return `${sign}${absolute / base}.${String(absolute % base).padStart(scale, "0")}`;
}

function dateValue(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function asAuditJson(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value, (_key, item: unknown) =>
    typeof item === "bigint" ? item.toString() : item,
  )) as Prisma.InputJsonValue;
}

function accountSnapshot(account: {
  id: string; name: string; type: string; currency: string; openingBalanceMinor: bigint;
  openingDate: Date; description: string; archivedAt: Date | null;
}) {
  return {
    id: account.id, name: account.name, type: account.type, currency: account.currency,
    openingBalanceMinor: account.openingBalanceMinor.toString(),
    openingDate: dateOnly(account.openingDate), description: account.description,
    archivedAt: account.archivedAt?.toISOString() ?? null,
  };
}

function transactionSnapshot(transaction: {
  id: string; type: string; accountId: string; destinationAccountId: string | null;
  categoryId: string | null; amountMinor: bigint; currency: string;
  transactionDate: Date; description: string; merchant: string; voidedAt: Date | null;
}) {
  return {
    ...transaction,
    amountMinor: transaction.amountMinor.toString(),
    transactionDate: dateOnly(transaction.transactionDate),
    voidedAt: transaction.voidedAt?.toISOString() ?? null,
  };
}

function presentBudget(budget: {
  id: string; userId: string; accountId: string | null; categoryId: string | null;
  name: string; amountMinor: bigint; currency: string; startMonth: Date; endMonth: Date | null;
  archivedAt: Date | null; createdAt: Date; updatedAt: Date;
}) {
  return {
    ...budget,
    amountMinor: budget.amountMinor.toString(),
    amount: minorToAmount(budget.amountMinor, budget.currency),
    startMonth: dateOnly(budget.startMonth),
    endMonth: budget.endMonth ? dateOnly(budget.endMonth) : null,
    archivedAt: budget.archivedAt?.toISOString() ?? null,
    createdAt: budget.createdAt.toISOString(),
    updatedAt: budget.updatedAt.toISOString(),
  };
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  userId: string,
  recordType: string,
  recordId: string,
  action: "CREATE" | "UPDATE" | "VOID" | "ARCHIVE" | "RESTORE",
  before: unknown | null,
  after: unknown | null,
  transactionId: string | null = null,
) {
  await tx.financeAuditEntry.create({
    data: {
      userId,
      recordType,
      recordId,
      transactionId,
      action,
      before: before === null ? Prisma.JsonNull : asAuditJson(before),
      after: after === null ? Prisma.JsonNull : asAuditJson(after),
    },
  });
}

async function lockAccounts(tx: Prisma.TransactionClient, userId: string, accountIds: string[]) {
  const ids = Array.from(new Set(accountIds)).sort();
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "FinanceAccount"
    WHERE "userId" = ${userId} AND "id" IN (${Prisma.join(ids)})
    ORDER BY "id" FOR UPDATE
  `);
  if (rows.length !== ids.length) throw notFound("Account");
}

async function getAccountBalances(userId: string, accountIds?: string[]) {
  return prisma.$transaction(async (tx) => {
    const accounts = await tx.financeAccount.findMany({
      where: { userId, ...(accountIds ? { id: { in: accountIds } } : {}) },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    const earliest = accounts.reduce<Date | null>(
      (current, account) => !current || account.openingDate < current ? account.openingDate : current,
      null,
    );
    const transactions = earliest
      ? await tx.financeTransaction.findMany({
        where: { userId, voidedAt: null, transactionDate: { gte: earliest } },
        select: { type: true, accountId: true, destinationAccountId: true, amountMinor: true, transactionDate: true },
      })
      : [];
    const balances = new Map<string, bigint>();
    for (const account of accounts) balances.set(account.id, account.openingBalanceMinor);
    for (const transaction of transactions) {
      const source = accounts.find((item) => item.id === transaction.accountId);
      if (source && transaction.transactionDate >= source.openingDate) {
        const signed = transaction.type === "INCOME" ? transaction.amountMinor
          : transaction.type === "EXPENSE" || transaction.type === "TRANSFER" ? -transaction.amountMinor : 0n;
        balances.set(source.id, (balances.get(source.id) ?? 0n) + signed);
      }
      if (transaction.type === "TRANSFER" && transaction.destinationAccountId) {
        const destination = accounts.find((item) => item.id === transaction.destinationAccountId);
        if (destination && transaction.transactionDate >= destination.openingDate) {
          balances.set(destination.id, (balances.get(destination.id) ?? 0n) + transaction.amountMinor);
        }
      }
    }
    return accounts.map((account) => ({
      ...account,
      openingBalanceMinor: account.openingBalanceMinor.toString(),
      openingBalance: minorToAmount(account.openingBalanceMinor, account.currency),
      openingDate: dateOnly(account.openingDate),
      archivedAt: account.archivedAt?.toISOString() ?? null,
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
      currentBalanceMinor: (balances.get(account.id) ?? 0n).toString(),
      currentBalance: minorToAmount(balances.get(account.id) ?? 0n, account.currency),
    }));
  }, { isolationLevel: "RepeatableRead", maxWait: 10_000, timeout: 30_000 });
}

export async function listFinanceAccounts(userId: string, includeArchived: boolean) {
  const accounts = await getAccountBalances(userId);
  return { accounts: includeArchived ? accounts : accounts.filter((account) => !account.archivedAt) };
}

export async function getFinanceAccount(userId: string, accountId: string) {
  const accounts = await getAccountBalances(userId, [accountId]);
  const account = accounts[0];
  if (!account) throw notFound("Account");
  const transactions = await prisma.financeTransaction.findMany({
    where: { userId, OR: [{ accountId }, { destinationAccountId: accountId }] },
    include: { category: { select: { id: true, name: true, type: true, color: true } } },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    take: 100,
  });
  return {
    account,
    transactions: transactions.map((item) => presentTransaction(item)),
  };
}

export async function createFinanceAccount(userId: string, input: CreateFinanceAccount) {
  const balance = toMinorUnits(input.openingBalance, input.currency, true);
  return prisma.$transaction(async (tx) => {
    const account = await tx.financeAccount.create({
      data: {
        userId, name: input.name, type: input.type, currency: input.currency,
        openingBalanceMinor: balance, openingDate: dateValue(input.openingDate),
        description: input.description,
      },
    });
    await writeAudit(tx, userId, "ACCOUNT", account.id, "CREATE", null, accountSnapshot(account));
    return {
      ...accountSnapshot(account),
      openingBalanceMinor: account.openingBalanceMinor.toString(),
      openingBalance: minorToAmount(balance, account.currency),
      currentBalanceMinor: balance.toString(),
      currentBalance: minorToAmount(balance, account.currency),
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
    };
  }, { isolationLevel: "Serializable" });
}

export async function updateFinanceAccount(userId: string, accountId: string, input: UpdateFinanceAccount) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.financeAccount.findFirst({ where: { userId, id: accountId } });
    if (!current) throw notFound("Account");
    const nextCurrency = input.currency ?? current.currency;
    if (input.currency && input.currency !== current.currency) {
      const existing = await tx.financeTransaction.count({ where: { userId, OR: [{ accountId }, { destinationAccountId: accountId }] } });
      const budgets = await tx.financeBudget.count({ where: { userId, accountId } });
      if (existing || budgets) throw new FinanceError(409, "ACCOUNT_CURRENCY_IN_USE", "Currency cannot change after transactions or budgets use this account.");
      if (input.openingBalance === undefined) {
        throw new FinanceError(400, "OPENING_BALANCE_REQUIRED", "Provide a new opening balance when changing account currency.");
      }
    }
    const openingBalanceMinor = input.openingBalance === undefined
      ? current.openingBalanceMinor
      : toMinorUnits(input.openingBalance, nextCurrency, true);
    const openingDate = input.openingDate ? dateValue(input.openingDate) : current.openingDate;
    if (openingDate.getTime() !== current.openingDate.getTime()) {
      const prior = await tx.financeTransaction.findFirst({
        where: { userId, transactionDate: { lt: openingDate }, OR: [{ accountId }, { destinationAccountId: accountId }] },
        select: { id: true },
      });
      if (prior) throw new FinanceError(409, "OPENING_DATE_CONFLICT", "Opening date cannot be moved past existing account transactions.");
    }
    await lockAccounts(tx, userId, [accountId]);
    const updated = await tx.financeAccount.update({
      where: { userId_id: { userId, id: accountId } },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        openingBalanceMinor,
        openingDate,
      },
    });
    await writeAudit(tx, userId, "ACCOUNT", accountId, "UPDATE", accountSnapshot(current), accountSnapshot(updated));
    return updated.id;
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
  return (await getAccountBalances(userId, [accountId]))[0];
}

export async function archiveFinanceAccount(userId: string, accountId: string, archived: boolean) {
  await prisma.$transaction(async (tx) => {
    const current = await tx.financeAccount.findFirst({ where: { userId, id: accountId } });
    if (!current) throw notFound("Account");
    await lockAccounts(tx, userId, [accountId]);
    const updated = await tx.financeAccount.update({
      where: { userId_id: { userId, id: accountId } },
      data: { archivedAt: archived ? new Date() : null },
    });
    await writeAudit(tx, userId, "ACCOUNT", accountId, archived ? "ARCHIVE" : "RESTORE", accountSnapshot(current), accountSnapshot(updated));
    return updated.id;
  }, { isolationLevel: "Serializable" });
  return (await getAccountBalances(userId, [accountId]))[0];
}

export async function listFinanceCategories(userId: string, includeArchived = false) {
  const categories = await prisma.financeCategory.findMany({
    where: { userId, ...(includeArchived ? {} : { archivedAt: null }) },
    orderBy: [{ type: "asc" }, { name: "asc" }],
  });
  return { categories };
}

export async function createFinanceCategory(userId: string, input: CreateFinanceCategory) {
  return prisma.$transaction(async (tx) => {
    const category = await tx.financeCategory.create({ data: { userId, ...input } });
    await writeAudit(tx, userId, "CATEGORY", category.id, "CREATE", null, category);
    return category;
  });
}

export async function updateFinanceCategory(userId: string, categoryId: string, input: UpdateFinanceCategory) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeCategory.findFirst({ where: { userId, id: categoryId } });
    if (!current) throw notFound("Category");
    if (current.archivedAt) throw new FinanceError(409, "CATEGORY_ARCHIVED", "Restore the category before editing.");
    const updated = await tx.financeCategory.update({
      where: { userId_id: { userId, id: categoryId } },
      data: input,
    });
    await writeAudit(tx, userId, "CATEGORY", categoryId, "UPDATE", current, updated);
    return updated;
  });
}

export async function archiveFinanceCategory(userId: string, categoryId: string, archived: boolean) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeCategory.findFirst({ where: { userId, id: categoryId } });
    if (!current) throw notFound("Category");
    const updated = await tx.financeCategory.update({
      where: { userId_id: { userId, id: categoryId } },
      data: { archivedAt: archived ? new Date() : null },
    });
    await writeAudit(tx, userId, "CATEGORY", categoryId, archived ? "ARCHIVE" : "RESTORE", current, updated);
    return updated;
  });
}

function presentTransaction(transaction: {
  id: string; userId: string; type: string; accountId: string; destinationAccountId: string | null;
  categoryId: string | null; amountMinor: bigint; currency: string; transactionDate: Date;
  description: string; merchant: string; voidedAt: Date | null; createdAt: Date; updatedAt: Date;
  category?: { id: string; name: string; type: string; color: string | null } | null;
  account?: { id: string; name: string } | null;
  destinationAccount?: { id: string; name: string } | null;
}) {
  return {
    ...transaction,
    amountMinor: transaction.amountMinor.toString(),
    amount: minorToAmount(transaction.amountMinor, transaction.currency),
    transactionDate: dateOnly(transaction.transactionDate),
    voidedAt: transaction.voidedAt?.toISOString() ?? null,
    createdAt: transaction.createdAt.toISOString(),
    updatedAt: transaction.updatedAt.toISOString(),
  };
}

async function validateCategory(
  tx: Prisma.TransactionClient,
  userId: string,
  categoryId: string,
  type: "INCOME" | "EXPENSE",
  allowArchived = false,
) {
  const category = await tx.financeCategory.findFirst({ where: { userId, id: categoryId } });
  if (!category) throw notFound("Category");
  if ((!allowArchived && category.archivedAt) || category.type !== type) {
    throw new FinanceError(400, "INCOMPATIBLE_CATEGORY", "Select an active category with the matching transaction type.");
  }
  return category;
}

async function validateAccount(
  tx: Prisma.TransactionClient,
  userId: string,
  accountId: string,
  transactionDate: Date,
  expectedCurrency?: string,
  allowArchived = false,
) {
  const account = await tx.financeAccount.findFirst({ where: { userId, id: accountId } });
  if (!account) throw notFound("Account");
  if (!allowArchived && account.archivedAt) throw new FinanceError(400, "ACCOUNT_ARCHIVED", "Archived accounts cannot receive new transactions.");
  if (transactionDate < account.openingDate) throw new FinanceError(400, "BEFORE_ACCOUNT_OPENING", "Transaction date cannot be before the account opening date.");
  if (expectedCurrency && account.currency !== expectedCurrency) {
    throw new FinanceError(400, "CURRENCY_MISMATCH", "Accounts must use the same currency.");
  }
  return account;
}

export async function listFinanceTransactions(userId: string, input: ListFinanceTransactions) {
  const where: Prisma.FinanceTransactionWhereInput = {
    userId,
    ...(input.from || input.to ? { transactionDate: {
      ...(input.from ? { gte: dateValue(input.from) } : {}),
      ...(input.to ? { lte: dateValue(input.to) } : {}),
    } } : {}),
    ...(input.categoryId ? { categoryId: input.categoryId } : {}),
    ...(input.type ? { type: input.type } : {}),
    ...(input.currency ? { currency: input.currency } : {}),
  };
  const and: Prisma.FinanceTransactionWhereInput[] = [];
  if (input.accountId) and.push({ OR: [{ accountId: input.accountId }, { destinationAccountId: input.accountId }] });
  if (input.q) and.push({ OR: [
    { description: { contains: input.q, mode: "insensitive" } },
    { merchant: { contains: input.q, mode: "insensitive" } },
  ] });
  if (and.length) where.AND = and;
  const [transactions, total] = await prisma.$transaction([
    prisma.financeTransaction.findMany({
      where,
      include: {
        account: { select: { id: true, name: true } },
        destinationAccount: { select: { id: true, name: true } },
        category: { select: { id: true, name: true, type: true, color: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    prisma.financeTransaction.count({ where }),
  ]);
  return {
    transactions: transactions.map((item) => presentTransaction(item)),
    pagination: { page: input.page, limit: input.limit, total, totalPages: Math.ceil(total / input.limit) },
  };
}

export async function createFinanceTransaction(userId: string, input: CreateFinanceTransaction) {
  return prisma.$transaction(async (tx) => {
    const transactionDate = dateValue(input.transactionDate);
    const account = await validateAccount(tx, userId, input.accountId, transactionDate);
    const category = await validateCategory(tx, userId, input.categoryId, input.type);
    const amountMinor = toMinorUnits(input.amount, account.currency);
    await lockAccounts(tx, userId, [account.id]);
    const created = await tx.financeTransaction.create({
      data: {
        userId, type: input.type, accountId: account.id, categoryId: category.id,
        amountMinor, currency: account.currency, transactionDate,
        description: input.description, merchant: input.merchant,
      },
      include: { account: { select: { id: true, name: true } }, category: { select: { id: true, name: true, type: true, color: true } } },
    });
    const snap = transactionSnapshot(created);
    await writeAudit(tx, userId, "TRANSACTION", created.id, "CREATE", null, snap, created.id);
    return presentTransaction(created);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function createFinanceTransfer(userId: string, input: CreateFinanceTransfer) {
  if (input.sourceAccountId === input.destinationAccountId) {
    throw new FinanceError(400, "SELF_TRANSFER", "Source and destination accounts must be different.");
  }
  return prisma.$transaction(async (tx) => {
    const date = dateValue(input.transactionDate);
    const source = await validateAccount(tx, userId, input.sourceAccountId, date);
    const destination = await validateAccount(tx, userId, input.destinationAccountId, date, source.currency);
    const amountMinor = toMinorUnits(input.amount, source.currency);
    await lockAccounts(tx, userId, [source.id, destination.id]);
    const created = await tx.financeTransaction.create({
      data: {
        userId, type: "TRANSFER", accountId: source.id, destinationAccountId: destination.id,
        categoryId: null, amountMinor, currency: source.currency,
        transactionDate: date, description: input.description,
      },
      include: {
        account: { select: { id: true, name: true } },
        destinationAccount: { select: { id: true, name: true } },
      },
    });
    const snapshot = transactionSnapshot(created);
    await writeAudit(tx, userId, "TRANSACTION", created.id, "CREATE", null, snapshot, created.id);
    return presentTransaction(created);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function updateFinanceTransaction(userId: string, transactionId: string, input: UpdateFinanceTransaction) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeTransaction.findFirst({ where: { userId, id: transactionId } });
    if (!current) throw notFound("Transaction");
    if (current.voidedAt) throw new FinanceError(409, "TRANSACTION_VOIDED", "Voided transactions cannot be edited.");
    const transactionDate = input.transactionDate ? dateValue(input.transactionDate) : current.transactionDate;
    const nextAccount = await validateAccount(
      tx, userId, input.accountId ?? current.accountId, transactionDate, current.currency,
      input.accountId === undefined,
    );
    if (current.type === "TRANSFER") throw new FinanceError(400, "USE_TRANSFER_EDIT", "Use the transfer correction endpoint for transfers.");
    const nextCategoryId = input.categoryId ?? current.categoryId;
    if (!nextCategoryId) throw new FinanceError(400, "INCOMPATIBLE_CATEGORY", "Income and expenses require a category.");
    await validateCategory(
      tx, userId, nextCategoryId, current.type as "INCOME" | "EXPENSE",
      input.categoryId === undefined && nextCategoryId === current.categoryId,
    );
    const amountMinor = input.amount === undefined ? current.amountMinor : toMinorUnits(input.amount, current.currency);
    await lockAccounts(tx, userId, [current.accountId, nextAccount.id]);
    const updated = await tx.financeTransaction.update({
      where: { userId_id: { userId, id: transactionId } },
      data: {
        accountId: nextAccount.id,
        categoryId: nextCategoryId,
        amountMinor,
        transactionDate,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.merchant !== undefined ? { merchant: input.merchant } : {}),
      },
      include: {
        account: { select: { id: true, name: true } },
        category: { select: { id: true, name: true, type: true, color: true } },
      },
    });
    await writeAudit(tx, userId, "TRANSACTION", transactionId, "UPDATE", transactionSnapshot(current), transactionSnapshot(updated), transactionId);
    return presentTransaction(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function updateFinanceTransfer(userId: string, transactionId: string, input: {
  sourceAccountId?: string; destinationAccountId?: string; amount?: string; transactionDate?: string; description?: string;
}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeTransaction.findFirst({ where: { userId, id: transactionId } });
    if (!current) throw notFound("Transfer");
    if (current.type !== "TRANSFER" || current.voidedAt || !current.destinationAccountId) {
      throw new FinanceError(409, "TRANSFER_NOT_EDITABLE", "This transfer cannot be edited.");
    }
    const date = input.transactionDate ? dateValue(input.transactionDate) : current.transactionDate;
    const source = await validateAccount(tx, userId, input.sourceAccountId ?? current.accountId, date, current.currency, input.sourceAccountId === undefined);
    const destination = await validateAccount(tx, userId, input.destinationAccountId ?? current.destinationAccountId, date, current.currency, input.destinationAccountId === undefined);
    if (source.id === destination.id) throw new FinanceError(400, "SELF_TRANSFER", "Source and destination accounts must be different.");
    const amountMinor = input.amount === undefined ? current.amountMinor : toMinorUnits(input.amount, current.currency);
    await lockAccounts(tx, userId, [current.accountId, current.destinationAccountId, source.id, destination.id]);
    const updated = await tx.financeTransaction.update({
      where: { userId_id: { userId, id: transactionId } },
      data: {
        accountId: source.id,
        destinationAccountId: destination.id,
        amountMinor,
        transactionDate: date,
        ...(input.description !== undefined ? { description: input.description } : {}),
      },
      include: {
        account: { select: { id: true, name: true } },
        destinationAccount: { select: { id: true, name: true } },
      },
    });
    await writeAudit(tx, userId, "TRANSACTION", transactionId, "UPDATE", transactionSnapshot(current), transactionSnapshot(updated), transactionId);
    return presentTransaction(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function voidFinanceTransaction(userId: string, transactionId: string) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeTransaction.findFirst({ where: { userId, id: transactionId } });
    if (!current) throw notFound("Transaction");
    if (current.voidedAt) throw new FinanceError(409, "TRANSACTION_ALREADY_VOIDED", "This transaction has already been voided.");
    await lockAccounts(tx, userId, [current.accountId, ...(current.destinationAccountId ? [current.destinationAccountId] : [])]);
    const updated = await tx.financeTransaction.update({
      where: { userId_id: { userId, id: transactionId } },
      data: { voidedAt: new Date() },
    });
    await writeAudit(tx, userId, "TRANSACTION", transactionId, "VOID", transactionSnapshot(current), transactionSnapshot(updated), transactionId);
    return presentTransaction(updated);
  }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
}

export async function getFinanceTransactionHistory(userId: string, transactionId: string) {
  const transaction = await prisma.financeTransaction.findFirst({ where: { userId, id: transactionId }, select: { id: true } });
  if (!transaction) throw notFound("Transaction");
  return {
    history: await prisma.financeAuditEntry.findMany({
      where: { userId, recordType: "TRANSACTION", recordId: transactionId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  };
}

export async function getFinanceRecordHistory(
  userId: string,
  recordType: "ACCOUNT" | "CATEGORY" | "BUDGET",
  recordId: string,
) {
  const record = recordType === "ACCOUNT"
    ? await prisma.financeAccount.findFirst({ where: { userId, id: recordId }, select: { id: true } })
    : recordType === "CATEGORY"
      ? await prisma.financeCategory.findFirst({ where: { userId, id: recordId }, select: { id: true } })
      : await prisma.financeBudget.findFirst({ where: { userId, id: recordId }, select: { id: true } });
  if (!record) throw notFound(recordType.toLowerCase());
  return {
    history: await prisma.financeAuditEntry.findMany({
      where: { userId, recordType, recordId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  };
}

function monthRange(month: string) {
  const start = dateValue(month);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  return { start, end };
}

async function getBudgetProgress(userId: string, month: string, includeArchived = false) {
  const { start, end } = monthRange(month);
  const budgets = await prisma.financeBudget.findMany({
    where: {
      userId,
      archivedAt: includeArchived ? { not: null } : null,
      startMonth: { lte: start },
      OR: [{ endMonth: null }, { endMonth: { gte: start } }],
    },
    include: { category: { select: { id: true, name: true } }, account: { select: { id: true, name: true } } },
    orderBy: [{ currency: "asc" }, { name: "asc" }],
  });
  const result = [];
  for (const budget of budgets) {
    const aggregate = await prisma.financeTransaction.aggregate({
      where: {
        userId,
        type: "EXPENSE",
        voidedAt: null,
        currency: budget.currency,
        transactionDate: { gte: start, lt: end },
        ...(budget.categoryId ? { categoryId: budget.categoryId } : {}),
        ...(budget.accountId ? { accountId: budget.accountId } : {}),
      },
      _sum: { amountMinor: true },
    });
    const actualMinor = aggregate._sum.amountMinor ?? 0n;
    result.push({
      id: budget.id, name: budget.name, currency: budget.currency,
      accountId: budget.accountId, categoryId: budget.categoryId,
      startMonth: dateOnly(budget.startMonth), endMonth: budget.endMonth ? dateOnly(budget.endMonth) : null,
      archivedAt: budget.archivedAt?.toISOString() ?? null,
      amountMinor: budget.amountMinor.toString(), amount: minorToAmount(budget.amountMinor, budget.currency),
      actualMinor: actualMinor.toString(), actual: minorToAmount(actualMinor, budget.currency),
      remainingMinor: (budget.amountMinor - actualMinor).toString(),
      remaining: minorToAmount(budget.amountMinor - actualMinor, budget.currency),
      percentageUsed: Number(actualMinor * 10_000n / budget.amountMinor) / 100,
      overBudget: actualMinor > budget.amountMinor,
      category: budget.category, account: budget.account,
    });
  }
  return result;
}

export async function listFinanceBudgets(userId: string, month: string, includeArchived = false) {
  return { budgets: await getBudgetProgress(userId, month, includeArchived) };
}

async function validateBudgetReferences(
  tx: Prisma.TransactionClient,
  userId: string,
  currency: string,
  accountId: string | null,
  categoryId: string | null,
  allowArchivedCategory = false,
) {
  if (accountId) {
    const account = await tx.financeAccount.findFirst({ where: { userId, id: accountId } });
    if (!account) throw notFound("Account");
    if (account.currency !== currency) throw new FinanceError(400, "CURRENCY_MISMATCH", "Budget and account currencies must match.");
  }
  if (categoryId) {
    const category = await tx.financeCategory.findFirst({ where: { userId, id: categoryId } });
    if (!category) throw notFound("Category");
    if (category.type !== "EXPENSE" || (!allowArchivedCategory && category.archivedAt)) throw new FinanceError(400, "INCOMPATIBLE_CATEGORY", "Budgets require an active expense category.");
  }
}

export async function createFinanceBudget(userId: string, input: CreateFinanceBudget) {
  return prisma.$transaction(async (tx) => {
    await validateBudgetReferences(tx, userId, input.currency, input.accountId, input.categoryId);
    const budget = await tx.financeBudget.create({
      data: {
        userId, name: input.name, accountId: input.accountId, categoryId: input.categoryId,
        amountMinor: toMinorUnits(input.amount, input.currency), currency: input.currency,
        startMonth: dateValue(input.startMonth), endMonth: input.endMonth ? dateValue(input.endMonth) : null,
      },
    });
    await writeAudit(tx, userId, "BUDGET", budget.id, "CREATE", null, {
      ...budget, amountMinor: budget.amountMinor.toString(),
    });
    return presentBudget(budget);
  }, { isolationLevel: "Serializable" });
}

export async function updateFinanceBudget(userId: string, budgetId: string, input: UpdateFinanceBudget) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeBudget.findFirst({ where: { userId, id: budgetId } });
    if (!current) throw notFound("Budget");
    const currency = input.currency ?? current.currency;
    const accountId = input.accountId === undefined ? current.accountId : input.accountId;
    const categoryId = input.categoryId === undefined ? current.categoryId : input.categoryId;
    const startMonth = input.startMonth ? dateValue(input.startMonth) : current.startMonth;
    const endMonth = input.endMonth === undefined ? current.endMonth : input.endMonth ? dateValue(input.endMonth) : null;
    if (endMonth && endMonth < startMonth) throw new FinanceError(400, "INVALID_BUDGET_RANGE", "Budget end month must not precede its start month.");
    await validateBudgetReferences(
      tx, userId, currency, accountId, categoryId,
      input.categoryId === undefined && categoryId === current.categoryId,
    );
    const updated = await tx.financeBudget.update({
      where: { userId_id: { userId, id: budgetId } },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        accountId, categoryId, currency,
        ...(input.amount !== undefined ? { amountMinor: toMinorUnits(input.amount, currency) } : {}),
        startMonth,
        endMonth,
      },
    });
    await writeAudit(tx, userId, "BUDGET", budgetId, "UPDATE",
      { ...current, amountMinor: current.amountMinor.toString() },
      { ...updated, amountMinor: updated.amountMinor.toString() });
    return presentBudget(updated);
  }, { isolationLevel: "Serializable" });
}

export async function archiveFinanceBudget(userId: string, budgetId: string, archived: boolean) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.financeBudget.findFirst({ where: { userId, id: budgetId } });
    if (!current) throw notFound("Budget");
    const updated = await tx.financeBudget.update({
      where: { userId_id: { userId, id: budgetId } },
      data: { archivedAt: archived ? new Date() : null },
    });
    await writeAudit(tx, userId, "BUDGET", budgetId, archived ? "ARCHIVE" : "RESTORE",
      { ...current, amountMinor: current.amountMinor.toString() },
      { ...updated, amountMinor: updated.amountMinor.toString() });
    return presentBudget(updated);
  });
}

export async function getFinanceOverview(userId: string, from: string, to: string) {
  const accounts = await getAccountBalances(userId);
  const active = accounts.filter((account) => !account.archivedAt);
  const balances = new Map<string, bigint>();
  for (const account of active) {
    balances.set(account.currency, (balances.get(account.currency) ?? 0n) + BigInt(account.currentBalanceMinor));
  }
  const transactions = await prisma.financeTransaction.findMany({
    where: {
      userId, voidedAt: null,
      transactionDate: { gte: dateValue(from), lte: dateValue(to) },
      type: { in: ["INCOME", "EXPENSE"] },
    },
    select: { type: true, amountMinor: true, currency: true },
  });
  const totals = new Map<string, { income: bigint; expense: bigint }>();
  for (const transaction of transactions) {
    const item = totals.get(transaction.currency) ?? { income: 0n, expense: 0n };
    if (transaction.type === "INCOME") item.income += transaction.amountMinor;
    else item.expense += transaction.amountMinor;
    totals.set(transaction.currency, item);
  }
  const currencies = new Set([...balances.keys(), ...totals.keys()]);
  const summary = Array.from(currencies).sort().map((currency) => {
    const total = totals.get(currency) ?? { income: 0n, expense: 0n };
    const balanceMinor = balances.get(currency) ?? 0n;
    return {
      currency,
      balanceMinor: balanceMinor.toString(),
      balance: minorToAmount(balanceMinor, currency),
      incomeMinor: total.income.toString(),
      income: minorToAmount(total.income, currency),
      expensesMinor: total.expense.toString(),
      expenses: minorToAmount(total.expense, currency),
      netMinor: (total.income - total.expense).toString(),
      net: minorToAmount(total.income - total.expense, currency),
    };
  });
  const recent = await prisma.financeTransaction.findMany({
    where: { userId, voidedAt: null },
    include: {
      account: { select: { id: true, name: true } },
      destinationAccount: { select: { id: true, name: true } },
      category: { select: { id: true, name: true, type: true, color: true } },
    },
    orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
    take: 8,
  });
  return {
    from, to, summary, accounts: active,
    recentTransactions: recent.map((item) => presentTransaction(item)),
    budgets: await getBudgetProgress(userId, `${to.slice(0, 7)}-01`),
  };
}

export async function getTransactionAudit(userId: string, transactionId: string) {
  return getFinanceTransactionHistory(userId, transactionId);
}
