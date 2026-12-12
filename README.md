# ApoBrew AI (web app)

Traceability, AI bean-quality grading and micro-lot auction for Davao specialty coffee.
Stack: React (Vite) + Tailwind v4 + Supabase (Postgres, Auth, Realtime, Storage).

## 1. Create the Supabase project
1. Create a project at https://supabase.com.
2. **SQL Editor → New query**, paste the whole of `supabase/schema.sql`, run it.
   This creates the tables, row-level security, bidding/closing functions, realtime and the `bean-images` storage bucket.
3. **Project Settings → API**: copy the *Project URL* and the *anon public* key.
4. (Optional, for quick testing) **Authentication → Providers → Email**: turn off *Confirm email*.

## 2. Configure and run
```bash
cp .env.example .env     # then fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm install
npm run dev
```

## 3. Create the first admin
Self-signup only creates **farmer** or **buyer** accounts. Register a normal account, then in the SQL Editor:
```sql
update public.profiles set role = 'admin', verified = true
where id = (select id from auth.users where email = 'you@example.com');
-- cooperative admins who verify farmers and lots:
-- update public.profiles set role = 'coop_admin', verified = true where id = (select id from auth.users where email = '...');
```

## 4. Typical flow to demo
1. Farmer registers → coop admin verifies the farmer (Review page).
2. Verified farmer creates a lot, adds trace events, uploads a bean photo (AI grade).
3. Coop admin verifies the lot → public QR/trace page becomes available.
4. Farmer opens an auction → buyers bid live → auction closes at the end time and records the winner.
5. Everyone answers the ISO/IEC 25010 evaluation; admins see mean scores.

## AI grading
`VITE_AI_URL` points the app at the grading service in `../apobrewai_train` (PyTorch prototype CNN):
```bash
cd ../apobrewai_train
pip install -r requirements.txt
python train.py                                   # only if models/bean_cnn.pt is missing
python -m uvicorn server:app --host 127.0.0.1 --port 8000
```
Leave `VITE_AI_URL` empty to fall back to the labelled mock grader. The current model is a **prototype trained on synthetic
defects** (see `../apobrewai_train/README.md`); results in the app are tagged accordingly.

## Notes
- Payments, shipping and logistics are intentionally out of scope.
- Auctions close when someone opens the auction, the auctions list or the lot page after the end time (`close_auction`
  RPC). For unattended closing run `supabase/auto_close_auctions.sql` (pg_cron, every minute).
- When an auction closes with a winner, the lot is marked **sold** (price, date, buyer) and a `sale` event is added to its
  chain of custody. Existing projects: run `supabase/sold_lots.sql` once; it also catches up auctions that already ended.
- Node 22.12+ is recommended by Vite 8 (works on 22.11 with a warning).
