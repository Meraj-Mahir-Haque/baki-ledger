"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Check, Copy, Lock, Wallet } from "lucide-react";
import { useDemoStore } from "@/lib/demo-store";
import { formatBDT, formatDate } from "@/lib/format";

export default function CustomerLedgerPage() {
  const { id } = useParams<{ id: string }>();
  const { customers, ledgerEntries, recordRepayment } = useDemoStore();

  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const customer = customers.find((c) => c.id === id);

  if (!customer) {
    return (
      <div className="space-y-4">
        <Link
          href="/dashboard/khata"
          className="inline-flex items-center gap-1.5 text-sm text-emerald-700 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Baki Khata
        </Link>
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600">
          Customer not found.
        </p>
      </div>
    );
  }

  const entries = ledgerEntries
    .filter((e) => e.customer_id === customer.id)
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

  // Reconciles mock customers whose earlier opening balances aren't seeded yet
  const ledgerNet = entries.reduce(
    (sum, e) => sum + (e.entry_type === "REPAYMENT" ? -e.amount : e.amount),
    0
  );
  const openingBalance = Math.round((customer.current_due - ledgerNet) * 100) / 100;
  const utilizationPct =
    customer.credit_limit > 0
      ? Math.min(100, Math.round((customer.current_due / customer.credit_limit) * 100))
      : 0;

  async function handleRepayment(e: React.FormEvent) {
    e.preventDefault();
    if (!customer || submitting) return;

    setSubmitting(true);
    try {
      const res = await recordRepayment({
        customerId: customer.id,
        amount: Number(amount),
        note,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setError(null);
      setAmount("");
      setNote("");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyReminder() {
    if (!customer) return;
    const message = `Assalamu Alaikum ${customer.name}, friendly reminder that your current baki balance at our store is ${formatBDT(customer.current_due)}. Please clear it at your convenience. Thank you!`;
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="space-y-5">
      <Link
        href="/dashboard/khata"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-emerald-700"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Baki Khata
      </Link>

      {/* Header Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              {customer.name}
            </h1>
            <p className="text-sm text-slate-500">
              {customer.phone} · Last paid{" "}
              {customer.last_payment_at
                ? formatDate(customer.last_payment_at)
                : "Never"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs font-medium text-slate-500">Current Due</p>
            <p
              className={`text-3xl font-bold ${
                customer.current_due > 0 ? "text-rose-600" : "text-emerald-700"
              }`}
            >
              {formatBDT(customer.current_due)}
            </p>
          </div>
        </div>

        {/* Credit Utilization Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Credit limit used ({utilizationPct}%)</span>
            <span>Limit: {formatBDT(customer.credit_limit)}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full transition-all ${
                utilizationPct >= 80 ? "bg-rose-500" : "bg-emerald-500"
              }`}
              style={{ width: `${utilizationPct}%` }}
            />
          </div>
        </div>

        {customer.current_due > 0 && (
          <button
            type="button"
            onClick={() => void handleCopyReminder()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                Reminder copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Payment Reminder
              </>
            )}
          </button>
        )}
      </div>

      {/* Record Repayment Form */}
      {customer.current_due > 0 && (
        <form
          onSubmit={(e) => void handleRepayment(e)}
          className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
        >
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Wallet className="h-4 w-4 text-emerald-600" />
            Record Partial or Full Repayment
          </h2>
          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              required
              type="number"
              min="1"
              max={customer.current_due}
              placeholder={`Amount (max ${customer.current_due})`}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Note (e.g. Partial cash / bKash TrxID)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Add Repayment Entry"}
            </button>
          </div>
        </form>
      )}

      {/* Append-Only Ledger Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold">
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            Append-Only Ledger History
          </h2>
          <span className="text-xs text-slate-500">
            Entries cannot be edited or deleted
          </span>
        </div>

        <ul className="divide-y divide-slate-100">
          {entries.map((entry) => {
            const isRepayment = entry.entry_type === "REPAYMENT";
            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-sm"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        isRepayment
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-rose-100 text-rose-800"
                      }`}
                    >
                      {entry.entry_type}
                    </span>
                    {entry.sale_id && (
                      <span className="font-mono text-xs text-slate-500">
                        {entry.sale_id}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-slate-700">{entry.note ?? "—"}</p>
                  <p className="text-xs text-slate-400">
                    {formatDate(entry.created_at)}
                  </p>
                </div>

                <span
                  className={`font-mono text-base font-bold ${
                    isRepayment ? "text-emerald-700" : "text-rose-600"
                  }`}
                >
                  {isRepayment ? "-" : "+"}
                  {formatBDT(entry.amount)}
                </span>
              </li>
            );
          })}

          {openingBalance > 0 && (
            <li className="flex items-center justify-between bg-slate-50/70 px-5 py-3 text-sm text-slate-500">
              <div>
                <p className="font-medium">Opening Balance (prior mock data)</p>
                <p className="text-xs">
                  Carried over before seeded ledger entries
                </p>
              </div>
              <span className="font-mono font-semibold">
                +{formatBDT(openingBalance)}
              </span>
            </li>
          )}

          {entries.length === 0 && openingBalance <= 0 && (
            <li className="px-5 py-8 text-center text-sm text-slate-500">
              No ledger entries yet.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}