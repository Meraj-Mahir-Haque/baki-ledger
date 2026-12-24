export type SaleStatus = "PAID" | "PARTIAL" | "DUE";
export type LedgerEntryType = "CREDIT_ADDED" | "REPAYMENT" | "ADJUSTMENT";

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode?: string;
  unit_price: number;
  stock_qty: number;
  low_stock_threshold: number;
  version: number; // Optimistic locking version sent on checkout
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  credit_limit: number;
  current_due: number; // Derived from credit_ledger_entries
  last_payment_at?: string | null;
}

export interface LedgerEntry {
  id: string;
  customer_id: string;
  sale_id?: string | null;
  entry_type: LedgerEntryType;
  amount: number;
  note?: string;
  created_at: string;
}

export interface SaleItemInput {
  product_id: string;
  qty: number;
  expected_version: number;
}

export interface DashboardSummary {
  today_sales_bdt: number;
  today_cash_bdt: number;
  total_receivable_bdt: number;
  low_stock_count: number;
  overdue_customers_count: number;
}