"use client";

import { createContext, useContext, useState } from "react";
import {
  MOCK_CUSTOMERS,
  MOCK_LEDGER_ENTRIES,
  MOCK_PRODUCTS,
} from "@/lib/mock-data";
import type {
  Customer,
  LedgerEntry,
  Product,
  SaleItemInput,
} from "@/types/domain";

type CheckoutResult =
  | { ok: true; invoiceNo: string; dueAdded: number }
  | { ok: false; status: 409 | 400; message: string; productIds?: string[] };

interface DemoStoreValue {
  products: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  addProduct: (input: Omit<Product, "id" | "version">) => void;
  adjustStock: (productId: string, delta: number) => void;
  simulateConcurrentSale: (productId: string) => void;
  completeSale: (input: {
    items: SaleItemInput[];
    customerId?: string;
    paidAmount: number;
  }) => CheckoutResult;
}

const DemoStoreContext = createContext<DemoStoreValue | null>(null);

export function DemoStoreProvider({ children }: { children: React.ReactNode }) {
  const [products, setProducts] = useState<Product[]>(MOCK_PRODUCTS);
  const [customers, setCustomers] = useState<Customer[]>(MOCK_CUSTOMERS);
  const [ledgerEntries, setLedgerEntries] =
    useState<LedgerEntry[]>(MOCK_LEDGER_ENTRIES);

  function addProduct(input: Omit<Product, "id" | "version">) {
    setProducts((prev) => [
      { ...input, id: `prod-${Date.now()}`, version: 1 },
      ...prev,
    ]);
  }

  function adjustStock(productId: string, delta: number) {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? {
              ...p,
              stock_qty: Math.max(0, p.stock_qty + delta),
              version: p.version + 1,
            }
          : p
      )
    );
  }

  // Mimics another counter checking out while this tab holds a stale version
  function simulateConcurrentSale(productId: string) {
    adjustStock(productId, -1);
  }

  function completeSale({
    items,
    customerId,
    paidAmount,
  }: {
    items: SaleItemInput[];
    customerId?: string;
    paidAmount: number;
  }): CheckoutResult {
    if (items.length === 0) {
      return { ok: false, status: 400, message: "Cart is empty." };
    }

    const staleIds: string[] = [];
    let total = 0;

    for (const item of items) {
      const product = products.find((p) => p.id === item.product_id);
      if (!product) {
        return { ok: false, status: 400, message: "Product not found." };
      }
      if (product.version !== item.expected_version) {
        staleIds.push(product.id);
      } else if (product.stock_qty < item.qty) {
        return {
          ok: false,
          status: 409,
          message: `Insufficient stock for ${product.name} (${product.stock_qty} left).`,
          productIds: [product.id],
        };
      }
      total += product.unit_price * item.qty;
    }

    if (staleIds.length > 0) {
      const names = staleIds
        .map((id) => products.find((p) => p.id === id)?.name ?? id)
        .join(", ");
      return {
        ok: false,
        status: 409,
        message: `Version mismatch on ${names}. Another counter updated stock first — sync cart and retry.`,
        productIds: staleIds,
      };
    }

    const safePaid = Math.min(Math.max(0, paidAmount), total);
    const dueAdded = total - safePaid;

    if (dueAdded > 0 && !customerId) {
      return {
        ok: false,
        status: 400,
        message: "Select a customer to record baki (credit due).",
      };
    }

    setProducts((prev) =>
      prev.map((p) => {
        const line = items.find((i) => i.product_id === p.id);
        return line
          ? {
              ...p,
              stock_qty: p.stock_qty - line.qty,
              version: p.version + 1,
            }
          : p;
      })
    );

    const invoiceNo = `INV-${String(Date.now()).slice(-5)}`;

    if (dueAdded > 0 && customerId) {
      const entry: LedgerEntry = {
        id: `led-${Date.now()}`,
        customer_id: customerId,
        sale_id: invoiceNo,
        entry_type: "CREDIT_ADDED",
        amount: dueAdded,
        note: `Credit sale ${invoiceNo}`,
        created_at: new Date().toISOString(),
      };
      setLedgerEntries((prev) => [entry, ...prev]);
      setCustomers((prev) =>
        prev.map((c) =>
          c.id === customerId
            ? { ...c, current_due: c.current_due + dueAdded }
            : c
        )
      );
    }

    return { ok: true, invoiceNo, dueAdded };
  }

  return (
    <DemoStoreContext.Provider
      value={{
        products,
        customers,
        ledgerEntries,
        addProduct,
        adjustStock,
        simulateConcurrentSale,
        completeSale,
      }}
    >
      {children}
    </DemoStoreContext.Provider>
  );
}

export function useDemoStore() {
  const ctx = useContext(DemoStoreContext);
  if (!ctx) {
    throw new Error("useDemoStore must be used inside DemoStoreProvider");
  }
  return ctx;
}