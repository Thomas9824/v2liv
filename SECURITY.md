# V2Liv access security

The app uses Supabase Auth for sign-in and a database owner claim for access control. The browser only receives the Supabase anon/publishable key; PostgreSQL row-level security is what protects the data.

## Required Supabase setup

Complete these steps before relying on the login screen to protect production data:

1. Back up the database.
2. In Supabase Authentication, create or invite the owner's account and disable public sign-ups.
3. In that user's **App Metadata** (not User Metadata), set:

   ```json
   { "v2liv_role": "owner" }
   ```

   This claim must only be changed by a trusted Supabase administrator. Never set it from browser code or user-editable metadata. Sign out and back in after changing it so the JWT is refreshed.
4. Run [`supabase/SECURITY.sql`](./supabase/SECURITY.sql) in the Supabase SQL Editor. It removes table grants from `anon` and `authenticated`, grants the app's required read, insert, update, and delete operations to `authenticated` on `livraisons` and `planning`, enables and forces RLS, and adds an owner-only restrictive policy to `livraisons`, `planning`, and `geocode_cache`. Re-run this script after updating it so the database receives the current grants.
   Then run [`supabase/ADD_NET_ET_SHIFT_UNIQUE.sql`](./supabase/ADD_NET_ET_SHIFT_UNIQUE.sql): it creates `profil_fiscal` and `frais_reparation` with their own per-user RLS policies, merges the shifts of a same day (the original rows are kept in `planning_avant_regroupement`, which the app cannot read), and refuses a second shift on the same day.
5. Test that a signed-out request cannot read any of those tables, the owner can use the app, and a different authenticated account cannot read or modify rows.

This policy is intentionally for a **single owner account**. If the app is later shared with multiple users, add row ownership columns and per-user policies before granting them access.

## Auth and deployment

- The app provides password sign-in only; it has no public sign-up flow.
- Configure strong password requirements, email confirmation for invitations, and Supabase Auth rate limits. The current UI does not implement a second-factor challenge; add and test that flow before requiring MFA for the owner. Configure CAPTCHA only for endpoints where the deployed Auth flow supports it, then test sign-in and recovery.
- Security headers are set in `public/_headers` for every page: a Content Security Policy (scripts from the app only, plus the inline script of `index.html` allowed by its hash and WebAssembly for the OCR; network to the app and the Supabase project; map tiles; Google Fonts), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, a `Permissions-Policy` and HSTS. `tests/headers.test.mjs` fails when the inline script changes without its hash. A new outside service must be added to the policy, or the browser blocks it.
- The OCR reader (Tesseract) and its French model are served by the app itself (`scripts/copy-ocr.mjs`, run before `dev` and `build`): no code is loaded from a CDN.
- The app is private: `X-Robots-Tag`, a `robots` meta tag and `robots.txt` keep search engines, their caches and crawlers away, and its title and manifest do not say what it does.
- Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The anon/publishable key is public by design and is safe to bundle only with the RLS policies above.
- Never put a `service_role` or Supabase secret key in a `VITE_*` variable, the browser, or the Vite development proxy. The development proxy forwards only the anon key and preserves the user's Auth bearer token.

## Query and output safety

Database calls use the Supabase/PostgREST query builder with fixed table and column names; the app does not build SQL statements from user input. Do not introduce raw SQL or interpolate user-controlled values into SQL.

Map popups render database values as text nodes rather than HTML. CSV text cells are quoted and formula-prefixed values are neutralized to reduce spreadsheet formula injection.
