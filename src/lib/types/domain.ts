export type AccountGroup = "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "COGS" | "EXPENSE";
export type NormalBalance = "DEBIT" | "CREDIT";

export type InventoryMode = "MADE_TO_ORDER" | "FINISHED_GOODS";
export type PaymentMethod = "CASH" | "TRANSFER" | "CREDIT";

export type JournalType =
  | "GENERAL"
  | "SALES"
  | "PURCHASE"
  | "CASH_RECEIPT"
  | "CASH_DISBURSEMENT"
  | "PRODUCTION"
  | "ADJUSTMENT"
  | "CLOSING"
  | "REVERSAL";

export type JournalStatus = "POSTED" | "REVERSED";
export type ExpenseKind = "OPERATIONAL" | "PRODUCTION" | "ASSET_PURCHASE" | "OWNER_DRAWING";
export type DebtStatus = "UNPAID" | "PARTIAL" | "PAID" | "VOIDED";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  businessName: string;
  businessType: string;
}

export interface BusinessProfile {
  id: string;
  ownerId: string;
  businessName: string;
  businessType: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string | null;
  taxId: string | null;
}

export interface AppSettings {
  id: string;
  ownerId: string;
  currencyCode: string;
  dateFormat: string;
  defaultTaxRate: number;
  taxEnabled: boolean;
  taxName: string;
  inventoryValuationMethod: "MOVING_WEIGHTED_AVERAGE";
  themePreference: "light" | "dark" | "system";
}

export interface Account {
  id: string;
  ownerId: string;
  categoryId: string;
  categoryName?: string;
  code: string;
  name: string;
  accountGroup: AccountGroup;
  normalBalance: NormalBalance;
  systemKey: string | null;
  isSystem: boolean;
  isActive: boolean;
  description: string;
  balance?: number;
}

export interface Unit {
  id: string;
  ownerId: string;
  name: string;
  symbol: string;
  description: string;
}

export interface UnitConversion {
  id: string;
  ownerId: string;
  fromUnitId: string;
  fromSymbol?: string;
  toUnitId: string;
  toSymbol?: string;
  multiplier: number;
}

export interface Product {
  id: string;
  ownerId: string;
  sku: string;
  name: string;
  categoryId: string | null;
  categoryName?: string | null;
  unitId: string;
  unitSymbol?: string;
  inventoryMode: InventoryMode;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  avgCost: number;
  estimatedHpp?: number;
  hasRecipe?: boolean;
  description: string;
  isActive: boolean;
}

export interface Ingredient {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  unitId: string;
  unitSymbol?: string;
  preferredSupplierId: string | null;
  supplierName?: string | null;
  currentStock: number;
  minStock: number;
  avgCost: number;
  lastPurchasePrice: number;
  inventoryValue?: number;
  isActive: boolean;
  notes: string;
}

export interface CashAccount {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  accountType: "CASH" | "BANK" | "EWALLET";
  bankName: string;
  accountNumber: string;
  ledgerAccountId: string;
  ledgerAccountCode?: string;
  ledgerAccountName?: string;
  balance?: number;
  isActive: boolean;
}

export interface JournalLineView {
  id: string;
  accountId: string;
  accountCode: string;
  accountName: string;
  accountGroup: AccountGroup;
  lineOrder: number;
  description: string;
  debit: number;
  credit: number;
}

export interface JournalEntryView {
  id: string;
  entryNumber: string;
  entryDate: string;
  journalType: JournalType;
  referenceType: string;
  referenceId: string | null;
  description: string;
  totalDebit: number;
  totalCredit: number;
  status: JournalStatus;
  reversesEntryId: string | null;
  reversedById: string | null;
  createdAt: string;
  lines: JournalLineView[];
}

export type ReportType =
  | "INCOME_STATEMENT"
  | "BALANCE_SHEET"
  | "CASH_FLOW"
  | "EQUITY_CHANGES"
  | "GENERAL_LEDGER"
  | "TRIAL_BALANCE"
  | "GENERAL_JOURNAL"
  | "SALES_REPORT"
  | "PURCHASE_REPORT"
  | "INVENTORY_REPORT"
  | "COGS_REPORT"
  | "AR_AP_REPORT";
