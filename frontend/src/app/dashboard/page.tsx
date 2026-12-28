"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AlertTriangle, ArrowRight, RefreshCw, Sparkles } from "lucide-react";
import { apiFetch, getStoredToken } from "@/lib/api";
import { useDemoStore } from "@/lib/demo-store";
import { formatBDT, formatDate } from "@/lib/format";
import { MOCK_SUMMARY } from "@/lib/mock-data";
import type { DashboardSummary } from "@/types/domain";

function pickNumber(
  obj: Record<string, unknown>,
  keys: string[]
): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && val !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

export default function OverviewPage() {
  const { products, customers, useMocks, isLoading, apiError, refreshAll } =
    useDemoStore();

  const [summary, setSummary] = useState<DashboardSummary | null>(
    useMocks ? MOCK_SUMMARY : null
  );
  const [summaryVersion, setSummaryVersion] = useState(0);

  const lowStockItems = products.filter(
    (p) => p.stock_qty <= p.low_stock_threshold
  );
  const dueCustomers = customers
    .filter((c) => c.current_due > 0)
    .sort((a, b) => b.current_due - a.current_due);

  const computedReceivable = dueCustomers.reduce(
    (sum, c) => sum + c.current_due,
    0
  );

  useEffect(() => {
    if (useMocks) {
      setSummary(MOCK_SUMMARY);
      return;
    }
    if (isLoading || apiError || !getStoredToken()) return;

    let cancelled = false;
    apiFetch<Record<string, unknown>>("/api/v1/dashboard/summary")
      .then((raw) => {
        if (cancelled) return;
        setSummary({
          today_sales_bdt:
            pickNumber(raw, [
              "today_sales_bdt",
              "today_sales",
              "sales_today_bdt",
              "sales_today",
            ]) ?? 0,
          today_cash_bdt:
            pickNumber(raw, [
              "today_cash_bdt",
              "today_cash",
              "cash_collected_bdt",
              "cash_collected_today",
            ]) ?? 0,
          total_receivable_bdt:
            pickNumber(raw, [
              "total_receivable_bdt",
              "total_receivable",
              "total_baki_due",
              "total_due",
            ]) ?? computedReceivable,
          low_stock_count:
            pickNumber(raw, ["low_stock_count", "low_stock_items"]) ??
            lowStockItems.length,
          overdue_customers_count:
            pickNumber(raw, ["overdue_customers_count", "due_customers_count"]) ??
            dueCustomers.length,
        });
      })
      .catch(() => {
        // Keep computed store fallbacks visible if summary fails transiently.
      });

    return () => {
      cancelled = true;
    };
  }, [
    useMocks,
    isLoading,
    apiError,
    summaryVersion,
    computedReceivable,
    lowStockItems.length,
    dueCustomers.length,
  ]);

  async function handleRefresh() {
    await refreshAll();
    setSummaryVersion((v) => v + 1);
  }

  const todaySales =
    summary?.today_sales_bdt ?? (useMocks ? MOCK_SUMMARY.today_sales_bdt : 0);
  const todayCash =
    summary?.today_cash_bdt ?? (useMocks ? MOCK_SUMMARY.today_cash_bdt : 0);
  const totalReceivable = summary?.total_receivable_bdt ?? computedReceivable;
  const lowStockCount = summary?.low_stock_count ?? lowStockItems.length;

  const cards = [
    { label: "Today's Sales", value: formatBDT(todaySales) },
    { label: "Cash Collected", value: formatBDT(todayCash) },
    {
      label: "Total Baki Due",
      value: formatBDT(totalReceivable),
      accent: "text-rose-600",
    },
    {
      label: "Low-Stock Items",
      value: String(lowStockCount),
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
        <div className="flex flex-wrap gap-2">
          {!useMocks && (
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          )}
          <Link
            href="/dashboard/ai-import"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50"
          >
            <Sparkles className="h-4 w-4 text-emerald-600" />
            AI Scan Memo
          </Link>
          <Link
            href="/dashboard/pos"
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
              href="/dashboard/inventory"
              className="text-xs font-medium text-emerald-600 hover:underline"
            >
              View inventory
            </Link>
          </div>
          {lowStockItems.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">
              No products are currently below their reorder threshold.
            </p>
          ) : (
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
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Top Outstanding Dues</h2>
            <Link
              href="/dashboard/khata"
              className="text-xs font-medium text-emerald-600 hover:underline"
            >
              Open Baki Khata
            </Link>
          </div>
          {dueCustomers.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">
              All customer accounts are currently clear.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {dueCustomers.map((customer) => (
                <li
                  key={customer.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <Link
                      href={`/dashboard/khata/${customer.id}`}
                      className="font-medium hover:text-emerald-700 hover:underline"
                    >
                      {customer.name}
                    </Link>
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
          )}
        </section>
      </div>
    </div>
  );
}