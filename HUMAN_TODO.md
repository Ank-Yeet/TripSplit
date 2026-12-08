# Human-only steps

These need your accounts. Do them in order; the app shows "Almost ready" until steps 1–4 are done.

## 1. Create the Supabase project
1. Go to https://supabase.com/dashboard → **New project**.
2. Name `tripsplit`, pick a strong DB password, and choose the region **Mumbai (ap-south-1)** or one close to your users.
3. Wait for it to finish provisioning (about 2 minutes).

## 2. Enable Anonymous Sign-ins (required)
Dashboard → **Authentication** → **Sign In / Providers** (or **Providers**) → **Anonymous Sign-Ins** → turn **on** → Save.

Recommended for judging day: **Authentication → Rate Limits** → raise *"Anonymous sign-ins per hour"* (the default is 30 per IP) to e.g. 300.
Leave CAPTCHA off (Authentication → Attack Protection), otherwise anonymous sign-in needs a captcha token.

## 3. Run the migration
Dashboard → **SQL Editor** → **New query** → paste the whole of `supabase/migrations/0001_init.sql` → **Run**.
You should see "Success. No rows returned". This creates the tables, RLS policies, the `create_trip` and `join_trip` RPCs and the realtime publication.

Check: **Database → Publications → supabase_realtime** lists stops, legs, expenses, expense_participants, members, trips, activity and settlements_paid.

## 4. Set environment variables
Dashboard → **Project Settings → API** (or **Data API / API Keys**): copy the **Project URL** and the **anon public** key.

**Local:** create `.env.local` in the repo root:
```
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

**Vercel:** https://vercel.com → project **tripsplit** → **Settings → Environment Variables** → add both variables for Production, Preview and Development.

## 5. Redeploy
Either:
- **Connect GitHub (recommended):** Vercel project → **Settings → Git** → Connect `Ank-Yeet/TripSplit`. Every push to `main` then deploys automatically. Then **Deployments → ⋯ → Redeploy** once so the env vars are picked up.
- or from the repo folder: `npx vercel --prod --yes --token <your token>`

The stable production URL is **https://tripsplit-nine-nu.vercel.app**.

## 6. Security housekeeping
- The Vercel token used for the first deploy was pasted into a terminal. Revoke it at https://vercel.com/account/tokens and create a new one if you still need CLI deploys.
- `SUPABASE_SERVICE_ROLE_KEY` is **not** needed by the app. Don't add it to Vercel unless you need it later.

## 7. Smoke test (2 minutes)
1. Open the live URL → **Try the demo trip** → enter a name. Balances tab must show Aman +₹4,900, Riya −₹1,700, Karan −₹2,900, Neha −₹300, with 3 transfers.
2. In an incognito window, open the trip's invite link (People → Invite) and join as "Neha". The placeholder is claimed.
3. Add an expense in one window and watch it appear in the other.
