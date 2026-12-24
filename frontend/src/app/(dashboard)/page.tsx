import Link from "next/link";
import { AlertTriangle, ArrowRight, Sparkles } from "lucide-react";
import { formatBDT, formatDate } from "@/lib/format";
import {
  MOCK_CUSTOMERS,
  MOCK_PRODUCTS,
  MOCK_SUMMARY,
} from "@/lib/mock-data";

export default function OverviewPage() {
  const lowStockItems = MOCK_PRODUCTS.filter(
    (p) => p.stock_qty <= p.low_stock_threshold
  );
  const dueCustomers = MOCK_CUSTOMERS.filter((c) => c.current_due > 0).sort(
    (a, b) => b.current_due - a.current_due
  );

  const cards = [
    { label: "Today's Sales", value: formatBDT(MOCK_SUMMARY.today_sales_bdt) },
    { label: "Cash Collected", value: formatBDT(MOCK_SUMMARY.today_cash_bdt) },
    {
      label: "Total Baki Due",
      value: formatBDT(MOCK_SUMMARY.total_receivable_bdt),
      accent: "text-rose-600",
    },
    {
      label: "Low-Stock Items",
      value: String(MOCK_SUMMARY.low_stock_count),
      accent: "text-amber-600",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Shop Overview</h1>
          <p className="text-sm text-slate-500">
            Daily sales, stock alerts, and outstanding customer dues.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/ai-import"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50"
          >
            <Sparkles className="h-4 w-4 text-emerald-600" />
            AI Scan Memo
          </Link>
          <Link
            href="/pos"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
          >
            New Sale
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <p className="text-xs font-medium text-slate-500">{card.label}</p>
            <p
              className={`mt-2 text-2xl font-bold ${
                card.accent ?? "text-slate-900"
              }`}
            >
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Two-Column Action Panels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Low-Stock Watchlist
            </h2>
            <Link
              href="/inventory"
              className="text-xs font-medium text-emerald-600 hover:underline"
            >
              View inventory
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {lowStockItems.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    SKU: {item.sku} · v{item.version}
                  </p>
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  {item.stock_qty} left
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Top Outstanding Dues</h2>
            <Link
              href="/khata"
              className="text-xs font-medium text-emerald-600 hover:underline"
            >
              Open Baki Khata
            </Link>
          </div>
          <ul className="divide-y divide-slate-100">
            {dueCustomers.map((customer) => (
              <li
                key={customer.id}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{customer.name}</p>
                  <p className="text-xs text-slate-500">
                    {customer.phone} · Last paid{" "}
                    {customer.last_payment_at
                      ? formatDate(customer.last_payment_at)
                      : "Never"}
                  </p>
                </div>
                <span className="font-semibold text-rose-600">
                  {formatBDT(customer.current_due)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}