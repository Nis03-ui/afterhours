"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ApiError } from "@/lib/api-client";
import { useSession } from "@/features/auth/session-provider";
import { financeApi } from "./finance-api";
import type {
  FinanceAccount,
  FinanceAccountType,
  FinanceBudgetProgress,
  FinanceCategory,
  FinanceCategoryType,
  FinanceCurrency,
  FinanceOverview,
  FinanceTransaction,
} from "./types";

type Tab = "overview" | "accounts" | "transactions" | "budgets" | "categories";
const accountTypes: Array<{ value: FinanceAccountType; label: string }> = [
  { value: "CASH", label: "Cash" },
  { value: "BANK", label: "Bank" },
  { value: "SAVINGS", label: "Savings" },
  { value: "DIGITAL_WALLET", label: "Digital wallet" },
  { value: "OTHER", label: "Other" },
];
const currencies: FinanceCurrency[] = [
  "AED", "ARS", "AUD", "BDT", "BHD", "BRL", "CAD", "CHF", "CLP", "CNY",
  "COP", "CZK", "DKK", "EGP", "EUR", "GBP", "HKD", "HUF", "IDR", "ILS",
  "INR", "IQD", "JOD", "JPY", "KES", "KRW", "KWD", "LKR", "MAD", "MXN",
  "MYR", "NGN", "NOK", "NPR", "NZD", "OMR", "PEN", "PHP", "PKR", "PLN",
  "QAR", "RON", "RSD", "RUB", "SAR", "SEK", "SGD", "THB", "TRY", "TWD",
  "TZS", "UAH", "UGX", "USD", "VND", "ZAR",
];

function localDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function periodFor(mode: "this" | "last") {
  const today = new Date();
  const first = new Date(today.getFullYear(), today.getMonth() + (mode === "last" ? -1 : 0), 1);
  const last = new Date(today.getFullYear(), today.getMonth() + (mode === "last" ? 0 : 1), 0);
  return { from: localDate(first), to: localDate(last) };
}

function formatMoney(currency: string, value: string): string {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [whole = "0", fraction] = unsigned.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${currency} ${negative ? "-" : ""}${grouped}${fraction ? `.${fraction}` : ""}`;
}

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Refresh your session and try again.";
    return error.message;
  }
  return error instanceof Error ? error.message : "The finance service is unavailable. Try again.";
}

function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-white/[0.07] bg-[#1D1F23] ${className}`}>{children}</section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-xs text-white/60">{label}{children}</label>;
}

function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`project-input mt-1.5 ${props.className ?? ""}`} />;
}

function Amount({ currency, value, className = "" }: { currency: string; value: string; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{formatMoney(currency, value)}</span>;
}

async function fetchOverviewData(from: string, to: string) {
  const month = `${to.slice(0, 7)}-01`;
  return Promise.all([
    financeApi.overview(from, to),
    financeApi.accounts(false),
    financeApi.accounts(true),
    financeApi.categories(false),
    financeApi.categories(true),
    financeApi.budgets(month),
    financeApi.budgets(month, true),
  ]);
}

export function FinanceWorkspace({ userEmail }: { userEmail: string }) {
  const router = useRouter();
  const { logout } = useSession();
  const [tab, setTab] = useState<Tab>("overview");
  const [period, setPeriod] = useState<"this" | "last" | "custom">("this");
  const initialPeriod = periodFor("this");
  const [from, setFrom] = useState(initialPeriod.from);
  const [to, setTo] = useState(initialPeriod.to);
  const [overview, setOverview] = useState<FinanceOverview | null>(null);
  const [accounts, setAccounts] = useState<FinanceAccount[]>([]);
  const [archivedAccounts, setArchivedAccounts] = useState<FinanceAccount[]>([]);
  const [categories, setCategories] = useState<FinanceCategory[]>([]);
  const [archivedCategories, setArchivedCategories] = useState<FinanceCategory[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [budgets, setBudgets] = useState<FinanceBudgetProgress[]>([]);
  const [archivedBudgets, setArchivedBudgets] = useState<FinanceBudgetProgress[]>([]);
  const [selectedAccount, setSelectedAccount] = useState<FinanceAccount | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [transactionTypeFilter, setTransactionTypeFilter] = useState("");
  const [transactionCategoryFilter, setTransactionCategoryFilter] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [accountDialog, setAccountDialog] = useState<FinanceAccount | "new" | null>(null);
  const [categoryDialog, setCategoryDialog] = useState<FinanceCategory | "new" | null>(null);
  const [transactionDialog, setTransactionDialog] = useState<FinanceTransaction | "new" | null>(null);
  const [budgetDialog, setBudgetDialog] = useState<FinanceBudgetProgress | "new" | null>(null);
  const [transactionMode, setTransactionMode] = useState<"INCOME" | "EXPENSE" | "TRANSFER">("EXPENSE");
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);
  const [historyTitle, setHistoryTitle] = useState<string | null>(null);
  const [historyDetail, setHistoryDetail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetchOverviewData(from, to)
      .then(([overviewResult, accountResult, archivedAccountResult, categoryResult, archivedCategoryResult, budgetResult, archivedBudgetResult]) => {
        if (!active) return;
        setOverview(overviewResult);
        setAccounts(accountResult.accounts);
        setArchivedAccounts(archivedAccountResult.accounts.filter((account) => account.archivedAt));
        setCategories(categoryResult.categories);
        setArchivedCategories(archivedCategoryResult.categories.filter((category) => category.archivedAt));
        setBudgets(budgetResult.budgets);
        setArchivedBudgets(archivedBudgetResult.budgets);
      })
      .catch((caught: unknown) => { if (active) setError(errorText(caught)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [from, to]);
  useEffect(() => {
    let active = true;
    void financeApi.transactions({
      page, limit: 20, from, to,
      accountId: selectedAccount?.id,
      categoryId: transactionCategoryFilter || undefined,
      type: transactionTypeFilter ? transactionTypeFilter as "INCOME" | "EXPENSE" | "TRANSFER" : undefined,
      q: search.trim() || undefined,
    })
      .then((result) => {
        if (!active) return;
        setTransactions(result.transactions);
        setTotalPages(Math.max(1, result.pagination.totalPages));
      })
      .catch((caught: unknown) => { if (active) setError(errorText(caught)); });
    return () => { active = false; };
  }, [from, page, search, selectedAccount?.id, to, transactionCategoryFilter, transactionTypeFilter]);

  async function refresh() {
    setLoading(true);
    try {
      const [data, transactionResult] = await Promise.all([
        fetchOverviewData(from, to),
        financeApi.transactions({
          page, limit: 20, from, to,
          accountId: selectedAccount?.id,
          categoryId: transactionCategoryFilter || undefined,
          type: transactionTypeFilter ? transactionTypeFilter as "INCOME" | "EXPENSE" | "TRANSFER" : undefined,
          q: search.trim() || undefined,
        }),
      ]);
      const [overviewResult, accountResult, archivedAccountResult, categoryResult, archivedCategoryResult, budgetResult, archivedBudgetResult] = data;
      setOverview(overviewResult);
      setAccounts(accountResult.accounts);
      setArchivedAccounts(archivedAccountResult.accounts.filter((account) => account.archivedAt));
      setCategories(categoryResult.categories);
      setArchivedCategories(archivedCategoryResult.categories.filter((category) => category.archivedAt));
      setBudgets(budgetResult.budgets);
      setArchivedBudgets(archivedBudgetResult.budgets);
      setTransactions(transactionResult.transactions);
      setTotalPages(Math.max(1, transactionResult.pagination.totalPages));
    } finally {
      setLoading(false);
    }
  }

  async function withSave(action: () => Promise<unknown>, success: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(success);
      await refresh();
      return true;
    } catch (caught) {
      setError(errorText(caught));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function submitAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get("name") ?? ""),
      type: String(form.get("type") ?? "BANK") as FinanceAccountType,
      currency: String(form.get("currency") ?? "USD") as FinanceCurrency,
      openingBalance: String(form.get("openingBalance") ?? "0"),
      openingDate: String(form.get("openingDate") ?? localDate()),
      description: String(form.get("description") ?? ""),
    };
    const editing = accountDialog !== "new" && accountDialog;
    const ok = await withSave(
      () => editing ? financeApi.updateAccount(editing.id, input) : financeApi.createAccount(input),
      editing ? "Account updated." : "Account created.",
    );
    if (ok) setAccountDialog(null);
  }

  async function submitCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get("name") ?? ""),
      type: String(form.get("type") ?? "EXPENSE") as FinanceCategoryType,
      description: String(form.get("description") ?? ""),
      color: String(form.get("color") ?? "") || null,
    };
    const editing = categoryDialog !== "new" && categoryDialog;
    const ok = await withSave(
      () => editing ? financeApi.updateCategory(editing.id, input) : financeApi.createCategory(input),
      editing ? "Category updated." : "Category created.",
    );
    if (ok) setCategoryDialog(null);
  }

  async function submitTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const editing = transactionDialog !== "new" && transactionDialog;
    const amount = String(form.get("amount") ?? "");
    const transactionDate = String(form.get("transactionDate") ?? localDate());
    const description = String(form.get("description") ?? "");
    const ok = await withSave(async () => {
      if (transactionMode === "TRANSFER") {
        const sourceAccountId = String(form.get("sourceAccountId") ?? "");
        const destinationAccountId = String(form.get("destinationAccountId") ?? "");
        if (editing) {
          await financeApi.updateTransfer(editing.id, { sourceAccountId, destinationAccountId, amount, transactionDate, description });
        } else {
          await financeApi.createTransfer({ sourceAccountId, destinationAccountId, amount, transactionDate, description });
        }
      } else {
        const values = {
          type: transactionMode,
          accountId: String(form.get("accountId") ?? ""),
          categoryId: String(form.get("categoryId") ?? ""),
          amount,
          transactionDate,
          description,
          merchant: String(form.get("merchant") ?? ""),
        };
        if (editing) await financeApi.updateTransaction(editing.id, values);
        else await financeApi.createTransaction(values);
      }
    }, editing ? "Transaction correction saved to audit history." : "Transaction recorded.");
    if (ok) setTransactionDialog(null);
  }

  async function submitBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = {
      name: String(form.get("name") ?? ""),
      accountId: String(form.get("accountId") ?? "") || null,
      categoryId: String(form.get("categoryId") ?? "") || null,
      amount: String(form.get("amount") ?? ""),
      currency: String(form.get("currency") ?? "USD") as FinanceCurrency,
      startMonth: String(form.get("startMonth") ?? `${localDate().slice(0, 7)}-01`),
      endMonth: String(form.get("endMonth") ?? "") ? `${String(form.get("endMonth"))}-01` : null,
    };
    input.startMonth = `${input.startMonth}-01`;
    const editing = budgetDialog !== "new" && budgetDialog;
    const ok = await withSave(
      () => editing ? financeApi.updateBudget(editing.id, input) : financeApi.createBudget(input),
      editing ? "Budget updated." : "Budget created.",
    );
    if (ok) setBudgetDialog(null);
  }

  async function openTransactionHistory(transaction: FinanceTransaction) {
    try {
      const result = await financeApi.transactionHistory(transaction.id);
      setHistory(result.history);
      setHistoryTitle("Transaction audit history");
      setHistoryDetail(`${transaction.transactionDate} · ${formatMoney(transaction.currency, transaction.amount)}`);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function openRecordAudit(recordType: "ACCOUNT" | "CATEGORY" | "BUDGET", id: string, title: string) {
    try {
      const result = await financeApi.recordHistory(recordType, id);
      setHistory(result.history);
      setHistoryTitle(`${title} audit history`);
      setHistoryDetail(null);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  async function signOut() {
    try { await logout(); } finally { router.replace("/login"); }
  }

  function choosePeriod(value: "this" | "last") {
    setPeriod(value);
    const next = periodFor(value);
    setFrom(next.from);
    setTo(next.to);
    setPage(1);
  }

  function openTransaction(mode: "INCOME" | "EXPENSE" | "TRANSFER", transaction: FinanceTransaction | null = null) {
    setTransactionMode(mode);
    setTransactionDialog(transaction ?? "new");
  }

  async function voidTransaction(transaction: FinanceTransaction) {
    if (!window.confirm("Void this transaction? It will remain in the audit history and stop affecting balances.")) return;
    await withSave(() => financeApi.voidTransaction(transaction.id), "Transaction voided and preserved in history.");
  }

  async function onAccountArchive(account: FinanceAccount) {
    await withSave(() => financeApi.archiveAccount(account.id, !account.archivedAt), account.archivedAt ? "Account restored." : "Account archived.");
  }

  async function onCategoryArchive(category: FinanceCategory) {
    await withSave(() => financeApi.archiveCategory(category.id, !category.archivedAt), category.archivedAt ? "Category restored." : "Category archived.");
  }

  async function onBudgetArchive(budget: FinanceBudgetProgress) {
    await withSave(() => financeApi.archiveBudget(budget.id, true), "Budget archived.");
  }

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "overview", label: "Overview" },
    { id: "accounts", label: "Accounts" },
    { id: "transactions", label: "Transactions" },
    { id: "budgets", label: "Budgets" },
    { id: "categories", label: "Categories" },
  ];

  return (
    <main className="min-h-screen bg-[#17191D] text-[#EAE5DB]">
      <div className="mx-auto max-w-[1480px] px-4 pb-10 sm:px-7 xl:px-10">
        <header className="flex min-h-[76px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] py-4">
          <div>
            <Link href="/" className="text-[9px] uppercase tracking-[0.2em] text-white/35 hover:text-[#B89B70]">After Hours · Workspace</Link>
            <h1 className="mt-1 text-sm font-medium tracking-wide">Finance</h1>
          </div>
          <div className="flex items-center gap-4">
            <span className="max-w-[200px] truncate text-[10px] text-white/40">{userEmail}</span>
            <button type="button" onClick={() => void signOut()} className="text-[10px] text-white/45 hover:text-white/80">Sign out</button>
          </div>
        </header>

        <section className="flex flex-col justify-between gap-4 py-7 sm:flex-row sm:items-end">
          <div>
            <p className="text-[9px] uppercase tracking-[0.22em] text-[#B89B70]">Your money, considered</p>
            <h2 className="mt-1 font-serif text-3xl tracking-tight sm:text-4xl">Finance workspace</h2>
            <p className="mt-2 text-xs text-white/45">Balances remain separated by currency. No exchange rates or conversions are applied.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => { setTab("transactions"); openTransaction("INCOME"); }} className="rounded-lg border border-[#B89B70]/30 px-3 py-2 text-xs text-[#D8C6A7]">+ Income</button>
            <button type="button" onClick={() => { setTab("transactions"); openTransaction("EXPENSE"); }} className="rounded-lg bg-[#B89B70] px-3 py-2 text-xs font-medium text-[#1B1B1A]">+ Expense</button>
            <button type="button" onClick={() => { setTab("transactions"); openTransaction("TRANSFER"); }} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Transfer</button>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07]">
          <nav aria-label="Finance sections" className="flex max-w-full gap-1 overflow-x-auto">
            {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-xs ${tab === item.id ? "border-[#B89B70] text-[#D8C6A7]" : "border-transparent text-white/45 hover:text-white/75"}`}>{item.label}</button>)}
          </nav>
          <div className="flex flex-wrap items-center gap-1 pb-2 sm:pb-0">
            <button type="button" onClick={() => choosePeriod("this")} className={`rounded px-2 py-1 text-[10px] ${period === "this" ? "bg-[#B89B70]/15 text-[#D8C6A7]" : "text-white/45"}`}>This month</button>
            <button type="button" onClick={() => choosePeriod("last")} className={`rounded px-2 py-1 text-[10px] ${period === "last" ? "bg-[#B89B70]/15 text-[#D8C6A7]" : "text-white/45"}`}>Last month</button>
            <button type="button" onClick={() => setPeriod("custom")} className={`rounded px-2 py-1 text-[10px] ${period === "custom" ? "bg-[#B89B70]/15 text-[#D8C6A7]" : "text-white/45"}`}>Custom</button>
            {period === "custom" && <>
              <input aria-label="From date" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} className="project-input h-8 w-[128px] text-[10px]" />
              <input aria-label="To date" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} className="project-input h-8 w-[128px] text-[10px]" />
            </>}
          </div>
        </div>

        {error && <div className="mt-4 rounded-lg border border-[#E1B7AE]/20 bg-[#E1B7AE]/[0.05] px-4 py-3 text-xs text-[#E1B7AE]" role="alert">{error}</div>}
        {notice && <div className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.05] px-4 py-3 text-xs text-emerald-200" role="status">{notice}</div>}
        {loading ? <Panel className="mt-5 flex min-h-[260px] items-center justify-center text-xs text-white/40">Loading your finance workspace…</Panel> : (
          <div className="mt-5 space-y-4">
            {tab === "overview" && overview && <OverviewPanel overview={overview} budgets={budgets} onTransaction={(item) => void openTransactionHistory(item)} onOpenTab={setTab} />}
            {tab === "accounts" && (
              <AccountsPanel
                accounts={accounts}
                archived={archivedAccounts}
                selected={selectedAccount}
                onSelect={(account) => { setSelectedAccount(account); setPage(1); }}
                onNew={() => setAccountDialog("new")}
                onEdit={(account) => setAccountDialog(account)}
                onArchive={(account) => void onAccountArchive(account)}
                onShowHistory={(account) => { setSelectedAccount(account); setTab("transactions"); setPage(1); }}
                onAudit={(account) => void openRecordAudit("ACCOUNT", account.id, account.name)}
              />
            )}
            {tab === "transactions" && (
              <TransactionsPanel
                transactions={transactions}
                accounts={accounts}
                categories={categories}
                search={search}
                setSearch={(value) => { setSearch(value); setPage(1); }}
                typeFilter={transactionTypeFilter}
                setTypeFilter={(value) => { setTransactionTypeFilter(value); setPage(1); }}
                categoryFilter={transactionCategoryFilter}
                setCategoryFilter={(value) => { setTransactionCategoryFilter(value); setPage(1); }}
                accountFilter={selectedAccount?.id ?? ""}
                setAccountFilter={(id) => { setSelectedAccount(accounts.find((item) => item.id === id) ?? null); setPage(1); }}
                page={page}
                totalPages={totalPages}
                setPage={setPage}
                onCreate={openTransaction}
                onEdit={(item) => openTransaction(item.type === "TRANSFER" ? "TRANSFER" : item.type, item)}
                onVoid={(item) => void voidTransaction(item)}
                onHistory={(item) => void openTransactionHistory(item)}
              />
            )}
            {tab === "budgets" && <BudgetsPanel budgets={budgets} archived={archivedBudgets} accounts={accounts} categories={categories} onNew={() => setBudgetDialog("new")} onEdit={(budget) => setBudgetDialog(budget)} onArchive={(budget) => void onBudgetArchive(budget)} onRestore={(budget) => void withSave(() => financeApi.archiveBudget(budget.id, false), "Budget restored.")} onAudit={(budget) => void openRecordAudit("BUDGET", budget.id, budget.name)} />}
            {tab === "categories" && <CategoriesPanel categories={categories} archived={archivedCategories} onNew={() => setCategoryDialog("new")} onEdit={(category) => setCategoryDialog(category)} onArchive={(category) => void onCategoryArchive(category)} onAudit={(category) => void openRecordAudit("CATEGORY", category.id, category.name)} />}
          </div>
        )}

        {accountDialog && <Dialog title={accountDialog === "new" ? "Add account" : "Edit account"} onClose={() => setAccountDialog(null)}>
          <form onSubmit={(event) => void submitAccount(event)} className="space-y-3">
            <Field label="Name"><TextInput name="name" required maxLength={120} defaultValue={accountDialog === "new" ? "" : accountDialog.name} placeholder="Everyday account" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Account type"><select name="type" defaultValue={accountDialog === "new" ? "BANK" : accountDialog.type} className="project-input mt-1.5">{accountTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
              <Field label="Currency"><select name="currency" defaultValue={accountDialog === "new" ? "USD" : accountDialog.currency} className="project-input mt-1.5">{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Opening balance"><TextInput name="openingBalance" inputMode="decimal" required defaultValue={accountDialog === "new" ? "0" : accountDialog.openingBalance} /></Field>
              <Field label="Opening date"><TextInput name="openingDate" type="date" required defaultValue={accountDialog === "new" ? localDate() : accountDialog.openingDate} /></Field>
            </div>
            <Field label="Description"><TextInput name="description" maxLength={2000} defaultValue={accountDialog === "new" ? "" : accountDialog.description} /></Field>
            <DialogActions saving={saving} submitLabel={accountDialog === "new" ? "Create account" : "Save account"} onCancel={() => setAccountDialog(null)} />
          </form>
        </Dialog>}

        {categoryDialog && <Dialog title={categoryDialog === "new" ? "Add category" : "Edit category"} onClose={() => setCategoryDialog(null)}>
          <form onSubmit={(event) => void submitCategory(event)} className="space-y-3">
            <Field label="Name"><TextInput name="name" required maxLength={100} defaultValue={categoryDialog === "new" ? "" : categoryDialog.name} /></Field>
            <Field label="Type"><select name="type" disabled={categoryDialog !== "new"} defaultValue={categoryDialog === "new" ? "EXPENSE" : categoryDialog.type} className="project-input mt-1.5"><option value="EXPENSE">Expense</option><option value="INCOME">Income</option></select></Field>
            <Field label="Description"><TextInput name="description" maxLength={2000} defaultValue={categoryDialog === "new" ? "" : categoryDialog.description} /></Field>
            <Field label="Visual identifier · color"><TextInput name="color" type="color" defaultValue={categoryDialog === "new" ? "#B89B70" : categoryDialog.color ?? "#B89B70"} className="h-10 p-1" /></Field>
            <DialogActions saving={saving} submitLabel={categoryDialog === "new" ? "Create category" : "Save category"} onCancel={() => setCategoryDialog(null)} />
          </form>
        </Dialog>}

        {transactionDialog && <Dialog title={transactionDialog === "new" ? `Record ${transactionMode.toLowerCase()}` : "Correct transaction"} onClose={() => setTransactionDialog(null)} wide>
          <form onSubmit={(event) => void submitTransaction(event)} className="space-y-3">
            {transactionDialog === "new" && <div className="flex flex-wrap gap-2">{(["INCOME", "EXPENSE", "TRANSFER"] as const).map((value) => <button key={value} type="button" onClick={() => setTransactionMode(value)} className={`rounded-lg border px-3 py-2 text-[10px] ${transactionMode === value ? "border-[#B89B70]/40 bg-[#B89B70]/10 text-[#D8C6A7]" : "border-white/10 text-white/45"}`}>{value.toLowerCase()}</button>)}</div>}
            {transactionMode === "TRANSFER" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="From account"><select name="sourceAccountId" required defaultValue={transactionDialog === "new" ? "" : transactionDialog.accountId} className="project-input mt-1.5"><option value="">Choose account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></Field>
                  <Field label="To account"><select name="destinationAccountId" required defaultValue={transactionDialog === "new" ? "" : transactionDialog.destinationAccountId ?? ""} className="project-input mt-1.5"><option value="">Choose account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></Field>
                </div>
                <p className="text-[10px] text-white/40">Transfers require matching currencies and never count as income or expense.</p>
              </>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Account"><select name="accountId" required defaultValue={transactionDialog === "new" ? selectedAccount?.id ?? "" : transactionDialog.accountId} className="project-input mt-1.5"><option value="">Choose account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></Field>
                <Field label="Category"><select name="categoryId" required defaultValue={transactionDialog === "new" ? "" : transactionDialog.categoryId ?? ""} className="project-input mt-1.5"><option value="">Choose category</option>{categories.filter((item) => item.type === transactionMode).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Amount · currency inherited from account"><TextInput name="amount" required inputMode="decimal" placeholder="0.00" defaultValue={transactionDialog === "new" ? "" : transactionDialog.amount} /></Field>
              <Field label="Date"><TextInput name="transactionDate" type="date" required defaultValue={transactionDialog === "new" ? localDate() : transactionDialog.transactionDate} /></Field>
            </div>
            {transactionMode !== "TRANSFER" && <Field label="Merchant / payee"><TextInput name="merchant" maxLength={200} defaultValue={transactionDialog === "new" ? "" : transactionDialog.merchant} /></Field>}
            <Field label="Description"><TextInput name="description" maxLength={2000} defaultValue={transactionDialog === "new" ? "" : transactionDialog.description} /></Field>
            <DialogActions saving={saving} submitLabel={transactionDialog === "new" ? "Save transaction" : "Save correction"} onCancel={() => setTransactionDialog(null)} />
          </form>
        </Dialog>}

        {budgetDialog && <Dialog title={budgetDialog === "new" ? "Create monthly budget" : "Edit monthly budget"} onClose={() => setBudgetDialog(null)}>
          <form onSubmit={(event) => void submitBudget(event)} className="space-y-3">
            <Field label="Budget name"><TextInput name="name" required maxLength={120} defaultValue={budgetDialog === "new" ? "" : budgetDialog.name} placeholder="Monthly essentials" /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Currency"><select name="currency" defaultValue={budgetDialog === "new" ? "USD" : budgetDialog.currency} className="project-input mt-1.5">{currencies.map((currency) => <option key={currency}>{currency}</option>)}</select></Field>
              <Field label="Amount"><TextInput name="amount" required inputMode="decimal" defaultValue={budgetDialog === "new" ? "" : budgetDialog.amount} placeholder="500.00" /></Field>
            </div>
            <Field label="Account scope · optional"><select name="accountId" defaultValue={budgetDialog === "new" ? "" : budgetDialog.accountId ?? ""} className="project-input mt-1.5"><option value="">All accounts in this currency</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {account.currency}</option>)}</select></Field>
            <Field label="Expense category · optional"><select name="categoryId" defaultValue={budgetDialog === "new" ? "" : budgetDialog.categoryId ?? ""} className="project-input mt-1.5"><option value="">Overall spending budget</option>{categories.filter((item) => item.type === "EXPENSE").map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Start month"><TextInput name="startMonth" type="month" required defaultValue={budgetDialog === "new" ? to.slice(0, 7) : budgetDialog.startMonth.slice(0, 7)} /></Field>
              <Field label="End month · optional"><TextInput name="endMonth" type="month" defaultValue={budgetDialog === "new" ? "" : budgetDialog.endMonth?.slice(0, 7) ?? ""} /></Field>
            </div>
            <p className="text-[10px] text-white/40">Budget periods are monthly. Income and transfers are excluded.</p>
            <DialogActions saving={saving} submitLabel={budgetDialog === "new" ? "Create budget" : "Save budget"} onCancel={() => setBudgetDialog(null)} />
          </form>
        </Dialog>}

        {historyTitle && <Dialog title={historyTitle} onClose={() => { setHistoryTitle(null); setHistoryDetail(null); }} wide>
          {historyDetail && <p className="mb-3 text-xs text-white/45">{historyDetail}</p>}
          <div className="mt-4 max-h-[50vh] space-y-2 overflow-auto">
            {history.map((item, index) => <div key={String(item.id ?? index)} className="rounded-lg border border-white/[0.07] p-3"><p className="text-xs text-[#D8C6A7]">{String(item.action).toLowerCase()} · {new Date(String(item.createdAt)).toLocaleString()}</p><pre className="mt-2 overflow-auto whitespace-pre-wrap text-[10px] text-white/45">{JSON.stringify({ before: item.before, after: item.after }, null, 2)}</pre></div>)}
          </div>
        </Dialog>}
      </div>
    </main>
  );
}

function OverviewPanel({ overview, budgets, onTransaction, onOpenTab }: {
  overview: FinanceOverview;
  budgets: FinanceBudgetProgress[];
  onTransaction: (transaction: FinanceTransaction) => void;
  onOpenTab: (tab: Tab) => void;
}) {
  const cards = overview.summary.length ? overview.summary.flatMap((item) => [
    { key: `${item.currency}-balance`, label: `${item.currency} balance`, amount: item.balance, currency: item.currency, tone: "text-[#EAE5DB]" },
    { key: `${item.currency}-income`, label: `${item.currency} income`, amount: item.income, currency: item.currency, tone: "text-emerald-200" },
    { key: `${item.currency}-expense`, label: `${item.currency} expenses`, amount: item.expenses, currency: item.currency, tone: "text-[#E1B7AE]" },
    { key: `${item.currency}-net`, label: `${item.currency} net cash flow`, amount: item.net, currency: item.currency, tone: "text-[#D8C6A7]" },
  ]) : [{ key: "empty", label: "No balances", amount: "0.00", currency: "USD", tone: "text-white/45" }];
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((item) => (
          <Panel key={item.key} className="p-4"><p className="text-[10px] uppercase tracking-[0.15em] text-white/40">{item.label}</p><p className={`mt-3 font-serif text-2xl ${item.tone}`}><Amount currency={item.currency} value={item.amount} /></p></Panel>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(300px,.7fr)]">
        <Panel className="p-5">
          <div className="flex items-end justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Recent activity</p><h3 className="mt-1 font-serif text-2xl">Transactions</h3></div><button type="button" onClick={() => onOpenTab("transactions")} className="text-[10px] text-[#D8C6A7]">All transactions →</button></div>
          <TransactionRows transactions={overview.recentTransactions} onHistory={onTransaction} />
          {!overview.recentTransactions.length && <p className="py-8 text-center text-xs text-white/40">Your transactions will appear here.</p>}
        </Panel>
        <div className="space-y-4">
          <Panel className="p-5"><div className="flex items-end justify-between"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Plan thoughtfully</p><h3 className="mt-1 font-serif text-2xl">Budgets</h3></div><button type="button" onClick={() => onOpenTab("budgets")} className="text-[10px] text-[#D8C6A7]">Manage →</button></div>
            <BudgetProgressList budgets={budgets.slice(0, 5)} />
            {!budgets.length && <p className="mt-4 text-xs text-white/40">Create a monthly budget to track eligible expenses.</p>}
          </Panel>
          <Panel className="p-5"><div className="flex items-end justify-between"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Your accounts</p><h3 className="mt-1 font-serif text-2xl">Accounts</h3></div><button type="button" onClick={() => onOpenTab("accounts")} className="text-[10px] text-[#D8C6A7]">Manage →</button></div>
            <div className="mt-3 space-y-2">{overview.accounts.slice(0, 5).map((account) => <div key={account.id} className="flex justify-between gap-3 border-b border-white/[0.05] py-2 last:border-0"><span className="min-w-0 truncate text-xs text-white/65">{account.name}</span><Amount currency={account.currency} value={account.currentBalance} className="text-xs" /></div>)}
            {!overview.accounts.length && <p className="mt-4 text-xs text-white/40">Add an account to begin.</p>}</div>
          </Panel>
        </div>
      </div>
    </>
  );
}

function AccountsPanel({ accounts, archived, selected, onSelect, onNew, onEdit, onArchive, onShowHistory, onAudit }: {
  accounts: FinanceAccount[]; archived: FinanceAccount[]; selected: FinanceAccount | null;
  onSelect: (account: FinanceAccount | null) => void; onNew: () => void;
  onEdit: (account: FinanceAccount) => void; onArchive: (account: FinanceAccount) => void;
  onShowHistory: (account: FinanceAccount) => void;
  onAudit: (account: FinanceAccount) => void;
}) {
  return (
    <Panel className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Account register</p><h2 className="mt-1 font-serif text-2xl">Accounts</h2></div><button type="button" onClick={onNew} className="rounded-lg bg-[#B89B70] px-3 py-2 text-xs font-medium text-[#1B1B1A]">Add account</button></div>
      <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {accounts.map((account) => <article key={account.id} className={`rounded-xl border p-4 ${selected?.id === account.id ? "border-[#B89B70]/40 bg-[#B89B70]/[0.04]" : "border-white/[0.07] bg-black/[0.06]"}`}>
          <button type="button" onClick={() => onSelect(selected?.id === account.id ? null : account)} className="w-full text-left"><p className="text-[9px] uppercase tracking-[0.16em] text-white/40">{accountTypes.find((item) => item.value === account.type)?.label} · {account.currency}</p><h3 className="mt-2 truncate font-serif text-xl">{account.name}</h3><p className="mt-3 font-serif text-2xl"><Amount currency={account.currency} value={account.currentBalance} /></p><p className="mt-1 text-[10px] text-white/35">Opening {formatMoney(account.currency, account.openingBalance)}</p></button>
          <div className="mt-4 flex flex-wrap gap-3 border-t border-white/[0.06] pt-3"><button type="button" onClick={() => onEdit(account)} className="text-[10px] text-[#D8C6A7]">Edit</button><button type="button" onClick={() => onShowHistory(account)} className="text-[10px] text-white/50">Transaction history</button><button type="button" onClick={() => onAudit(account)} className="text-[10px] text-white/50">Audit</button><button type="button" onClick={() => onArchive(account)} className="text-[10px] text-white/50">Archive</button></div>
        </article>)}
        {!accounts.length && <div className="rounded-lg border border-dashed border-white/10 px-4 py-10 text-center text-xs text-white/40 md:col-span-2 xl:col-span-3">No accounts yet. Add one to start recording finances.</div>}
      </div>
      {selected && <div className="mt-4 rounded-lg border border-white/[0.07] p-4"><div className="flex justify-between"><h3 className="text-sm">{selected.name} · account details</h3><button type="button" onClick={() => onSelect(null)} className="text-xs text-white/40">Close</button></div><p className="mt-2 text-xs text-white/50">{selected.description || "No description"} · opened {selected.openingDate}</p><p className="mt-2 text-xs text-white/50">Archived accounts remain available in history and do not appear in active balance totals.</p></div>}
      {!!archived.length && <details className="mt-5"><summary className="cursor-pointer text-xs text-white/45">Archived accounts ({archived.length})</summary><div className="mt-3 space-y-2">{archived.map((account) => <div key={account.id} className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"><span className="text-xs text-white/55">{account.name} · {account.currency}</span><button type="button" onClick={() => onArchive(account)} className="text-[10px] text-[#D8C6A7]">Restore</button></div>)}</div></details>}
    </Panel>
  );
}

function TransactionsPanel({ transactions, accounts, categories, search, setSearch, typeFilter, setTypeFilter, categoryFilter, setCategoryFilter, accountFilter, setAccountFilter, page, totalPages, setPage, onCreate, onEdit, onVoid, onHistory }: {
  transactions: FinanceTransaction[]; accounts: FinanceAccount[]; categories: FinanceCategory[];
  search: string; setSearch: (value: string) => void; typeFilter: string; setTypeFilter: (value: string) => void;
  categoryFilter: string; setCategoryFilter: (value: string) => void;
  accountFilter: string; setAccountFilter: (value: string) => void;
  page: number; totalPages: number; setPage: (value: number | ((current: number) => number)) => void;
  onCreate: (mode: "INCOME" | "EXPENSE" | "TRANSFER") => void;
  onEdit: (transaction: FinanceTransaction) => void; onVoid: (transaction: FinanceTransaction) => void;
  onHistory: (transaction: FinanceTransaction) => void;
}) {
  return <Panel className="p-5">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Ledger</p><h2 className="mt-1 font-serif text-2xl">Transactions</h2></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => onCreate("INCOME")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Income</button><button type="button" onClick={() => onCreate("EXPENSE")} className="rounded-lg bg-[#B89B70] px-3 py-2 text-xs text-[#1B1B1A]">Expense</button><button type="button" onClick={() => onCreate("TRANSFER")} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-white/60">Transfer</button></div></div>
    <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4"><TextInput aria-label="Search transactions" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search merchant or description" className="mt-0" /><select aria-label="Filter by transaction type" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)} className="project-input"><option value="">All types</option><option value="INCOME">Income</option><option value="EXPENSE">Expense</option><option value="TRANSFER">Transfer</option></select><select aria-label="Filter by account" value={accountFilter} onChange={(event) => setAccountFilter(event.target.value)} className="project-input"><option value="">All accounts</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)} className="project-input"><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></div>
    <TransactionRows transactions={transactions} categories={categories} onHistory={onHistory} onEdit={onEdit} onVoid={onVoid} showActions />
    {!transactions.length && <p className="py-10 text-center text-xs text-white/40">No transactions match the selected date range and filters.</p>}
    <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-[10px] text-white/40"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="disabled:opacity-30">Previous</button><span>Page {page} of {totalPages}</span><button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="disabled:opacity-30">Next</button></div>
  </Panel>;
}

function TransactionRows({ transactions, categories, onHistory, onEdit, onVoid, showActions = false }: {
  transactions: FinanceTransaction[]; categories?: FinanceCategory[];
  onHistory: (transaction: FinanceTransaction) => void;
  onEdit?: (transaction: FinanceTransaction) => void;
  onVoid?: (transaction: FinanceTransaction) => void; showActions?: boolean;
}) {
  return <div className="mt-4 divide-y divide-white/[0.055]">
    {transactions.map((transaction) => {
      const sign = transaction.type === "INCOME" ? "+" : transaction.type === "EXPENSE" ? "−" : "";
      const categoryName = transaction.category?.name ?? categories?.find((item) => item.id === transaction.categoryId)?.name ?? (transaction.type === "TRANSFER" ? "Transfer" : "Uncategorized");
      return       <div key={transaction.id} className={`flex flex-wrap items-center gap-3 py-3 ${transaction.voidedAt ? "opacity-55" : ""}`}>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs ${transaction.type === "INCOME" ? "bg-emerald-400/10 text-emerald-200" : transaction.type === "EXPENSE" ? "bg-[#E1B7AE]/10 text-[#E1B7AE]" : "bg-white/[0.06] text-white/55"}`}>{transaction.type === "INCOME" ? "↑" : transaction.type === "EXPENSE" ? "↓" : "↔"}</span>
        <div className="min-w-[130px] flex-1"><p className="truncate text-xs text-white/80">{transaction.merchant || transaction.description || categoryName}{transaction.voidedAt && <span className="ml-2 text-[9px] uppercase tracking-wide text-[#E1B7AE]">Voided</span>}</p><p className="mt-1 text-[10px] text-white/38">{transaction.transactionDate} · {transaction.account?.name ?? "Account"}{transaction.type === "TRANSFER" ? ` → ${transaction.destinationAccount?.name ?? "Destination"}` : ` · ${categoryName}`}</p></div>
        <Amount currency={transaction.currency} value={`${sign}${transaction.amount}`} className={`text-xs ${transaction.type === "INCOME" ? "text-emerald-200" : transaction.type === "EXPENSE" ? "text-white/75" : "text-white/55"} ${transaction.voidedAt ? "line-through" : ""}`} />
        {showActions && <div className="flex items-center gap-3"><button type="button" onClick={() => onHistory(transaction)} className="text-[10px] text-white/40 hover:text-white">Audit</button>{onEdit && !transaction.voidedAt && <button type="button" onClick={() => onEdit(transaction)} className="text-[10px] text-[#D8C6A7]">Correct</button>}{onVoid && !transaction.voidedAt && <button type="button" onClick={() => onVoid(transaction)} className="text-[10px] text-[#E1B7AE]">Void</button>}</div>}
      </div>;
    })}
  </div>;
}

function BudgetProgressList({ budgets }: { budgets: FinanceBudgetProgress[] }) {
  return <div className="mt-4 space-y-4">{budgets.map((budget) => {
    const width = Math.max(0, Math.min(100, budget.percentageUsed));
    return <div key={budget.id}><div className="flex items-start justify-between gap-3"><div><p className="text-xs text-white/75">{budget.name}</p><p className="mt-1 text-[10px] text-white/40">{budget.category?.name ?? "Overall spending"}{budget.account ? ` · ${budget.account.name}` : ""}</p></div><p className="text-right text-[10px] text-white/55"><Amount currency={budget.currency} value={budget.actual} /> / {formatMoney(budget.currency, budget.amount)}</p></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]"><div className={`h-full rounded-full ${budget.overBudget ? "bg-[#E1B7AE]" : "bg-[#B89B70]"}`} style={{ width: `${width}%` }} /></div><p className={`mt-1 text-[10px] ${budget.overBudget ? "text-[#E1B7AE]" : "text-white/35"}`}>{budget.overBudget ? "Over budget" : `${formatMoney(budget.currency, budget.remaining)} remaining`} · {budget.percentageUsed.toFixed(1)}% used</p></div>;
  })}</div>;
}

function BudgetsPanel({ budgets, archived, accounts, categories, onNew, onEdit, onArchive, onRestore, onAudit }: {
  budgets: FinanceBudgetProgress[]; archived: FinanceBudgetProgress[]; accounts: FinanceAccount[]; categories: FinanceCategory[];
  onNew: () => void; onEdit: (budget: FinanceBudgetProgress) => void; onArchive: (budget: FinanceBudgetProgress) => void;
  onRestore: (budget: FinanceBudgetProgress) => void;
  onAudit: (budget: FinanceBudgetProgress) => void;
}) {
  return <Panel className="p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Monthly plan</p><h2 className="mt-1 font-serif text-2xl">Budgets</h2></div><button type="button" onClick={onNew} className="rounded-lg bg-[#B89B70] px-3 py-2 text-xs text-[#1B1B1A]">New budget</button></div><BudgetProgressList budgets={budgets} />{!budgets.length && <p className="py-10 text-center text-xs text-white/40">No budgets active for this month. Create an overall or category budget.</p>}<p className="mt-5 border-t border-white/[0.06] pt-3 text-[10px] text-white/35">Budgets are scoped to a currency. Eligible expenses only are counted; income and transfers are excluded.</p><div className="mt-4 grid gap-2 sm:grid-cols-2">{budgets.map((budget) => <div key={`edit-${budget.id}`} className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"><div><p className="text-xs">{budget.name}</p><p className="text-[10px] text-white/40">{budget.currency} · {budget.category?.name ?? "Overall"}</p></div><div className="flex gap-3"><button type="button" onClick={() => onEdit(budget)} className="text-[10px] text-[#D8C6A7]">Edit</button><button type="button" onClick={() => onAudit(budget)} className="text-[10px] text-white/40">Audit</button><button type="button" onClick={() => onArchive(budget)} className="text-[10px] text-white/40">Archive</button></div></div>)}</div>{!!archived.length && <details className="mt-5"><summary className="cursor-pointer text-xs text-white/45">Archived budgets ({archived.length})</summary><div className="mt-3 space-y-2">{archived.map((budget) => <div key={budget.id} className="flex items-center justify-between rounded-lg border border-white/[0.06] px-3 py-2"><span className="text-xs text-white/55">{budget.name} · {budget.currency}</span><button type="button" onClick={() => onRestore(budget)} className="text-[10px] text-[#D8C6A7]">Restore</button></div>)}</div></details>}<span className="sr-only">{accounts.length} accounts and {categories.length} categories available</span></Panel>;
}

function CategoriesPanel({ categories, archived, onNew, onEdit, onArchive, onAudit }: {
  categories: FinanceCategory[]; archived: FinanceCategory[];
  onNew: () => void; onEdit: (category: FinanceCategory) => void; onArchive: (category: FinanceCategory) => void;
  onAudit: (category: FinanceCategory) => void;
}) {
  return <Panel className="p-5"><div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] uppercase tracking-[0.18em] text-[#B89B70]">Personal labels</p><h2 className="mt-1 font-serif text-2xl">Categories</h2></div><button type="button" onClick={onNew} className="rounded-lg bg-[#B89B70] px-3 py-2 text-xs text-[#1B1B1A]">Add category</button></div><div className="mt-5 grid gap-5 md:grid-cols-2">{(["EXPENSE", "INCOME"] as const).map((type) => <section key={type}><p className="text-[9px] uppercase tracking-[0.18em] text-white/40">{type.toLowerCase()} categories</p><div className="mt-2 space-y-2">{categories.filter((item) => item.type === type).map((category) => <div key={category.id} className="flex items-center gap-3 rounded-lg border border-white/[0.06] p-3"><span className="size-2.5 rounded-full" style={{ backgroundColor: category.color ?? "#B89B70" }} /><div className="min-w-0 flex-1"><p className="truncate text-xs">{category.name}</p><p className="truncate text-[10px] text-white/40">{category.description || "No description"}</p></div><button type="button" onClick={() => onEdit(category)} className="text-[10px] text-[#D8C6A7]">Edit</button><button type="button" onClick={() => onAudit(category)} className="text-[10px] text-white/40">Audit</button><button type="button" onClick={() => onArchive(category)} className="text-[10px] text-white/40">Archive</button></div>)}</div></section>)}</div>{!categories.length && <p className="py-8 text-center text-xs text-white/40">Create personalized categories. Defaults are not automatically seeded.</p>}{!!archived.length && <details className="mt-5"><summary className="cursor-pointer text-xs text-white/45">Archived categories ({archived.length})</summary><div className="mt-3 space-y-2">{archived.map((category) => <div key={category.id} className="flex justify-between rounded-lg border border-white/[0.06] px-3 py-2"><span className="text-xs text-white/55">{category.name} · {category.type.toLowerCase()}</span><button type="button" onClick={() => onArchive(category)} className="text-[10px] text-[#D8C6A7]">Restore</button></div>)}</div></details>}</Panel>;
}

function Dialog({ children, title, onClose, wide = false }: { children: ReactNode; title: string; onClose: () => void; wide?: boolean }) {
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5"><section role="dialog" aria-modal="true" aria-label={title} className={`max-h-[92vh] w-full overflow-y-auto rounded-xl border border-white/[0.08] bg-[#1D1F23] p-5 shadow-2xl ${wide ? "max-w-2xl" : "max-w-lg"}`}><div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-serif text-2xl">{title}</h2><button type="button" onClick={onClose} className="text-xs text-white/45">Close</button></div>{children}</section></div>;
}

function DialogActions({ saving, submitLabel, onCancel }: { saving: boolean; submitLabel: string; onCancel: () => void }) {
  return <div className="flex flex-wrap gap-2 pt-2"><button disabled={saving} className="rounded-lg bg-[#B89B70] px-4 py-2 text-xs font-medium text-[#1B1B1A] disabled:opacity-50">{saving ? "Saving…" : submitLabel}</button><button type="button" onClick={onCancel} className="rounded-lg border border-white/10 px-4 py-2 text-xs text-white/55">Cancel</button></div>;
}
