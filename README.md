# KiranaPro — Smart Grocery POS & Inventory Management System

A complete, production-ready Grocery Shop Billing and Inventory Management application built for Indian kirana stores and supermarkets.

## Tech Stack
- **Frontend**: React 18 + TypeScript + Vite
- **Styling**: Tailwind CSS (White background, Dark Navy sidebar, Green accents)
- **Backend / Database / Auth**: Supabase (PostgreSQL + Row Level Security + Atomic PL/pgSQL RPCs) with automatic Local Persistent Mode fallback when `.env` is not configured
- **Icons & Charts**: Lucide React + Recharts
- **Exports & Printing**: `jspdf` + `jspdf-autotable` (PDF invoices & reports), `xlsx` (Excel bulk import & report export), 58mm & 80mm thermal printer support

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Start development server**
   ```bash
   npm run dev
   ```

3. **Connect Supabase (Production PostgreSQL & Auth)**
   - Create a project on [Supabase](https://supabase.com).
   - Open **SQL Editor** and execute [`supabase/schema.sql`](./supabase/schema.sql).
   - Copy `.env.example` to `.env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
   - Create your Admin user in Supabase Auth and insert a matching row into `public.profiles` with `role = 'ADMIN'`.

## Default Local Mode Accounts (when `.env` is not configured)
- **Admin**: `admin@kiranapro.in` / `admin123`
- **Cashier**: `cashier@kiranapro.in` / `cashier123`
