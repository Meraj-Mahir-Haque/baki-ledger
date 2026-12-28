"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  USE_MOCKS,
  apiFetch,
  clearAuthSession,
  fetchMe,
  getStoredToken,
  getStoredUser,
  type AuthUser,
} from "@/lib/api";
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

export type CheckoutResult =
  | { ok: true; invoiceNo: string; dueAdded: number }
  | { ok: false; status: number; message: string; productIds?: string[] };

export type SimpleResult = { ok: true } | { ok: false; message: string };

export interface DraftLedgerImport {
  customer_name: string;
  items_summary: string;
  total_amount: number;
  paid_amount: number;
  due_amount: number;
}

interface CustomerLedgerResponse {
  customer: Customer;
  entries: LedgerEntry[];
}

interface SaleApiResponse {
  id: string;
  invoice_no?: string;
  status: string;
  total_amount?: number | string;
  paid_amount?: number | string;
  due_amount?: number | string;
}

interface DemoStoreValue {
  products: Product[];
  customers: Customer[];
  ledgerEntries: LedgerEntry[];
  currentUser: AuthUser | null;
  isLoading: boolean;
  apiError: string | null;
  useMocks: boolean;
  refreshAll: () => Promise<void>;
  logout: () => void;
  addProduct: (input: Omit<Product, "id" | "version">) => Promise<SimpleResult>;
  adjustStock: (productId: string, delta: number) => Promise<SimpleResult>;
  simulateConcurrentSale: (productId: string) => Promise<SimpleResult>;
  completeSale: (input: {
    items: SaleItemInput[];
    customerId?: string;
    paidAmount: number;
  }) => Promise<CheckoutResult>;
  addCustomer: (input: {
    name: string;
    phone: string;
    credit_limit: number;
  }) => Promise<SimpleResult>;
  recordRepayment: (input: {
    customerId: string;
    amount: number;
    note?: string;
  }) => Promise<SimpleResult>;
  importLedgerDrafts: (drafts: DraftLedgerImport[]) => {
    savedCount: number;
    skippedCashCount: number;
    newCustomers: number;
  };
}

function normalizeProduct(raw: Product): Product {
  return {
    ...raw,
    unit_price: Number(raw.unit_price),
    stock_qty: Number(raw.stock_qty),
    low_stock_threshold: Number(raw.low_stock_threshold),
    version: Number(raw.version),
  };
}

function normalizeCustomer(raw: Customer): Customer {
  return {
    ...raw,
    credit_limit: Number(raw.credit_limit),
    current_due: Number(raw.current_due),
  };
}

function normalizeEntry(raw: LedgerEntry): LedgerEntry {
  return {
    ...raw,
    amount: Number(raw.amount),
  };
}

const DemoStoreContext = createContext<DemoStoreValue | null>(null);

export function DemoStoreProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>(
    USE_MOCKS ? MOCK_PRODUCTS : []
  );
  const [customers, setCustomers] = useState<Customer[]>(
    USE_MOCKS ? MOCK_CUSTOMERS : []
  );
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>(
    USE_MOCKS ? MOCK_LEDGER_ENTRIES : []
  );
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(!USE_MOCKS);
  const [apiError, setApiError] = useState<string | null>(null);

  const handleAuthFailure = useCallback(() => {
    clearAuthSession();
    setCurrentUser(null);
    router.replace("/login");
  }, [router]);

  const logout = useCallback(() => {
    clearAuthSession();
    setCurrentUser(null);
    router.replace("/login");
  }, [router]);

  const refreshAll = useCallback(async () => {
    if (USE_MOCKS) return;

    const token = getStoredToken();
    if (!token) {
      handleAuthFailure();
      return;
    }

    setIsLoading(true);
    setApiError(null);
    try {
      const [me, rawProducts, rawCustomers] = await Promise.all([
        fetchMe(token),
        apiFetch<Product[]>("/api/v1/products", {}, token),
        apiFetch<Customer[]>("/api/v1/customers", {}, token),
      ]);

      setCurrentUser(me);
      setProducts(rawProducts.map(normalizeProduct));
      const normalizedCustomers = rawCustomers.map(normalizeCustomer);
      setCustomers(normalizedCustomers);

      const ledgers = await Promise.all(
        normalizedCustomers.map((c) =>
          apiFetch<CustomerLedgerResponse>(
            `/api/v1/customers/${c.id}/ledger`,
            {},
            token
          )
        )
      );

      const allEntries = ledgers
        .flatMap((l) => l.entries.map(normalizeEntry))
        .sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
      setLedgerEntries(allEntries);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleAuthFailure();
        return;
      }
      setApiError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the API server. Make sure FastAPI is running on port 8000."
      );
    } finally {
      setIsLoading(false);
    }
  }, [handleAuthFailure]);

  useEffect(() => {
    if (USE_MOCKS) return;
    const cached = getStoredUser();
    if (cached) setCurrentUser(cached);
    void refreshAll();
  }, [refreshAll]);

  async function addProduct(
    input: Omit<Product, "id" | "version">
  ): Promise<SimpleResult> {
    if (USE_MOCKS) {
      setProducts((prev) => [
        { ...input, id: `prod-${Date.now()}`, version: 1 },
        ...prev,
      ]);
      return { ok: true };
    }

    try {
      const created = await apiFetch<Product>("/api/v1/products", {
        method: "POST",
        body: JSON.stringify({
          name: input.name.trim(),
          sku: input.sku.trim(),
          ...(input.barcode?.trim() ? { barcode: input.barcode.trim() } : {}),
          unit_price: Number(input.unit_price),
          stock_qty: Number(input.stock_qty),
          low_stock_threshold: Number(input.low_stock_threshold),
        }),
      });
      setProducts((prev) => [normalizeProduct(created), ...prev]);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) handleAuthFailure();
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to create product.",
      };
    }
  }

  async function adjustStock(
    productId: string,
    delta: number
  ): Promise<SimpleResult> {
    if (USE_MOCKS) {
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
      return { ok: true };
    }

    try {
      const updated = await apiFetch<Product>(`/api/v1/products/${productId}`, {
        method: "PATCH",
        body: JSON.stringify({ stock_delta: delta }),
      });
      const normalized = normalizeProduct(updated);
      setProducts((prev) =>
        prev.map((p) => (p.id === productId ? normalized : p))
      );
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) handleAuthFailure();
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to update stock.",
      };
    }
  }

  async function simulateConcurrentSale(
    productId: string
  ): Promise<SimpleResult> {
    // In live mode this PATCHes the real DB row, bumping its version
    // while leaving the cart's captured expected_version stale so checkout hits a real HTTP 409.
    return adjustStock(productId, -1);
  }

  async function completeSale({
    items,
    customerId,
    paidAmount,
  }: {
    items: SaleItemInput[];
    customerId?: string;
    paidAmount: number;
  }): Promise<CheckoutResult> {
    if (items.length === 0) {
      return { ok: false, status: 400, message: "Cart is empty." };
    }

    const localTotal = items.reduce((sum, item) => {
      const prod = products.find((p) => p.id === item.product_id);
      return sum + (prod ? prod.unit_price * item.qty : 0);
    }, 0);

    if (USE_MOCKS) {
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

    try {
      const res = await apiFetch<SaleApiResponse>("/api/v1/sales", {
        method: "POST",
        body: JSON.stringify({
          items: items.map(({ product_id, qty, expected_version }) => ({
            product_id,
            qty,
            expected_version,
          })),
          ...(customerId ? { customer_id: customerId } : {}),
          paid_amount: Math.max(0, paidAmount),
        }),
      });

      const invoiceNo = res.invoice_no ?? res.id.slice(0, 8).toUpperCase();
      const dueAdded =
        res.due_amount !== undefined
          ? Number(res.due_amount)
          : res.total_amount !== undefined && res.paid_amount !== undefined
            ? Math.max(0, Number(res.total_amount) - Number(res.paid_amount))
            : Math.max(0, localTotal - Math.max(0, paidAmount));

      await refreshAll();
      return { ok: true, invoiceNo, dueAdded };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) handleAuthFailure();
        if (err.status === 409) {
          // Pull latest server stock/versions so Sync Cart picks up fresh numbers.
          await refreshAll();
        }
        return {
          ok: false,
          status: err.status,
          message: err.message,
          productIds:
            err.status === 409 ? items.map((i) => i.product_id) : undefined,
        };
      }
      return {
        ok: false,
        status: 500,
        message: "Could not reach the API server during checkout.",
      };
    }
  }

  async function addCustomer(input: {
    name: string;
    phone: string;
    credit_limit: number;
  }): Promise<SimpleResult> {
    const cleanName = input.name.trim();
    const cleanPhone = input.phone.trim();
    if (!cleanName || !cleanPhone) {
      return { ok: false, message: "Customer name and phone are required." };
    }

    if (USE_MOCKS) {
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

    try {
      const created = await apiFetch<Customer>("/api/v1/customers", {
        method: "POST",
        body: JSON.stringify({
          name: cleanName,
          phone: cleanPhone,
          credit_limit: Math.max(0, input.credit_limit),
        }),
      });
      setCustomers((prev) => [normalizeCustomer(created), ...prev]);
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) handleAuthFailure();
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to create customer.",
      };
    }
  }

  async function recordRepayment({
    customerId,
    amount,
    note,
  }: {
    customerId: string;
    amount: number;
    note?: string;
  }): Promise<SimpleResult> {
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

    if (USE_MOCKS) {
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

    try {
      await apiFetch(`/api/v1/customers/${customerId}/repayments`, {
        method: "POST",
        body: JSON.stringify({
          amount,
          note: note?.trim() || "Cash repayment",
        }),
      });

      const updatedLedger = await apiFetch<CustomerLedgerResponse>(
        `/api/v1/customers/${customerId}/ledger`
      );
      const updatedCustomer = normalizeCustomer(updatedLedger.customer);
      const updatedEntries = updatedLedger.entries.map(normalizeEntry);

      setCustomers((prev) =>
        prev.map((c) => (c.id === customerId ? updatedCustomer : c))
      );
      setLedgerEntries((prev) =>
        [
          ...prev.filter((e) => e.customer_id !== customerId),
          ...updatedEntries,
        ].sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
      );
      return { ok: true };
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) handleAuthFailure();
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "Failed to record repayment.",
      };
    }
  }

  function importLedgerDrafts(drafts: DraftLedgerImport[]) {
    if (!USE_MOCKS) {
      setApiError(
        "Bulk AI ledger import isn't wired to a backend endpoint yet. Switch NEXT_PUBLIC_USE_MOCKS=true to preview it, or record sales through POS."
      );
      return { savedCount: 0, skippedCashCount: drafts.length, newCustomers: 0 };
    }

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
        currentUser,
        isLoading,
        apiError,
        useMocks: USE_MOCKS,
        refreshAll,
        logout,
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