# Free hosting preparation

This repository is prepared for the approved Vercel, Render, and Supabase
architecture. No account is created, no deployment is started, and no
production migration is run by this guide.

## What the app needs

- **Web:** Next.js 16 production build (`npm run build` in `apps/web`). The
  application makes API requests from the browser; it does not use Next.js
  Server Actions, route handlers, or server-side API fetching.
- **API:** From the repository root, Render builds with
  `npm ci && npm run db:migrate:deploy --workspace=api && npm run build --workspace=api`
  and starts with `npm run start --workspace=api`. `PORT` is used when present;
  local development continues to use `API_PORT` (default `4000`). The Render
  Blueprint pins Node.js to `24.22.1`, which satisfies the API's SDK and Prisma
  runtime requirements.
- **Database:** Prisma 7.10.1 uses `@prisma/adapter-pg` (`PrismaPg`) and the
  existing PostgreSQL schema. The production database must be PostgreSQL.
  Supply a Supabase **Session pooler** connection string (port 5432) as
  `DATABASE_URL` for the persistent Render service. Supply a direct or Session
  pooler (session mode, not transaction mode) connection as `DIRECT_URL` for
  Prisma CLI migrations. Supabase's Prisma guide documents the same driver
  adapter; the transaction pooler is intended for serverless workloads and is
  not selected here.
- **Health:** `/health` is a liveness check; `/ready` checks PostgreSQL and is
  configured as Render's health check.

No Prisma schema change is required: `EvaluationSource.storageKey` already
stores a provider-independent UUID key. Existing local database rows and files
are not migrated or modified. Keep local development on the `local` provider;
hosted uploads use Supabase Storage.

## Environment variables

### Render API

Required:

- `NODE_ENV=production`
- `PORT` (Render supplies it)
- `DATABASE_URL`
- `DIRECT_URL`
- `WEB_ORIGIN` (the exact HTTPS Vercel origin, without a path)
- `AUTH_RATE_LIMIT_SECRET` (random, at least 32 characters)
- `EVALUATION_STORAGE_PROVIDER=supabase`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_STORAGE_BUCKET` (the configured private bucket name)

Optional:

- `AUTH_RATE_LIMIT_WINDOW_SECONDS`
- `AUTH_REGISTER_MAX_ATTEMPTS`
- `AUTH_LOGIN_MAX_ATTEMPTS`
- `IMPROVER_AI_ENDPOINT`
- `IMPROVER_AI_MODEL`
- `IMPROVER_AI_API_KEY`
- `IMPROVER_AI_TIMEOUT_MS`

AI provider variables remain optional; the Improver's manual workflows work
without an AI provider. Do not put the Supabase service-role key in the web
project or any `NEXT_PUBLIC_*` variable.

### Vercel web

- `NEXT_PUBLIC_API_BASE_URL=/api`
- `RENDER_API_ORIGIN` (the HTTPS Render API origin, with no path)

The Next.js rewrite proxies `/api/*` to Render. This keeps browser requests
same-origin, so the existing `Secure`, `HttpOnly`, `SameSite=Lax`
`__Host-` session cookie remains usable without relaxing it to a cross-site
cookie.

The API allows only `WEB_ORIGIN`, and it must be the exact HTTPS Vercel origin.
Set it after Vercel assigns the project's stable `*.vercel.app` production
origin.

## Manual account setup

1. Create a **private** GitHub repository when ready. This task does not push
   the local baseline; perform any future push yourself.
2. Create a Supabase project in a region near the Render service. From the
   project's **Connect** dialog, copy the PostgreSQL Session pooler URI for
   `DATABASE_URL`. Set `DIRECT_URL` to a direct connection URI only if Render
   can reach its IP version; otherwise use the Session pooler URI. Preserve
   the supplied username/host and percent-encode reserved characters in the
   password. Set these only in the provider's secret environment-variable UI.
3. In Supabase **Storage**, create a bucket named `evaluation-sources`. Keep
   it **private**. Set a file limit of at least 21 MB so it does not undercut
   the API's 20 MiB limit, and allow only `application/pdf`,
   `application/vnd.openxmlformats-officedocument.wordprocessingml.document`,
   and `text/plain`. The API accesses objects server-side; do not make the
   bucket public or create public URLs.
4. Import the repository into Vercel as a Next.js project with root directory
   `apps/web`. Choose the final production project name/domain and set
   `NEXT_PUBLIC_API_BASE_URL=/api`. Do not deploy yet; the Vercel build
   intentionally fails until the Render API origin is configured.
5. Connect the private repository to Render and use the included
   [`render.yaml`](./render.yaml) Blueprint. Set `WEB_ORIGIN` to the final
   Vercel production origin chosen above, then set the required secret values
   in Render's environment UI. Generate `AUTH_RATE_LIMIT_SECRET` locally;
   never paste secrets into chat or commit them. The Blueprint applies
   Prisma's checked-in migrations during its build using `DIRECT_URL`; this
   task does not run those migrations against Supabase.
6. Copy the Render service's HTTPS origin to Vercel's `RENDER_API_ORIGIN`,
   then deploy the Vercel project. If the Vercel domain assigned by the
   provider differs from the planned one, update Render's `WEB_ORIGIN` to the
   exact assigned origin and redeploy.
7. Verify `/health` and `/ready` on the Render service and test account
   registration, login, and an evaluation upload through the Vercel origin,
   including a file near the 20 MiB limit.

## Free-plan limitations and remaining operational caution

Render Free services have an ephemeral filesystem and spin down after 15
minutes idle; waking can take about a minute. Evaluation files therefore use
Supabase Storage, not Render's local disk. Free-tier capacity, quotas, pauses,
and availability are provider-controlled and can change.

The API intentionally does not trust forwarded IP headers. Behind Vercel and
Render, IP-based registration/login limits may therefore group requests by the
proxy address rather than by visitor. Do not enable blanket proxy trust: the
Render origin is publicly reachable, and untrusted forwarding headers would
let callers spoof their rate-limit identity. A trusted proxy boundary is still
needed if per-visitor rate-limit accuracy is required.

## Local checks

From the repository root:

```sh
npm run test --workspace=api
npm run test --workspace=web
npm run build --workspace=api
npm run build --workspace=web
npm exec --workspace=api -- prisma validate
npm exec --workspace=api -- prisma migrate status
```

The migration status command is read-only. Do not run `migrate deploy` locally
against a production Supabase database.

## References

- [Supabase Prisma integration](https://supabase.com/docs/guides/database/prisma)
- [Supabase PostgreSQL connection methods](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase private bucket setup](https://supabase.com/docs/guides/storage/buckets/creating-buckets)
- [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)
- [Render web services and port binding](https://render.com/docs/web-services)
- [Render Free service limitations](https://render.com/docs/free)
