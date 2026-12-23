# Draft migrations (Person 5) — SUPERSEDED

These original draft SQL files were **not** applied to the shared database under these draft identifiers.

Promoted (chronological, safe-order) migrations now exist at:
- `backend/prisma/migrations/20261221160000_add_report_moderation_log/` (same SQL as `20261215000100_add_report_moderation_log/`)
- `backend/prisma/migrations/20261221160100_prevent_duplicate_unresolved_reports/` (same SQL as `20261215000200_prevent_duplicate_unresolved_reports/`)

Do **not** apply the old `20261215000100` / `20261215000200` draft folders. They predate committed migrations (20261216–20261221) and would be unsafe/out-of-order in environments where later migrations were already applied.

Before applying promoted migrations in shared/production environments:
1. Verify `_prisma_migrations` does NOT already contain the old draft identifiers.
2. Run in a controlled environment after Neon coordination.
3. Resolve any existing duplicate unresolved rows before applying the partial unique index (see SQL safety check in promoted migration 20261221160100).
4. Apply via `prisma migrate deploy` only (never `migrate dev`/`db push` against shared DB).
