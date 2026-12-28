"use client";

import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Zap,
} from "lucide-react";
import { useDemoStore } from "@/lib/demo-store";
import { formatBDT } from "@/lib/format";
import type { SaleItemInput } from "@/types/domain";

export default function PosPage() {
  const { products, customers, simulateConcurrentSale, completeSale } =
    useDemoStore();

  const [cart, setCart] = useState<SaleItemInput[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [paidInput, setPaidInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [error, setError] = useState<{
    status?: number;
    message: string;
  } | null>(null);
  const [receipt, setReceipt] = useState<{
    invoiceNo: string;
    dueAdded: number;
  } | null>(null);

  const total = cart.reduce((sum, item) => {
    const product = products.find((p) => p.id === item.product_id);
    return sum + (product ? product.unit_price * item.qty : 0);
  }, 0);

  const paidAmount = Math.min(Math.max(0, Number(paidInput) || 0), total);
  const dueAdded = Math.max(0, total - paidAmount);

  function addToCart(productId: string) {
    const product = products.find((p) => p.id === productId);
    if (!product || product.stock_qty <= 0) return;

    setReceipt(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.product_id === productId);
      if (existing) {
        return prev.map((i) =>
          i.product_id === productId ? { ...i, qty: i.qty + 1 } : i
        );
      }
      // Snapshot current product version for optimistic locking at checkout
      return [
        ...prev,
        { product_id: productId, qty: 1, expected_version: product.version },
      ];
    });
  }

  function removeFromCart(productId: string) {
    setCart((prev) => prev.filter((i) => i.product_id !== productId));
  }

  function syncCartVersions() {
    setCart((prev) =>
      prev.map((item) => {
        const latest = products.find((p) => p.id === item.product_id);
        return latest ? { ...item, expected_version: latest.version } : item;
      })
    );
    setError(null);
  }

  async function handleSimulateConcurrentSale() {
    if (cart.length === 0) return;
    setSimulating(true);
    try {
      const res = await simulateConcurrentSale(cart[0].product_id);
      if (!res.ok) {
        setReceipt(null);
        setError({ message: res.message });
      }
    } finally {
      setSimulating(false);
    }
  }

  async function handleCheckout() {
    setSubmitting(true);
    try {
      const res = await completeSale({
        items: cart,
        customerId: customerId || undefined,
        paidAmount,
      });

      if (!res.ok) {
        setReceipt(null);
        setError({ status: res.status, message: res.message });
        return;
      }

      setError(null);
      setReceipt({ invoiceNo: res.invoiceNo, dueAdded: res.dueAdded });
      setCart([]);
      setPaidInput("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">POS Sale</h1>
        <p className="text-sm text-slate-500">
          Split cash/baki checkout with optimistic-locking conflict detection.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        {/* Product Grid */}
        <section className="lg:col-span-3 space-y-3">
          <h2 className="text-sm font-semibold text-slate-700">
            Tap a product to add to cart
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {products.map((p) => (
              <button
                key={p.id}
                onClick={() => addToCart(p.id)}
                disabled={p.stock_qty === 0}
                className="flex items-start justify-between rounded-xl border border-slate-200 bg-white p-4 text-left transition hover:border-emerald-400 hover:shadow-xs disabled:opacity-50"
              >
                <div>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-slate-500">
                    {p.sku} ·{" "}
                    <span className="font-mono">v{p.version}</span>
                  </p>
                  <p className="mt-2 text-sm font-bold text-emerald-700">
                    {formatBDT(p.unit_price)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                    p.stock_qty <= p.low_stock_threshold
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {p.stock_qty} left
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Cart & Checkout */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4 h-fit">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ShoppingCart className="h-4 w-4 text-emerald-600" />
              Current Sale
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => void handleSimulateConcurrentSale()}
                disabled={simulating || submitting}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
              >
                <Zap className="h-3 w-3" />
                {simulating ? "Simulating..." : "Simulate Other Counter"}
              </button>
            )}
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {error.status !== undefined
                      ? `HTTP ${error.status}` : "Request failed"} </p> <p>{error.message}</p> </div> </div> {error.status === 409 && ( <button type="button" onClick={syncCartVersions} className="inline-flex items-center gap-1 rounded bg-rose-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-800" > <RefreshCw className="h-3 w-3" /> Sync Cart Versions </button> )} </div> )}  {receipt && ( <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"> <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" /> <div> <p className="font-semibold"> Sale recorded ({receipt.invoiceNo}) </p> <p> {receipt.dueAdded > 0 ? `${formatBDT(receipt.dueAdded)} added to customer Baki Khata.`
                    : "Paid in full (cash)."}
                </p>
              </div>
            </div>
          )}

          {cart.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              Cart is empty. Add items on the left.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {cart.map((item) => {
                const product = products.find((p) => p.id === item.product_id);
                if (!product) return null;
                const stale = product.version !== item.expected_version;
                return (
                  <li
                    key={item.product_id}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-medium">
                        {product.name} × {item.qty}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatBDT(product.unit_price * item.qty)} · cart{" "}
                        <span className="font-mono">
                          v{item.expected_version}
                        </span>
                        {stale && (
                          <span className="ml-1 rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                            stale (server v{product.version})
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.product_id)}
                      aria-label={`Remove ${product.name}`}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="space-y-3 border-t border-slate-100 pt-3">
            <div className="flex justify-between text-sm font-semibold">
              <span>Total</span>
              <span>{formatBDT(total)}</span>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Customer (required for baki/due)
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Walk-in (Cash only)</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} (Due: {formatBDT(c.current_due)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Paid Now (BDT)
              </label>
              <input
                type="number"
                min="0"
                max={total}
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {total > 0 && (
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPaidInput(String(total))}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                  >
                    Full Cash
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPaidInput(String(Math.floor(total / 2)))
                    }
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                  >
                    50% Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaidInput("0")}
                    className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                  >
                    Full Baki
                  </button>
                </div>
              )}
            </div>

            <div className="flex justify-between text-xs text-slate-600">
              <span>Added to Baki Due</span>
              <span className="font-semibold text-rose-600">
                {formatBDT(dueAdded)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleCheckout()}
              disabled={cart.length === 0 || submitting || simulating}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
            >
              {submitting ? "Completing Sale..." : "Complete Sale"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}