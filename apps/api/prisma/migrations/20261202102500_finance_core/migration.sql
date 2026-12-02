CREATE TYPE "FinanceAccountType" AS ENUM ('CASH', 'BANK', 'SAVINGS', 'DIGITAL_WALLET', 'OTHER');
CREATE TYPE "FinanceCategoryType" AS ENUM ('INCOME', 'EXPENSE');
CREATE TYPE "FinanceTransactionType" AS ENUM ('INCOME', 'EXPENSE', 'TRANSFER');
CREATE TYPE "FinanceAuditAction" AS ENUM ('CREATE', 'UPDATE', 'VOID', 'ARCHIVE', 'RESTORE');

CREATE TABLE "FinanceAccount" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "type" "FinanceAccountType" NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "openingBalanceMinor" BIGINT NOT NULL,
  "openingDate" DATE NOT NULL,
  "description" VARCHAR(2000) NOT NULL DEFAULT '',
  "archivedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceAccount_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "FinanceAccount_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$')
);
ALTER TABLE "FinanceAccount" ADD CONSTRAINT "FinanceAccount_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FinanceAccount_userId_archivedAt_currency_name_idx"
  ON "FinanceAccount"("userId", "archivedAt", "currency", "name");

CREATE TABLE "FinanceCategory" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "name" VARCHAR(100) NOT NULL,
  "type" "FinanceCategoryType" NOT NULL,
  "description" VARCHAR(2000) NOT NULL DEFAULT '',
  "color" VARCHAR(20),
  "archivedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceCategory_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceCategory_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "FinanceCategory_userId_type_name_key" UNIQUE ("userId", "type", "name")
);
ALTER TABLE "FinanceCategory" ADD CONSTRAINT "FinanceCategory_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FinanceCategory_userId_type_archivedAt_name_idx"
  ON "FinanceCategory"("userId", "type", "archivedAt", "name");

CREATE TABLE "FinanceTransaction" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "type" "FinanceTransactionType" NOT NULL,
  "accountId" UUID NOT NULL,
  "destinationAccountId" UUID,
  "categoryId" UUID,
  "amountMinor" BIGINT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "transactionDate" DATE NOT NULL,
  "description" VARCHAR(2000) NOT NULL DEFAULT '',
  "merchant" VARCHAR(200) NOT NULL DEFAULT '',
  "voidedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceTransaction_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "FinanceTransaction_amount_check" CHECK ("amountMinor" > 0),
  CONSTRAINT "FinanceTransaction_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "FinanceTransaction_shape_check" CHECK (
    ("type" = 'TRANSFER' AND "destinationAccountId" IS NOT NULL AND "destinationAccountId" <> "accountId" AND "categoryId" IS NULL)
    OR ("type" IN ('INCOME', 'EXPENSE') AND "destinationAccountId" IS NULL AND "categoryId" IS NOT NULL)
  )
);
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_userId_accountId_fkey"
  FOREIGN KEY ("userId", "accountId") REFERENCES "FinanceAccount"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_userId_destinationAccountId_fkey"
  FOREIGN KEY ("userId", "destinationAccountId") REFERENCES "FinanceAccount"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceTransaction" ADD CONSTRAINT "FinanceTransaction_userId_categoryId_fkey"
  FOREIGN KEY ("userId", "categoryId") REFERENCES "FinanceCategory"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FinanceTransaction_userId_transactionDate_createdAt_idx"
  ON "FinanceTransaction"("userId", "transactionDate", "createdAt");
CREATE INDEX "FinanceTransaction_userId_accountId_transactionDate_idx"
  ON "FinanceTransaction"("userId", "accountId", "transactionDate");
CREATE INDEX "FinanceTransaction_userId_categoryId_transactionDate_idx"
  ON "FinanceTransaction"("userId", "categoryId", "transactionDate");
CREATE INDEX "FinanceTransaction_userId_type_transactionDate_idx"
  ON "FinanceTransaction"("userId", "type", "transactionDate");

CREATE TABLE "FinanceBudget" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "accountId" UUID,
  "categoryId" UUID,
  "name" VARCHAR(120) NOT NULL,
  "amountMinor" BIGINT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "startMonth" DATE NOT NULL,
  "endMonth" DATE,
  "archivedAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceBudget_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceBudget_userId_id_key" UNIQUE ("userId", "id"),
  CONSTRAINT "FinanceBudget_amount_check" CHECK ("amountMinor" > 0),
  CONSTRAINT "FinanceBudget_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  CONSTRAINT "FinanceBudget_month_check" CHECK (EXTRACT(DAY FROM "startMonth") = 1 AND ("endMonth" IS NULL OR (EXTRACT(DAY FROM "endMonth") = 1 AND "endMonth" >= "startMonth")))
);
ALTER TABLE "FinanceBudget" ADD CONSTRAINT "FinanceBudget_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceBudget" ADD CONSTRAINT "FinanceBudget_userId_accountId_fkey"
  FOREIGN KEY ("userId", "accountId") REFERENCES "FinanceAccount"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceBudget" ADD CONSTRAINT "FinanceBudget_userId_categoryId_fkey"
  FOREIGN KEY ("userId", "categoryId") REFERENCES "FinanceCategory"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FinanceBudget_userId_currency_startMonth_endMonth_archivedAt_idx"
  ON "FinanceBudget"("userId", "currency", "startMonth", "endMonth", "archivedAt");
CREATE INDEX "FinanceBudget_userId_categoryId_startMonth_idx"
  ON "FinanceBudget"("userId", "categoryId", "startMonth");

CREATE TABLE "FinanceAuditEntry" (
  "id" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "transactionId" UUID,
  "recordType" VARCHAR(40) NOT NULL,
  "recordId" UUID NOT NULL,
  "action" "FinanceAuditAction" NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FinanceAuditEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FinanceAuditEntry_userId_id_key" UNIQUE ("userId", "id")
);
ALTER TABLE "FinanceAuditEntry" ADD CONSTRAINT "FinanceAuditEntry_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceAuditEntry" ADD CONSTRAINT "FinanceAuditEntry_userId_transactionId_fkey"
  FOREIGN KEY ("userId", "transactionId") REFERENCES "FinanceTransaction"("userId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "FinanceAuditEntry_userId_recordType_recordId_createdAt_idx"
  ON "FinanceAuditEntry"("userId", "recordType", "recordId", "createdAt");
CREATE INDEX "FinanceAuditEntry_userId_transactionId_createdAt_idx"
  ON "FinanceAuditEntry"("userId", "transactionId", "createdAt");

CREATE FUNCTION "reject_finance_audit_mutation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Finance audit entries are immutable';
END;
$$;
CREATE TRIGGER "FinanceAuditEntry_immutable"
  BEFORE UPDATE OR DELETE ON "FinanceAuditEntry"
  FOR EACH ROW EXECUTE FUNCTION "reject_finance_audit_mutation"();

CREATE FUNCTION "reject_finance_transaction_delete"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Finance transactions must be voided, not deleted';
END;
$$;
CREATE TRIGGER "FinanceTransaction_no_delete"
  BEFORE DELETE ON "FinanceTransaction"
  FOR EACH ROW EXECUTE FUNCTION "reject_finance_transaction_delete"();

CREATE FUNCTION "validate_finance_transaction"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  source_currency CHAR(3);
  source_opening DATE;
  destination_currency CHAR(3);
  destination_opening DATE;
  category_type "FinanceCategoryType";
BEGIN
  SELECT "currency", "openingDate" INTO source_currency, source_opening
    FROM "FinanceAccount" WHERE "userId" = NEW."userId" AND "id" = NEW."accountId";
  IF source_currency IS NULL OR source_currency <> NEW."currency" OR NEW."transactionDate" < source_opening THEN
    RAISE EXCEPTION 'Finance transaction source account currency or opening date is invalid';
  END IF;
  IF NEW."type" = 'TRANSFER' THEN
    SELECT "currency", "openingDate" INTO destination_currency, destination_opening
      FROM "FinanceAccount" WHERE "userId" = NEW."userId" AND "id" = NEW."destinationAccountId";
    IF destination_currency IS NULL OR destination_currency <> source_currency OR NEW."transactionDate" < destination_opening THEN
      RAISE EXCEPTION 'Finance transfer destination currency or opening date is invalid';
    END IF;
  ELSE
    SELECT "type" INTO category_type FROM "FinanceCategory"
      WHERE "userId" = NEW."userId" AND "id" = NEW."categoryId";
    IF category_type IS NULL OR category_type::TEXT <> NEW."type"::TEXT THEN
      RAISE EXCEPTION 'Finance transaction category type is invalid';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "FinanceTransaction_validate"
  BEFORE INSERT OR UPDATE ON "FinanceTransaction"
  FOR EACH ROW EXECUTE FUNCTION "validate_finance_transaction"();

CREATE FUNCTION "validate_finance_budget"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  account_currency CHAR(3);
  category_type "FinanceCategoryType";
BEGIN
  IF NEW."accountId" IS NOT NULL THEN
    SELECT "currency" INTO account_currency FROM "FinanceAccount"
      WHERE "userId" = NEW."userId" AND "id" = NEW."accountId";
    IF account_currency IS NULL OR account_currency <> NEW."currency" THEN
      RAISE EXCEPTION 'Finance budget account currency is invalid';
    END IF;
  END IF;
  IF NEW."categoryId" IS NOT NULL THEN
    SELECT "type" INTO category_type FROM "FinanceCategory"
      WHERE "userId" = NEW."userId" AND "id" = NEW."categoryId";
    IF category_type IS NULL OR category_type <> 'EXPENSE' THEN
      RAISE EXCEPTION 'Finance budget category must be an expense category';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "FinanceBudget_validate"
  BEFORE INSERT OR UPDATE ON "FinanceBudget"
  FOR EACH ROW EXECUTE FUNCTION "validate_finance_budget"();

CREATE FUNCTION "prevent_finance_account_currency_reinterpretation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."currency" <> OLD."currency" AND (
    EXISTS (SELECT 1 FROM "FinanceTransaction" WHERE "userId" = OLD."userId" AND ("accountId" = OLD."id" OR "destinationAccountId" = OLD."id"))
    OR EXISTS (SELECT 1 FROM "FinanceBudget" WHERE "userId" = OLD."userId" AND "accountId" = OLD."id")
  ) THEN
    RAISE EXCEPTION 'Account currency cannot change after financial records exist';
  END IF;
  IF NEW."openingDate" <> OLD."openingDate" AND EXISTS (
    SELECT 1 FROM "FinanceTransaction"
    WHERE "userId" = OLD."userId"
      AND ("accountId" = OLD."id" OR "destinationAccountId" = OLD."id")
      AND "transactionDate" < NEW."openingDate"
  ) THEN
    RAISE EXCEPTION 'Account opening date cannot move past financial transactions';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER "FinanceAccount_financial_interpretation_integrity"
  BEFORE UPDATE OF "currency", "openingDate" ON "FinanceAccount"
  FOR EACH ROW EXECUTE FUNCTION "prevent_finance_account_currency_reinterpretation"();
