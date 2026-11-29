# Parts & Jobs — Long Island Finishing (Companion Tool)

React + Vite app on Vercel, data in Supabase (project `klujagzzjrtyoaxhciko`).

- `src/App.jsx` – layout, navigation, global search, pop-up panel stack
- `src/components/` – Jobs page, part/customer/partner panels, profit, print documents, photos
- `src/lib/data.jsx` – loads data from Supabase and all saves/deletes
- `supabase/migrations/` – database changes (already applied)

Job totals are kept up to date by a database trigger on `job_parts`.

**Still to do:** login and locking the database down to signed-in users; vendor-based PO numbers and QuickBooks sync.
