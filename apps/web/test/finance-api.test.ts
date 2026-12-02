import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { financeApi } from "../src/features/finance/finance-api";

const originalFetch = globalThis.fetch;
const originalApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

function installResponses(responses: Response[]) {
  const requests: Array<{ url: URL; init?: RequestInit }> = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    const response = responses.shift();
    if (!response) throw new Error("Unexpected API request.");
    return response;
  };
  return requests;
}

function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

beforeEach(() => {
  process.env.NEXT_PUBLIC_API_BASE_URL = "https://api.example.test";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalApiBaseUrl === undefined) delete process.env.NEXT_PUBLIC_API_BASE_URL;
  else process.env.NEXT_PUBLIC_API_BASE_URL = originalApiBaseUrl;
});

test("Finance API sends currency amounts as decimal strings and keeps transfer endpoints distinct", async () => {
  const requests = installResponses([
    jsonResponse({ summary: [{ currency: "USD", balance: "4.20" }] }),
    jsonResponse({ accounts: [] }),
    jsonResponse({ account: {}, transactions: [] }),
    jsonResponse({ account: {} }, 201),
    jsonResponse({ account: {} }),
    jsonResponse({ categories: [] }),
    jsonResponse({ category: {} }, 201),
    jsonResponse({ category: {} }),
    jsonResponse({ transactions: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    jsonResponse({ transaction: {} }, 201),
    jsonResponse({ transaction: {} }),
    jsonResponse({ transaction: {} }),
    jsonResponse({ history: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } }),
    jsonResponse({ history: [], pagination: { page: 1, limit: 100, total: 0, totalPages: 0 } }),
    jsonResponse({ transfer: {} }, 201),
    jsonResponse({ transfer: {} }),
    jsonResponse({ budgets: [] }),
    jsonResponse({ budget: {} }, 201),
    jsonResponse({ budget: {} }),
    jsonResponse({ budget: {} }),
  ]);
  const id = "c733f92a-1633-4f2c-9a9e-4ad132c1c50a";
  await financeApi.overview("2026-12-01", "2026-12-31");
  await financeApi.accounts();
  await financeApi.account(id);
  await financeApi.createAccount({
    name: "Wallet", type: "CASH", currency: "USD", openingBalance: "10.01",
    openingDate: "2026-12-01", description: "",
  });
  await financeApi.updateAccount(id, { openingBalance: "10.02" });
  await financeApi.categories();
  await financeApi.createCategory({ name: "Groceries", type: "EXPENSE", description: "", color: null });
  await financeApi.updateCategory(id, { name: "Food" });
  await financeApi.transactions({ page: 1, limit: 20, currency: "USD", q: "coffee" });
  await financeApi.createTransaction({
    type: "EXPENSE", accountId: id, categoryId: id, amount: "12.35",
    transactionDate: "2026-12-02", description: "Lunch", merchant: "Cafe",
  });
  await financeApi.updateTransaction(id, { amount: "9.99" });
  await financeApi.voidTransaction(id);
  await financeApi.transactionHistory(id);
  await financeApi.recordHistory("ACCOUNT", id);
  await financeApi.createTransfer({
    sourceAccountId: id, destinationAccountId: id, amount: "1.00",
    transactionDate: "2026-12-02", description: "Transfer",
  });
  await financeApi.updateTransfer(id, { amount: "2.00" });
  await financeApi.budgets("2026-12-01");
  await financeApi.createBudget({
    name: "Food", accountId: null, categoryId: id, amount: "100.00",
    currency: "USD", startMonth: "2026-12-01", endMonth: null,
  });
  await financeApi.updateBudget(id, { amount: "90.00" });
  await financeApi.archiveBudget(id, true);

  assert.equal(requests.length, 20);
  assert.equal(requests[3]?.url.pathname, "/finance/accounts");
  assert.equal(JSON.parse(String(requests[3]?.init?.body)).openingBalance, "10.01");
  assert.equal(requests[14]?.url.pathname, "/finance/transfers");
  assert.equal(JSON.parse(String(requests[9]?.init?.body)).amount, "12.35");
  assert.equal(requests[15]?.url.pathname, `/finance/transfers/${id}`);
});

test("Finance API exposes server validation errors", async () => {
  globalThis.fetch = async () => Response.json({
    error: { code: "CURRENCY_MISMATCH", message: "Accounts must use the same currency." },
  }, { status: 400 });
  await assert.rejects(
    financeApi.createTransfer({
      sourceAccountId: "c733f92a-1633-4f2c-9a9e-4ad132c1c50a",
      destinationAccountId: "d733f92a-1633-4f2c-9a9e-4ad132c1c50a",
      amount: "10.00",
      transactionDate: "2026-12-02",
      description: "",
    }),
    /Accounts must use the same currency/,
  );
});
