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

type SimpleResult = { ok: true } | { ok: false; message: string };

export interface DraftLedgerImport {
  customer_name: string;
  items_summary: string;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
}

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
  addCustomer: (input: {
    name: string;
    phone: string;
    credit_limit: number;
  }) => SimpleResult;
  recordRepayment: (input: {
    customerId: string;
    amount: number;
    note?: string;
  }) => SimpleResult;
  importLedgerDrafts: (drafts: DraftLedgerImport[]) => {
    savedCount: number;
    skippedCashCount: number;
    newCustomers: number;
  };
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

  function addCustomer(input: {
    name: string;
    phone: string;
    credit_limit: number;
  }): SimpleResult {
    const cleanName = input.name.trim();
    const cleanPhone = input.phone.trim();
    if (!cleanName || !cleanPhone) {
      return { ok: false, message: "Customer name and phone are required." };
    }

    setCustomers((prev) => [
      {
        id: `cust-${Date.now()}`,
        name: cleanName,
        phone: cleanPhone,
        credit_limit: Math.max(0, input.credit_limit),
        current_due: 0,
        last_payment_at: null,
      },
      ...prev,
    ]);
    return { ok: true };
  }

  function recordRepayment({
    customerId,
    amount,
    note,
  }: {
    customerId: string;
    amount: number;
    note?: string;
  }): SimpleResult {
    const customer = customers.find((c) => c.id === customerId);
    if (!customer) {
      return { ok: false, message: "Customer not found." };
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return { ok: false, message: "Enter a repayment amount above 0." };
    }
    if (amount > customer.current_due) {
      return {
        ok: false,
        message: `Amount exceeds current due (${customer.current_due}).`,
      };
    }

    const now = new Date().toISOString();
    const entry: LedgerEntry = {
      id: `led-${Date.now()}`,
      customer_id: customerId,
      entry_type: "REPAYMENT",
      amount,
      note: note?.trim() || "Cash repayment",
      created_at: now,
    };

    setLedgerEntries((prev) => [entry, ...prev]);
    setCustomers((prev) =>
      prev.map((c) =>
        c.id === customerId
          ? {
              ...c,
              current_due: c.current_due - amount,
              last_payment_at: now,
            }
          : c
      )
    );
    return { ok: true };
  }

  function importLedgerDrafts(drafts: DraftLedgerImport[]) {
    const stamp = Date.now();
    const now = new Date().toISOString();
    const nextCustomers = customers.map((c) => ({ ...c }));
    const newEntries: LedgerEntry[] = [];
    let savedCount = 0;
    let skippedCashCount = 0;
    let newCustomers = 0;

    drafts.forEach((draft, idx) => {
      const cleanName = draft.customer_name.trim();
      const due = Math.max(0, Number(draft.due_amount) || 0);
      if (!cleanName || due === 0) {
        skippedCashCount += 1;
        return;
      }

      let customer = nextCustomers.find(
        (c) => c.name.toLowerCase() === cleanName.toLowerCase()
      );
      if (!customer) {
        customer = {
          id: `cust-${stamp}-${idx}`,
          name: cleanName,
          phone: "Not provided",
          credit_limit: Math.max(5000, due),
          current_due: 0,
          last_payment_at: null,
        };
        nextCustomers.unshift(customer);
        newCustomers += 1;
      }

      customer.current_due += due;
      newEntries.push({
        id: `led-ai-${stamp}-${idx}`,
        customer_id: customer.id,
        entry_type: "CREDIT_ADDED",
        amount: due,
        note: `[AI Draft Approved] ${draft.items_summary.trim()} (Total ৳${draft.total_amount}, Paid ৳${draft.paid_amount})`,
        created_at: now,
      });
      savedCount += 1;
    });

    if (newEntries.length > 0) {
      setCustomers(nextCustomers);
      setLedgerEntries((prev) => [...newEntries, ...prev]);
    }

    return { savedCount, skippedCashCount, newCustomers };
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
        addCustomer,
        recordRepayment,
        importLedgerDrafts,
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