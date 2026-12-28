"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, Plus, Search, Wallet } from "lucide-react";
import { useDemoStore } from "@/lib/demo-store";
import { formatBDT, formatDate } from "@/lib/format";

export default function KhataPage() {
  const { customers, addCustomer, recordRepayment } = useDemoStore();
  const [search, setSearch] = useState("");
  const [dueOnly, setDueOnly] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [limit, setLimit] = useState("5000");
  const [savingCustomer, setSavingCustomer] = useState(false);

  const [repayId, setRepayId] = useState<string | null>(null);
  const [repayAmount, setRepayAmount] = useState("");
  const [repayNote, setRepayNote] = useState("");
  const [repayingId, setRepayingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const totalDue = customers.reduce((sum, c) => sum + c.current_due, 0);
  const dueCount = customers.filter((c) => c.current_due > 0).length;

  const filtered = customers
    .filter((c) => {
      const q = search.trim().toLowerCase();
      const matchesQuery =
        !q || c.name.toLowerCase().includes(q) || c.phone.includes(q);
      const matchesDue = !dueOnly || c.current_due > 0;
      return matchesQuery && matchesDue;
    })
    .sort((a, b) => b.current_due - a.current_due);

  async function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (savingCustomer) return;

    setSavingCustomer(true);
    try {
      const res = await addCustomer({
        name,
        phone,
        credit_limit: Number(limit) || 0,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setError(null);
      setName("");
      setPhone("");
      setLimit("5000");
      setShowAddForm(false);
    } finally {
      setSavingCustomer(false);
    }
  }

  async function handleQuickRepay(customerId: string) {
    if (repayingId) return;

    setRepayingId(customerId);
    try {
      const res = await recordRepayment({
        customerId,
        amount: Number(repayAmount),
        note: repayNote,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setError(null);
      setRepayId(null);
      setRepayAmount("");
      setRepayNote("");
    } finally {
      setRepayingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Baki Khata</h1>
          <p className="text-sm text-slate-500">
            Track customer credit limits, collect partial repayments, and audit
            append-only ledgers.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          <Plus className="h-4 w-4" />
          {showAddForm ? "Cancel" : "Add Customer"}
        </button>
      </div>

      {/* Totals Banner */}
      <div className="grid grid-cols-2 gap-3 sm:max-w-lg">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Receivable</p>
          <p className="mt-1 text-2xl font-bold text-rose-600">
            {formatBDT(totalDue)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            Customers With Due
          </p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{dueCount}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {error}
        </div>
      )}

      {showAddForm && (
        <form
          onSubmit={(e) => void handleAddCustomer(e)}
          className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3"
        >
          <input
            required
            placeholder="Customer name *"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            placeholder="Phone (e.g. 01711-000000) *"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min="0"
            placeholder="Credit limit (BDT)"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={savingCustomer}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-fit"
          >
            {savingCustomer ? "Saving..." : "Save Customer"}
          </button>
        </form>
      )}

      {/* Search & Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            placeholder="Search by customer name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <button
          type="button"
          onClick={() => setDueOnly((v) => !v)}
          className={`rounded-lg border px-3 py-2 text-sm font-medium ${
            dueOnly
              ? "border-rose-300 bg-rose-50 text-rose-700"
              : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          With due only
        </button>
      </div>

      {/* Customer List */}
      <div className="space-y-3">
        {filtered.map((c) => {
          const pct =
            c.credit_limit > 0
              ? Math.min(100, Math.round((c.current_due / c.credit_limit) * 100))
              : 0;
          const isOpen = repayId === c.id;
          const isRepaying = repayingId === c.id;

          return (
            <div
              key={c.id}
              className="rounded-xl border border-slate-200 bg-white p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Link
                    href={`/dashboard/khata/${c.id}`}
                    className="text-base font-semibold hover:text-emerald-700 hover:underline"
                  >
                    {c.name}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {c.phone} · Limit {formatBDT(c.credit_limit)} · Last paid{" "}
                    {c.last_payment_at
                      ? formatDate(c.last_payment_at)
                      : "Never"}
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p
                      className={`text-lg font-bold ${
                        c.current_due > 0 ? "text-rose-600" : "text-emerald-700"
                      }`}
                    >
                      {formatBDT(c.current_due)}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {c.current_due > 0 ? `${pct}% of limit` : "Clear"}
                    </p>
                  </div>

                  {c.current_due > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setRepayId(isOpen ? null : c.id);
                        setRepayAmount("");
                        setRepayNote("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Collect
                    </button>
                  )}

                  <Link
                    href={`/dashboard/khata/${c.id}`}
                    aria-label={`Open ${c.name} ledger`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Ledger
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              {isOpen && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <input
                    type="number"
                    min="1"
                    max={c.current_due}
                    placeholder={`Amount (max ${c.current_due})`}
                    value={repayAmount}
                    onChange={(e) => setRepayAmount(e.target.value)}
                    className="w-44 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    placeholder="Note (e.g. bKash / cash)"
                    value={repayNote}
                    onChange={(e) => setRepayNote(e.target.value)}
                    className="min-w-[180px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void handleQuickRepay(c.id)}
                    disabled={isRepaying}
                    className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {isRepaying ? "Saving..." : "Record Repayment"}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            No customers match that filter.
          </div>
        )}
      </div>
    </div>
  );
}