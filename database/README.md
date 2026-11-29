# database

Supabase project: migrations, seed data (disabled on the shared project — see below), schema docs and schema tests.

```powershell
npm install
npm test          # PGlite schema test — fully offline, no Supabase needed
```

## ⚠️ The whole team shares one real Supabase project

There is no local/per-developer Supabase anymore. Everyone's `backend/.env` and `database/.env`
point at the **same** Supabase cloud project. That means:

- **Do not** flip `SEED` to `true` or run a seed against it — that would dump demo data (fake
  accounts, campsites, bookings) into the one database everyone else is looking at.
- **Do not** truncate, reset, or otherwise wipe tables on this project without telling the team
  first — there is no "just delete the volume and start over" anymore; it's everyone's data.
- Tests that touch the real database must create their own rows and delete them afterwards
  (see `backend/tests/auth.test.ts`, `backend/tests/core.db.test.ts`) rather than relying on a
  fixed seed, since the project stays empty by default.

## Running migrations

`migrate` (an npm-based container, see `Dockerfile`) pushes `supabase/migrations/*.sql` straight
to whatever Postgres `DATABASE_URL` (in `database/.env`) points to — no Supabase CLI login or
project link needed:

```powershell
docker compose run --rm --no-deps migrate
```

- `SEED` (in `database/.env`): `true` (default, used for a personal/disposable project) also runs
  `supabase/seed.sql`; `false` pushes schema only. **The shared project's `database/.env` has
  `SEED=false` — leave it that way.**
- Schema changes go in a new file under `supabase/migrations/` — never edit an applied migration.

### Connection string: use the Session pooler, not Direct connection

Supabase's "Direct connection" host (`db.<ref>.supabase.co`) is **IPv6-only** unless you pay for
the IPv4 add-on, and plain Docker on most machines has no IPv6 — `migrate` will fail with
`ENOTFOUND`. Get the working one from the Supabase dashboard: **Settings → Database → Connect →
Session pooler**. It looks like:

```
postgresql://postgres.<project-ref>:<password>@<region>.pooler.supabase.com:5432/postgres
```

Use that for both `database/.env` and `backend/.env`'s `DATABASE_URL`.

## Seed data (`supabase/seed.sql`, dev/test only, disabled here)

Still useful if you ever set up a personal Supabase project for local experiments
(`SEED=true` there): it creates 6 accounts (`*@vietcamp.test`, password `Camp@2026`), a handful of
campsites covering every listing/verification state, bookings covering every status including
overdue ones, reviews, reports, favorites and announcements. Read `supabase/seed.sql` directly for
the exact data — it won't match what's on the shared project, which stays empty.
