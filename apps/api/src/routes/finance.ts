import { Router, type Request, type RequestHandler, type Response } from "express";
import { requireAuthentication } from "../middleware/authenticate.js";
import {
  archiveFinanceAccount,
  archiveFinanceBudget,
  archiveFinanceCategory,
  createFinanceAccount,
  createFinanceBudget,
  createFinanceCategory,
  createFinanceTransaction,
  createFinanceTransfer,
  FinanceError,
  getFinanceAccount,
  getFinanceOverview,
  getFinanceRecordHistory,
  getFinanceTransactionHistory,
  listFinanceAccounts,
  listFinanceBudgets,
  listFinanceCategories,
  listFinanceTransactions,
  updateFinanceAccount,
  updateFinanceBudget,
  updateFinanceCategory,
  updateFinanceTransaction,
  updateFinanceTransfer,
  voidFinanceTransaction,
} from "../services/finance.js";
import {
  createFinanceAccountSchema,
  createFinanceBudgetSchema,
  createFinanceCategorySchema,
  createFinanceTransactionSchema,
  createFinanceTransferSchema,
  financeArchiveSchema,
  financeBudgetQuerySchema,
  financeHistoryQuerySchema,
  financeIdSchema,
  financeOverviewQuerySchema,
  listFinanceTransactionsSchema,
  updateFinanceAccountSchema,
  updateFinanceBudgetSchema,
  updateFinanceCategorySchema,
  updateFinanceTransactionSchema,
  updateFinanceTransferSchema,
} from "../schemas/finance.js";

const financeRouter = Router();
financeRouter.use(requireAuthentication);

function getUserId(request: Request) {
  if (!request.auth) throw new Error("Authentication middleware did not set a user context.");
  return request.auth.userId;
}

function invalid(response: Response) {
  response.status(400).json({
    error: { code: "INVALID_REQUEST", message: "The request payload or query is invalid." },
  });
}

function withFinanceErrors(handler: (request: Request, response: Response) => Promise<void>): RequestHandler {
  return async (request, response, next) => {
    try {
      await handler(request, response);
    } catch (error) {
      if (error instanceof FinanceError) {
        response.status(error.status).json({ error: { code: error.code, message: error.message } });
        return;
      }
      if (error instanceof Error && "code" in error && error.code === "P2002") {
        response.status(409).json({ error: { code: "FINANCE_CONFLICT", message: "A conflicting finance record already exists." } });
        return;
      }
      next(error);
    }
  };
}

function parseId(value: unknown) {
  return financeIdSchema.safeParse(value);
}

financeRouter.get("/overview", withFinanceErrors(async (request, response) => {
  const parsed = financeOverviewQuerySchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.json(await getFinanceOverview(getUserId(request), parsed.data.from, parsed.data.to));
}));

financeRouter.get("/accounts", withFinanceErrors(async (request, response) => {
  const archived = request.query.archived === "true";
  if (request.query.archived !== undefined && request.query.archived !== "true" && request.query.archived !== "false") return invalid(response);
  response.json(await listFinanceAccounts(getUserId(request), archived));
}));

financeRouter.post("/accounts", withFinanceErrors(async (request, response) => {
  const parsed = createFinanceAccountSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ account: await createFinanceAccount(getUserId(request), parsed.data) });
}));

financeRouter.get("/accounts/:accountId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.accountId);
  if (!id.success) return invalid(response);
  response.json(await getFinanceAccount(getUserId(request), id.data));
}));

financeRouter.patch("/accounts/:accountId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.accountId);
  const parsed = updateFinanceAccountSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ account: await updateFinanceAccount(getUserId(request), id.data, parsed.data) });
}));

financeRouter.patch("/accounts/:accountId/archive", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.accountId);
  const parsed = financeArchiveSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ account: await archiveFinanceAccount(getUserId(request), id.data, parsed.data.archived) });
}));

financeRouter.get("/categories", withFinanceErrors(async (request, response) => {
  const archived = request.query.archived === "true";
  if (request.query.archived !== undefined && request.query.archived !== "true" && request.query.archived !== "false") return invalid(response);
  response.json(await listFinanceCategories(getUserId(request), archived));
}));

financeRouter.post("/categories", withFinanceErrors(async (request, response) => {
  const parsed = createFinanceCategorySchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ category: await createFinanceCategory(getUserId(request), parsed.data) });
}));

financeRouter.patch("/categories/:categoryId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.categoryId);
  const parsed = updateFinanceCategorySchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ category: await updateFinanceCategory(getUserId(request), id.data, parsed.data) });
}));

financeRouter.patch("/categories/:categoryId/archive", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.categoryId);
  const parsed = financeArchiveSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ category: await archiveFinanceCategory(getUserId(request), id.data, parsed.data.archived) });
}));

financeRouter.get("/transactions", withFinanceErrors(async (request, response) => {
  const parsed = listFinanceTransactionsSchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.json(await listFinanceTransactions(getUserId(request), parsed.data));
}));

financeRouter.post("/transactions", withFinanceErrors(async (request, response) => {
  const parsed = createFinanceTransactionSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ transaction: await createFinanceTransaction(getUserId(request), parsed.data) });
}));

financeRouter.patch("/transactions/:transactionId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.transactionId);
  const parsed = updateFinanceTransactionSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ transaction: await updateFinanceTransaction(getUserId(request), id.data, parsed.data) });
}));

financeRouter.delete("/transactions/:transactionId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.transactionId);
  if (!id.success) return invalid(response);
  response.json({ transaction: await voidFinanceTransaction(getUserId(request), id.data) });
}));

financeRouter.get("/transactions/:transactionId/history", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.transactionId);
  const query = financeHistoryQuerySchema.safeParse(request.query);
  if (!id.success || !query.success) return invalid(response);
  const history = await getFinanceTransactionHistory(getUserId(request), id.data);
  const start = (query.data.page - 1) * query.data.limit;
  response.json({ history: history.history.slice(start, start + query.data.limit), pagination: {
    page: query.data.page, limit: query.data.limit, total: history.history.length,
    totalPages: Math.ceil(history.history.length / query.data.limit),
  } });
}));

financeRouter.get("/audit/:recordType/:recordId", withFinanceErrors(async (request, response) => {
  const recordType = typeof request.params.recordType === "string" ? request.params.recordType : "";
  const id = parseId(request.params.recordId);
  const query = financeHistoryQuerySchema.safeParse(request.query);
  if (!id.success || !query.success || !["ACCOUNT", "CATEGORY", "BUDGET"].includes(recordType)) return invalid(response);
  const result = await getFinanceRecordHistory(
    getUserId(request),
    recordType as "ACCOUNT" | "CATEGORY" | "BUDGET",
    id.data,
  );
  const start = (query.data.page - 1) * query.data.limit;
  response.json({ history: result.history.slice(start, start + query.data.limit), pagination: {
    page: query.data.page, limit: query.data.limit, total: result.history.length,
    totalPages: Math.ceil(result.history.length / query.data.limit),
  } });
}));

financeRouter.post("/transfers", withFinanceErrors(async (request, response) => {
  const parsed = createFinanceTransferSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ transfer: await createFinanceTransfer(getUserId(request), parsed.data) });
}));

financeRouter.patch("/transfers/:transactionId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.transactionId);
  const parsed = updateFinanceTransferSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ transfer: await updateFinanceTransfer(getUserId(request), id.data, parsed.data) });
}));

financeRouter.get("/budgets", withFinanceErrors(async (request, response) => {
  const parsed = financeBudgetQuerySchema.safeParse(request.query);
  if (!parsed.success) return invalid(response);
  response.json(await listFinanceBudgets(getUserId(request), parsed.data.month, parsed.data.archived));
}));

financeRouter.post("/budgets", withFinanceErrors(async (request, response) => {
  const parsed = createFinanceBudgetSchema.safeParse(request.body);
  if (!parsed.success) return invalid(response);
  response.status(201).json({ budget: await createFinanceBudget(getUserId(request), parsed.data) });
}));

financeRouter.patch("/budgets/:budgetId", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.budgetId);
  const parsed = updateFinanceBudgetSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ budget: await updateFinanceBudget(getUserId(request), id.data, parsed.data) });
}));

financeRouter.patch("/budgets/:budgetId/archive", withFinanceErrors(async (request, response) => {
  const id = parseId(request.params.budgetId);
  const parsed = financeArchiveSchema.safeParse(request.body);
  if (!id.success || !parsed.success) return invalid(response);
  response.json({ budget: await archiveFinanceBudget(getUserId(request), id.data, parsed.data.archived) });
}));

export default financeRouter;
