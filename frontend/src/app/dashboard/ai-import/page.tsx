"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useDemoStore } from "@/lib/demo-store";

interface DraftRow {
  id: string;
  customer_name: string;
  items_summary: string;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
  confidence: "high" | "medium" | "low";
}

const SAMPLE_NOTE = `Rahim Uddin - 2L Soybean oil x2 = 700, paid 300, baki 400.
Nasrin Akter - Masoor dal 2kg 270, full baki.
Tanvir Hossain - Sugar 1kg 125, cash paid.
Salma Begum - Miniket rice 5kg 390, paid 200? maybe 190 baki`;

const DEMO_PARSED: Omit<DraftRow, "id">[] = [
  {
    customer_name: "Rahim Uddin",
    items_summary: "2L Soybean oil x2",
    total_amount: 700,
    paid_amount: 300,
    due_amount: 400,
    confidence: "high",
  },
  {
    customer_name: "Nasrin Akter",
    items_summary: "Masoor dal 2kg",
    total_amount: 270,
    paid_amount: 0,
    due_amount: 270,
    confidence: "high",
  },
  {
    customer_name: "Tanvir Hossain",
    items_summary: "Sugar 1kg",
    total_amount: 125,
    paid_amount: 125,
    due_amount: 0,
    confidence: "high",
  },
  {
    customer_name: "Salma Begum",
    items_summary: "Miniket rice 5kg",
    total_amount: 390,
    paid_amount: 200,
    due_amount: 190,
    confidence: "low",
  },
];

const CONFIDENCE_STYLE: Record<DraftRow["confidence"], string> = {
  high: "bg-emerald-100 text-emerald-800",
  medium: "bg-amber-100 text-amber-800",
  low: "bg-rose-100 text-rose-800",
};

export default function AiImportPage() {
  const { importLedgerDrafts } = useDemoStore();
  const [note, setNote] = useState("");
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedSummary, setSavedSummary] = useState<string | null>(null);

  const hasMathMismatch = drafts.some(
    (r) => Math.abs(Math.max(0, r.total_amount - r.paid_amount) - r.due_amount) > 0.01
  );

  async function handleParseWithGemini() {
    if (!note.trim()) {
      setError("Paste or type a shop note first.");
      return;
    }
    setLoading(true);
    setError(null);
    setSavedSummary(null);

    try {
      const res = await fetch("/api/ai/parse-khata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textNote: note }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? `Parse failed (HTTP ${res.status}).`);
        return;
      }

      const stamp = Date.now();
      setDrafts(
        (data.entries as Omit<DraftRow, "id">[]).map((entry, idx) => ({
          ...entry,
          id: `draft-${stamp}-${idx}`,
        }))
      );
    } catch {
      setError("Network error while calling /api/ai/parse-khata.");
    } finally {
      setLoading(false);
    }
  }

  function handleDemoParse() {
    setError(null);
    setSavedSummary(null);
    const stamp = Date.now();
    setNote(SAMPLE_NOTE);
    setDrafts(
      DEMO_PARSED.map((entry, idx) => ({
        ...entry,
        id: `demo-${stamp}-${idx}`,
      }))
    );
  }

  function updateRow<K extends keyof DraftRow>(
    id: string,
    field: K,
    value: DraftRow[K]
  ) {
    setDrafts((prev) =>
      prev.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  }

  function fixMath(id: string) {
    setDrafts((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              due_amount: Math.max(0, row.total_amount - row.paid_amount),
            }
          : row
      )
    );
  }

  function removeRow(id: string) {
    setDrafts((prev) => prev.filter((row) => row.id !== id));
  }

  function handleApproveSave() {
    if (drafts.length === 0 || hasMathMismatch) return;
    const result = importLedgerDrafts(drafts);
    setDrafts([]);
    setSavedSummary(
      `Saved ${result.savedCount} credit ledger ${
        result.savedCount === 1 ? "entry" : "entries"
      }${
        result.newCustomers > 0
          ? ` (created ${result.newCustomers} new customer)`
          : ""
      }${
        result.skippedCashCount > 0
          ? ` · skipped ${result.skippedCashCount} cash-only row(s)`
          : ""
      }.`
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">AI Memo Scan</h1>
        <p className="text-sm text-slate-500">
          Turn Bangla, Banglish, or English notes into structured draft rows.
          Nothing is saved until you verify and approve.
        </p>
      </div>

      {/* Input Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="khata-note"
            className="text-sm font-semibold text-slate-800"
          >
            Paste rough shop note
          </label>
          <button
            type="button"
            onClick={() => setNote(SAMPLE_NOTE)}
            className="text-xs font-medium text-emerald-700 hover:underline"
          >
            Load sample note
          </button>
        </div>

        <textarea
          id="khata-note"
          rows={5}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Example: Rahim bhai 2kg dal 270, paid 100 baki 170..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none"
        />

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={handleParseWithGemini}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {loading ? "Parsing..." : "Parse with Gemini"}
          </button>
          <button
            type="button"
            onClick={handleDemoParse}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <FlaskConical className="h-4 w-4 text-amber-600" />
            Demo Parse (No API Key)
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
            {error}
          </div>
        )}

        {savedSummary && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-900">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {savedSummary}
            </span>
            <Link
              href="/dashboard/khata"
              className="font-semibold underline hover:text-emerald-700"
            >
              View Baki Khata →
            </Link>
          </div>
        )}
      </section>

      {/* Editable Review Table */}
      {drafts.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-amber-50/70 px-5 py-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Review draft rows carefully — low-confidence or mismatched math
              must be confirmed before saving.
            </div>
            <button
              type="button"
              onClick={handleApproveSave}
              disabled={hasMathMismatch}
              className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              Approve &amp; Save to Baki Khata
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Customer</th>
                  <th className="px-3 py-2.5">Items</th>
                  <th className="px-3 py-2.5">Total (৳)</th>
                  <th className="px-3 py-2.5">Paid (৳)</th>
                  <th className="px-3 py-2.5">Due (৳)</th>
                  <th className="px-3 py-2.5">Confidence</th>
                  <th className="px-3 py-2.5 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drafts.map((row) => {
                  const expectedDue = Math.max(
                    0,
                    row.total_amount - row.paid_amount
                  );
                  const mismatch = Math.abs(expectedDue - row.due_amount) > 0.01;

                  return (
                    <tr
                      key={row.id}
                      className={
                        mismatch
                          ? "bg-rose-50/50"
                          : row.confidence === "low"
                          ? "bg-amber-50/30"
                          : ""
                      }
                    >
                      <td className="px-3 py-2">
                        <input
                          value={row.customer_name}
                          onChange={(e) =>
                            updateRow(row.id, "customer_name", e.target.value)
                          }
                          className="w-36 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          value={row.items_summary}
                          onChange={(e) =>
                            updateRow(row.id, "items_summary", e.target.value)
                          }
                          className="w-44 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          value={row.total_amount}
                          onChange={(e) =>
                            updateRow(
                              row.id,
                              "total_amount",
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          type="number"
                          min="0"
                          value={row.paid_amount}
                          onChange={(e) =>
                            updateRow(
                              row.id,
                              "paid_amount",
                              Math.max(0, Number(e.target.value) || 0)
                            )
                          }
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-col gap-1">
                          <input
                            type="number"
                            min="0"
                            value={row.due_amount}
                            onChange={(e) =>
                              updateRow(
                                row.id,
                                "due_amount",
                                Math.max(0, Number(e.target.value) || 0)
                              )
                            }
                            className={`w-20 rounded border px-2 py-1 text-sm ${
                              mismatch
                                ? "border-rose-400 bg-white"
                                : "border-slate-300"
                            }`}
                          />
                          {mismatch && (
                            <button
                              type="button"
                              onClick={() => fixMath(row.id)}
                              className="text-left text-[11px] font-semibold text-rose-700 underline"
                            >
                              Fix → {expectedDue}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${
                            CONFIDENCE_STYLE[row.confidence]
                          }`}
                        >
                          {row.confidence}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeRow(row.id)}
                          aria-label={`Remove ${row.customer_name}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}