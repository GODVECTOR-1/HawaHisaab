# DATABASE: Supabase

SQL of record: [`supabase/migrations/0001_init.sql`](../supabase/migrations/0001_init.sql). This page explains it; the SQL wins if they differ.

## Entities

```
auth.users (Supabase anonymous sign-in)
  └─ households (exactly 0..1 per sign-in)   location, cooking fuel, indoor sources, lang
       ├─ members (1..8)                     nickname, age group, conditions, commute, activity
       ├─ rooms (0..10)                      size, purifier CADR, window habit
       └─ plans (read cache)                 Gemini plan JSON per date + input hash
```

## Design choices

- **`owner_id` on every table** (default `auth.uid()`) → one simple, index-friendly RLS pattern: `owner_id = (select auth.uid())`. The `(select …)` wrapper lets Postgres cache the call per statement.
- **Restrictive parent-owned policies on insert and update** on child tables (members, rooms, plans) check that the parent household belongs to the caller, so a user can neither attach nor move rows into someone else's household, even by guessing a UUID.
- **`force row level security`** so even the table owner role goes through policies.
- **One household per sign-in:** `create unique index on households (owner_id)`.
- **`create_household(payload jsonb)`** (`security invoker`, so RLS applies): inserts the household, its members and rooms in one transaction and returns the household id. If the caller already has a household it returns that one, so a double click or a retry never makes two. The table CHECK constraints validate every field.
- **No service-role/secret key is used anywhere.** The server acts as the person through their cookie session; the browser uses the public anon key.
- **Cascade deletes** from `auth.users` and `households` → "Delete my data" is one `delete from households where id = …`. The anonymous sign-in record itself stays in Supabase Auth; it holds no personal data.
- **Privacy-minimal columns:** nicknames, age groups (not birthdates), lat/lon rounded to 0.01° (about 1 km) on the device, optional health flags limited to an allowlist.
- **CHECK constraints** mirror the zod schemas, so bad data is rejected at both layers.
- Rules plans are never stored; `plans` holds Gemini plans only.

## Setup steps

1. Create the project in region **Mumbai (ap-south-1)**.
2. Authentication → Sign In / Providers → enable **Anonymous sign-ins**. Authentication → Rate Limits → raise the anonymous sign-in limit (evaluators may share one office IP).
3. Authentication → URL configuration → Site URL = the Vercel production URL; add `http://localhost:3000` and the Vercel preview URL pattern to redirect URLs.
4. SQL Editor → paste and run `0001_init.sql`.
5. Generate types: `npx supabase gen types typescript --project-id <ref> > lib/supabase/database.types.ts`.
6. Advisors → run the **Security** and **Performance** advisors. Expected: only the anonymous-access lint, plus auth-config lints that don't apply (password, MFA).
7. After the app's route wrapper exists: `npm run check:rls` (two anonymous sessions: B can't select, update, delete or re-parent into A's rows; `create_household` twice returns one household).

## Example family (onboarding prefill, not a demo mode)

Onboarding's "Use an example family" button fills the family and home forms with this data (from `lib/example-family.ts`). Everything stays editable; the household is saved with the person's own live location like any other. This is the **sample input** evaluators use (see SUBMISSION.md).

| Member | Age | Conditions | Day |
|---|---|---|---|
| Riya 👩 | 18_59 | — | auto commute 08:30, 45 min; office |
| Aarav 🧒 | 5_12 | — | school; plays outside 17:00, 60 min |
| Dadi 👵 | 60_plus | asthma_copd | walk 06:30, 40 min; home |
| Kabir 🏏 | 13_17 | — | cricket 16:00, 90 min; school |

Rooms: Bedroom 12 m², medium purifier, mostly closed · Dadi's room 10 m², no purifier, open in the morning · Living 20 m², no purifier, open often. Cooking: LPG. Sources: incense. Location: the person's own (if they search instead, any Indian city works).
