# BirrSplit

A shared expense splitter for a 6-person household, in ETB. Log purchases item by item, tick who shares them, and see who owes whom.

Stack: Vite + React + TypeScript, with Supabase for auth, Postgres, row-level security and live updates.

## Setup (about 5 minutes)

1. Create a free project at https://supabase.com.
2. In the Supabase dashboard, open **SQL Editor** and run `supabase/migrations/001_birrsplit.sql`, then `002_safety.sql`.
3. In **Project Settings → API**, copy the Project URL and the anon (publishable) key.
4. Copy `.env.example` to `.env` and fill in both values.
5. Run:

   ```bash
   npm install
   npm run dev
   ```

6. Under **Authentication → URL Configuration**, set the Site URL to wherever the app runs (for example `http://localhost:5173`, or your deployed URL) so confirmation emails link back correctly. To skip email confirmation, turn off **Confirm email** under **Authentication → Providers → Email**.

## Deploying

Run `npm run build` and host `dist/` on any static host. SPA rewrites are already included for Netlify (`public/_redirects`) and Vercel (`vercel.json`). Set the same two `VITE_` variables in the host's environment settings.

## How it works

- **Accounts:** signing up creates a `profiles` row automatically through a database trigger. The 7th signup is refused, so only the 6 housemates can ever join.
- **Security:** RLS lets only household members (users with a profile) read anything. Nobody writes to the expense tables directly. All inserts go through the `create_expense()` database function, which uses the signed-in user as the payer, validates the items, computes the total and creates the equal splits in a single transaction.
- **Splitting:** done in santim (cents). Any leftover santim go to the first people in a fixed order, so the shares always add up exactly to the total. The form previews the same split before you save.
- **Balances:** each person's balance is `sum(paid) − sum(shares)`. Settle-up suggestions are direct debts: for each pair of people, their shares of each other's purchases, minus payments between them. Nothing is combined across the household, so every suggestion can be checked against the expenses (tap it to see the list).
- **Nothing is ever hard-deleted:** "Delete" hides an expense (it stops counting) and the payer can restore it from the Deleted tab. Direct deletes are blocked at the database level. Every create, delete and restore is written to an append-only `activity_log` with a full snapshot.
- **Mark paid:** when you owe someone, the dashboard shows a "Mark paid" button. It records the payment as a settlement entry and the balances update. The payer can undo it from the Payments tab.

## Backups

Three independent layers:

1. **Daily automatic backup** (`.github/workflows/backup.yml`): every day at 05:30 Addis Ababa time, GitHub Actions dumps the entire database (accounts, schema and data) and commits it to the `backups` branch of this private repo. Git history keeps every day, forever. If a run fails, GitHub emails the repo owner. The daily connection also keeps the free Supabase project active, so it shouldn't get paused.
   - Needs one repo secret, `SUPABASE_DB_URL`: in Supabase, click **Connect**, copy the **Session pooler** connection string, and put your database password into it.
   - To run a backup now: `gh workflow run backup.yml`.
2. **Activity log** inside the database (see above). It covers mistakes made in the app.
3. **Export CSV** button on the Expenses page. Anyone can download every expense and share as a spreadsheet at any time.

### Restoring

Into a fresh, empty Supabase project, from a checkout of the `backups` branch, at the day you want (`git checkout <commit>`):

```bash
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 --single-transaction -f backup/roles.sql -f backup/schema.sql -c 'SET session_replication_role = replica' -f backup/data.sql
```

Then point `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` at the new project and redeploy. People keep their accounts and passwords, because `auth.users` is in the dump.

## Scripts

- `npm run dev` starts the dev server
- `npm run build` type-checks and builds the production bundle
- `npm test` runs the unit tests for the money and balance logic
