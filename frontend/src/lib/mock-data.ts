import type {
  Customer,
  DashboardSummary,
  LedgerEntry,
  Product,
} from "@/types/domain";

export const MOCK_PRODUCTS: Product[] = [
  {
    id: "prod-1",
    name: "Soybean Oil (2L Bottle)",
    sku: "OIL-2L-001",
    barcode: "8941100512011",
    unit_price: 350,
    stock_qty: 4,
    low_stock_threshold: 8,
    version: 3,
  },
  {
    id: "prod-2",
    name: "Miniket Rice (5kg Pack)",
    sku: "RICE-5K-002",
    barcode: "8941100512028",
    unit_price: 390,
    stock_qty: 18,
    low_stock_threshold: 10,
    version: 5,
  },
  {
    id: "prod-3",
    name: "Masoor Dal (1kg)",
    sku: "DAL-1K-003",
    barcode: "8941100512035",
    unit_price: 135,
    stock_qty: 3,
    low_stock_threshold: 6,
    version: 2,
  },
  {
    id: "prod-4",
    name: "UHT Full Cream Milk (1L)",
    sku: "MILK-1L-004",
    barcode: "8941100512042",
    unit_price: 110,
    stock_qty: 2,
    low_stock_threshold: 10,
    version: 7,
  },
  {
    id: "prod-5",
    name: "Refined Sugar (1kg)",
    sku: "SUG-1K-005",
    barcode: "8941100512059",
    unit_price: 125,
    stock_qty: 22,
    low_stock_threshold: 8,
    version: 1,
  },
];

export const MOCK_CUSTOMERS: Customer[] = [
  {
    id: "cust-1",
    name: "Rahim Uddin",
    phone: "01711-234567",
    credit_limit: 5000,
    current_due: 2450,
    last_payment_at: "2026-11-18T14:20:00Z",
  },
  {
    id: "cust-2",
    name: "Karim Enterprise",
    phone: "01819-876543",
    credit_limit: 12000,
    current_due: 6800,
    last_payment_at: "2026-12-19T11:05:00Z",
  },
  {
    id: "cust-3",
    name: "Nasrin Akter",
    phone: "01912-345678",
    credit_limit: 3000,
    current_due: 920,
    last_payment_at: "2026-11-10T09:30:00Z",
  },
  {
    id: "cust-4",
    name: "Tanvir Hossain",
    phone: "01670-112233",
    credit_limit: 4000,
    current_due: 0,
    last_payment_at: "2026-12-23T18:10:00Z",
  },
];

export const MOCK_LEDGER_ENTRIES: LedgerEntry[] = [
  {
    id: "led-1",
    customer_id: "cust-1",
    sale_id: "sale-101",
    entry_type: "CREDIT_ADDED",
    amount: 1450,
    note: "2L Soybean Oil x2, 5kg Rice x1, Dal x1",
    created_at: "2026-12-22T16:40:00Z",
  },
  {
    id: "led-2",
    customer_id: "cust-1",
    sale_id: "sale-094",
    entry_type: "CREDIT_ADDED",
    amount: 1500,
    note: "Monthly grocery restock",
    created_at: "2026-12-08T10:15:00Z",
  },
  {
    id: "led-3",
    customer_id: "cust-1",
    entry_type: "REPAYMENT",
    amount: 500,
    note: "Partial cash payment",
    created_at: "2026-11-18T14:20:00Z",
  },
];

export const MOCK_SUMMARY: DashboardSummary = {
  today_sales_bdt: 8420,
  today_cash_bdt: 5620,
  total_receivable_bdt: MOCK_CUSTOMERS.reduce((sum, c) => sum + c.current_due, 0),
  low_stock_count: MOCK_PRODUCTS.filter(
    (p) => p.stock_qty <= p.low_stock_threshold
  ).length,
  overdue_customers_count: MOCK_CUSTOMERS.filter((c) => c.current_due > 0).length,
};