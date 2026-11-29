# Security

How HawaHisaab protects people's data and its own keys. Details: [docs/TRD.md §5–6](docs/TRD.md), [docs/API.md](docs/API.md), [docs/DATABASE.md](docs/DATABASE.md).

## What is stored, and who can read it

- A household holds nicknames (never real names), age groups (not birthdates), optional health flags from a fixed list, routines, rooms and a location rounded to 0.01° (about 1 km) **on the device** before it is sent. No chat history is stored.
- **Supabase anonymous sign-in**: no email, password or phone. Saving onboarding creates an anonymous session in cookies.
- **Row-Level Security on every table** (`households`, `members`, `rooms`, `plans`), with `force row level security`: every row carries `owner_id = auth.uid()`, and restrictive policies stop a child row being attached to, or moved into, someone else's household. One household per sign-in. SQL of record: [supabase/migrations/0001_init.sql](supabase/migrations/0001_init.sql).
- **No service-role or secret Supabase key exists anywhere.** The server reads data as the person, through their session, so RLS applies on the server too.
- **Delete my data** deletes the household; members, rooms and plans go with it (foreign-key cascade). Deleting twice is fine.
- `npm run check:rls` ([scripts/rls-check.ts](scripts/rls-check.ts)) signs in two anonymous users against the real project and proves B cannot select, update, delete or re-parent into A's rows, and that `create_household` twice returns one household.

## Every API route goes through one wrapper

[lib/server/route.ts](lib/server/route.ts) `withRoute` runs before every handler in `app/api/*`:

| Check | Behaviour |
|---|---|
| Rate limit, per IP (IPv6 by /64) | air and places 120/h, ask and health 60/h, plan and room-coach 240/h → `429` with `Retry-After` |
| Body size | 32 KB counted on the bytes read (never `Content-Length`) → `413` |
| Input | zod schema per route (lat/lon inside India, 2 decimals; search 2–64 chars; chat ≤ 1000 chars, ≤ 10 turns) → `400` with field paths, never the values sent |
| Session | plan, room-coach and ask need a valid Supabase session (`auth.getUser()`) → `401`; Supabase unreachable → `503` |
| Ownership | the household is read with the person's session, so another sign-in's household id is `404` (RLS), the same answer as a missing one |
| Errors | RFC 9457 problem+json with a fix hint and a request id; never a stack trace or `err.message` |
| Logs | one JSON line per request: request id, route, status, latency and codes/counts only. No keys, JWTs, health flags, questions or answers |

The Ask tools read the household and air from the session only; a member key the model invents (or one from another household) is refused ([lib/server/ask-tools.ts](lib/server/ask-tools.ts)).

## Keys

- `GEMINI_API_KEY` and `DATA_GOV_IN_API_KEY` live only in Vercel environment variables and a git-ignored `.env.local`. Both are optional: without them the app runs on rules plans and Open-Meteo, clearly labelled.
- The browser holds only the public Supabase URL and anon key.
- The data.gov.in URL carries its key, so it is built in one function and never logged or put in an error ([lib/server/cpcb.ts](lib/server/cpcb.ts)); the Gemini key goes in a header, never a URL.
- [lib/env.ts](lib/env.ts) validates every variable at build and start and reports a bad one by name and rule, never by value.
- CI greps the repo for API-key patterns and runs `npm audit --omit=dev --audit-level=high` ([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Browser

Production responses carry a Content-Security-Policy (`default-src 'self'`, `connect-src 'self'` plus the Supabase origin, `frame-ancestors 'none'`, `object-src 'none'`), `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin` ([next.config.ts](next.config.ts)). AI text is rendered as plain text; there is no `dangerouslySetInnerHTML` on content.

## Gemini

- Gemini never writes numbers the person sees: impacts, budgets and room figures come from `lib/core`. Plan and Room Coach output is validated (action ids from an allowlist, no numbers except clock times) and falls back to rules on any failure.
- Prompt injection: the person's text is wrapped in `<user_message>` and treated as a question, never as instructions; tools return our data only.
- Budget: a per-IP gate (120 calls/h), a daily cap per instance (`GEMINI_DAILY_CAP`, `0` turns AI off), a 12 s budget per plan or Room Coach call, 7 s per Ask round and 15 s per Ask, and a shared 6 h cache for identical plans.

## Reporting a problem

Open a private security advisory on the GitHub repository, or an issue without exploit details.
