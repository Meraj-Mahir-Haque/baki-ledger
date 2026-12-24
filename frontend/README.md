# baki-ledger

Multi-tenant inventory and customer credit-ledger (**Baki Khata**) platform for small retail shops—built to replace paper due-books with an append-only ledger, concurrency-safe stock updates, and human-in-the-loop AI entry.

> **Status:** Early active development — the **frontend dashboard shell and Overview page** currently run in **Mock Mode** using sample Dhaka retail data while the remaining views, backend API, and PostgreSQL database are being built.

## Key Engineering Goals

- **Inventory & low-stock alerts:** Track products by SKU, barcode, price, and reorder thresholds (e.g., warning when Soybean Oil drops below 8 bottles).
- **POS sales with split payments:** Support full cash, full credit (*baki*), or partial payments, with printable barcode/QR invoices.
- **Append-only Baki Khata ledger:** Never overwrite a single mutable `due` balance that can silently drift—record every credit sale, repayment, and adjustment as a permanent line item and compute balances from history.
- **Optimistic locking (`409 Conflict`):** Store a `version` integer on every product so concurrent checkouts targeting the same stock cannot double-sell items; stale requests fail safely with `409 Conflict`.
- **Multi-tenant isolation:** Scope every database record to `shop_id` derived strictly from the authenticated user's JWT so shops share one backend without ever seeing each other's data.
- **Human-in-the-loop AI:** Parse Banglish text notes or photos of handwritten memos into structured draft rows for manual review—never writing LLM output directly into financial tables.

## Roadmap & Progress

- [x] Monorepo setup, MIT license, and `.gitignore`
- [x] Next.js frontend shell, responsive desktop/mobile navigation, and TypeScript domain types
- [x] Overview dashboard in Mock Mode (BDT `৳` formatting, KPI cards, low-stock watchlist, top dues)
- [ ] Inventory management page (search, low-stock filter, optimistic-lock `version` display)
- [ ] POS checkout page (cash / partial / due split + simulated `409 Conflict` handling)
- [ ] Customer Baki Khata views (append-only ledger history & partial repayments)
- [ ] AI memo/Banglish importer (`/ai-import`) with editable review table & server-side Zod validation
- [ ] Backend REST API, PostgreSQL schema/migrations, JWT multi-tenancy, and Docker Compose
- [ ] OpenAPI/Swagger docs, PDF invoice generation, and unit + concurrency integration tests
- [ ] GitHub Actions CI workflow

## Tech Stack

- **Frontend (current):** Next.js (App Router, TypeScript), Tailwind CSS, TanStack Query, Zod, Recharts, Lucide React
- **Backend (planned):** REST API + PostgreSQL + Docker Compose
- **AI (planned):** Server-side Gemini structured outputs with strict schema validation

## Local Setup (Current Mock-Mode Frontend)

Requires **Node.js 20.9+**.

```bash
git clone [https://github.com/Meraj-Mahir-Haque/baki-ledger.git](https://github.com/Meraj-Mahir-Haque/baki-ledger.git)
cd baki-ledger/frontend
npm install
npm run dev
```

Open `http://localhost:3000` to view the dashboard in Mock Mode.

## Project Structure

```text
baki-ledger/
├── frontend/                  # Next.js App Router UI (current Mock Mode build)
│   └── src/
│       ├── app/(dashboard)/   # Dashboard layout & Overview page (/)
│       ├── lib/               # API client (409 handling), formatters, mock data
│       └── types/             # Shared TypeScript domain interfaces
├── backend/                   # Planned API, migrations, and integration tests
├── LICENSE
└── README.md
```

## License

Released under the [MIT License](LICENSE).