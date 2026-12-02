import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import app from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";
import { createSessionToken, hashSessionToken, sessionCookieName, sessionLifetimeMs } from "../src/lib/session-token.js";

async function createTestUser(): Promise<{ id: string; cookie: string }> {
  const user = await prisma.user.create({
    data: { email: `finance-${randomUUID()}@example.test`, passwordHash: "test" },
    select: { id: true },
  });
  const token = createSessionToken();
  await prisma.session.create({
    data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt: new Date(Date.now() + sessionLifetimeMs) },
  });
  return { id: user.id, cookie: `${sessionCookieName}=${token}` };
}

test("finance accounts, ledger precision, transfers, budgets, audit, and ownership", async () => {
  const server: Server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const userA = await createTestUser();
  const userB = await createTestUser();
  const today = new Date().toISOString().slice(0, 10);
  const month = `${today.slice(0, 7)}-01`;

  const send = (path: string, cookie: string, method = "GET", body?: unknown) => {
    const headers: Record<string, string> = { origin: env.WEB_ORIGIN, cookie };
    if (body !== undefined) headers["content-type"] = "application/json";
    return fetch(`${baseUrl}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  };
  const accountPayload = (name: string, currency: string, openingBalance: string) => ({
    name,
    type: "BANK",
    currency,
    openingBalance,
    openingDate: today,
    description: "",
  });

  try {
    const accountResponse = await send("/finance/accounts", userA.cookie, "POST", accountPayload("Daily", "USD", "100.00"));
    assert.equal(accountResponse.status, 201);
    const account = (await accountResponse.json()).account;
    assert.equal(account.currentBalanceMinor, "10000");
    const updatedAccountResponse = await send(`/finance/accounts/${account.id}`, userA.cookie, "PATCH", {
      name: "Primary bank",
      description: "Daily spending account",
    });
    assert.equal(updatedAccountResponse.status, 200);
    assert.equal((await updatedAccountResponse.json()).account.name, "Primary bank");
    const savingsResponse = await send("/finance/accounts", userA.cookie, "POST", accountPayload("Savings", "USD", "0.00"));
    assert.equal(savingsResponse.status, 201);
    const savings = (await savingsResponse.json()).account;
    const euroResponse = await send("/finance/accounts", userA.cookie, "POST", accountPayload("Euro account", "EUR", "25.00"));
    assert.equal(euroResponse.status, 201);
    const euro = (await euroResponse.json()).account;

    const expenseCategoryResponse = await send("/finance/categories", userA.cookie, "POST", {
      name: "Food", type: "EXPENSE", description: "", color: "#B89B70",
    });
    assert.equal(expenseCategoryResponse.status, 201);
    const expenseCategory = (await expenseCategoryResponse.json()).category;
    const incomeCategoryResponse = await send("/finance/categories", userA.cookie, "POST", {
      name: "Salary", type: "INCOME", description: "", color: null,
    });
    const incomeCategory = (await incomeCategoryResponse.json()).category;

    const expenseResponse = await send("/finance/transactions", userA.cookie, "POST", {
      type: "EXPENSE", accountId: account.id, categoryId: expenseCategory.id,
      amount: "12.35", transactionDate: today, description: "Lunch", merchant: "Cafe",
    });
    assert.equal(expenseResponse.status, 201);
    const expense = (await expenseResponse.json()).transaction;
    assert.equal(expense.amountMinor, "1235");

    const incomeResponse = await send("/finance/transactions", userA.cookie, "POST", {
      type: "INCOME", accountId: account.id, categoryId: incomeCategory.id,
      amount: "5.20", transactionDate: today, description: "Pay", merchant: "Employer",
    });
    assert.equal(incomeResponse.status, 201);
    const income = (await incomeResponse.json()).transaction;

    assert.equal((await send("/finance/transactions", userA.cookie, "POST", {
      type: "EXPENSE", accountId: account.id, categoryId: incomeCategory.id,
      amount: "1.00", transactionDate: today,
    })).status, 400);
    assert.equal((await send("/finance/transactions", userA.cookie, "POST", {
      type: "EXPENSE", accountId: account.id, categoryId: expenseCategory.id,
      amount: "1.001", transactionDate: today,
    })).status, 400);

    assert.equal((await send("/finance/transfers", userA.cookie, "POST", {
      sourceAccountId: account.id, destinationAccountId: account.id,
      amount: "1.00", transactionDate: today,
    })).status, 400);
    assert.equal((await send("/finance/transfers", userA.cookie, "POST", {
      sourceAccountId: account.id, destinationAccountId: euro.id,
      amount: "1.00", transactionDate: today,
    })).status, 400);
    const transferResponse = await send("/finance/transfers", userA.cookie, "POST", {
      sourceAccountId: account.id, destinationAccountId: savings.id,
      amount: "10.00", transactionDate: today, description: "Move to savings",
    });
    assert.equal(transferResponse.status, 201);
    const transfer = (await transferResponse.json()).transfer;

    assert.equal((await send(`/finance/accounts/${account.id}`, userB.cookie)).status, 404);
    assert.equal((await send(`/finance/transactions/${expense.id}/history`, userB.cookie)).status, 404);

    const corrected = await send(`/finance/transactions/${expense.id}`, userA.cookie, "PATCH", { amount: "9.99" });
    assert.equal(corrected.status, 200);
    const editedTransfer = await send(`/finance/transfers/${transfer.id}`, userA.cookie, "PATCH", { amount: "11.00" });
    assert.equal(editedTransfer.status, 200);
    const balanceResponse = await send("/finance/accounts", userA.cookie);
    assert.equal(balanceResponse.status, 200);
    const balances = (await balanceResponse.json()).accounts;
    assert.equal(balances.find((item: { id: string }) => item.id === account.id).currentBalance, "84.21");
    assert.equal(balances.find((item: { id: string }) => item.id === savings.id).currentBalance, "11.00");

    const budgetResponse = await send("/finance/budgets", userA.cookie, "POST", {
      name: "Food budget", accountId: null, categoryId: expenseCategory.id,
      amount: "20.00", currency: "USD", startMonth: month, endMonth: null,
    });
    assert.equal(budgetResponse.status, 201);
    const budgetList = await send(`/finance/budgets?month=${month}`, userA.cookie);
    const budget = (await budgetList.json()).budgets[0];
    assert.equal(budget.actual, "9.99");
    assert.equal(budget.remaining, "10.01");
    assert.equal(budget.overBudget, false);

    const auditResponse = await send(`/finance/transactions/${expense.id}/history`, userA.cookie);
    const audit = (await auditResponse.json()).history;
    assert.deepEqual(audit.map((item: { action: string }) => item.action), ["CREATE", "UPDATE"]);

    assert.equal((await send(`/finance/transactions/${income.id}`, userA.cookie, "DELETE")).status, 200);
    assert.equal((await send(`/finance/accounts/${account.id}/archive`, userA.cookie, "PATCH", { archived: true })).status, 200);
    const activeAccounts = await (await send("/finance/accounts", userA.cookie)).json();
    assert.equal(activeAccounts.accounts.some((item: { id: string }) => item.id === account.id), false);
    const allAccounts = await (await send("/finance/accounts?archived=true", userA.cookie)).json();
    assert.equal(allAccounts.accounts.some((item: { id: string; archivedAt: string | null }) => item.id === account.id && item.archivedAt), true);
    assert.equal((await send(`/finance/accounts/${account.id}/archive`, userA.cookie, "PATCH", { archived: false })).status, 200);
    const overviewResponse = await send(`/finance/overview?from=${today}&to=${today}`, userA.cookie);
    const overview = await overviewResponse.json();
    assert.equal(overview.summary.find((item: { currency: string }) => item.currency === "EUR").balance, "25.00");
    assert.equal(overview.summary.find((item: { currency: string }) => item.currency === "USD").income, "0.00");
    assert.equal(overview.summary.find((item: { currency: string }) => item.currency === "USD").expenses, "9.99");
  } finally {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`ALTER TABLE "FinanceAuditEntry" DISABLE TRIGGER "FinanceAuditEntry_immutable"`;
      await tx.$executeRaw`ALTER TABLE "FinanceTransaction" DISABLE TRIGGER "FinanceTransaction_no_delete"`;
      await tx.financeAuditEntry.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.financeTransaction.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.financeBudget.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.financeCategory.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.financeAccount.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } });
      await tx.$executeRaw`ALTER TABLE "FinanceAuditEntry" ENABLE TRIGGER "FinanceAuditEntry_immutable"`;
      await tx.$executeRaw`ALTER TABLE "FinanceTransaction" ENABLE TRIGGER "FinanceTransaction_no_delete"`;
    }).catch(() => undefined);
    await prisma.session.deleteMany({ where: { userId: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id] } } }).catch(() => undefined);
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
