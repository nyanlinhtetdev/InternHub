# Draft migrations (Person 5) — DO NOT APPLY

These SQL files are prepared for team review only. They were **not** applied to the shared database.

- `20261215000100_add_report_moderation_log/` — creates `Report` and `ModerationLog` tables/enums/indexes/FKs matching `backend/prisma/schema.prisma`.
- `20261215000200_prevent_duplicate_unresolved_reports/` — adds a partial unique index enforcing the provisional duplicate-report policy (one unresolved report per reporter+internship).

Before applying:
1. Team reviews schema/contract decisions (employer targetId semantics, duplicate-report policy, report workflow).
2. Run in a controlled environment after Neon coordination.
3. Resolve any existing duplicate unresolved rows before applying the partial unique index.
