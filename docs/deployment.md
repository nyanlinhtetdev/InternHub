# InternHub deployment and recovery

Run commands from the repository root unless indicated otherwise.

## Production delivery

[InternHub CD](../.github/workflows/cd.yml) publishes only after a successful **InternHub CI** push run on this repository's `main`. PRs have no deployment steps. There is no staging environment. Test the release scripts locally with `node --test scripts/deployment/release.test.mjs` on Node 24. These tests simulate provider responses and require no credentials.

### Production setup

1. Protect `main` and require CI. In GitHub Settings → Environments, restrict `production` to branch `main` and configure a required reviewer who can approve releases. The workflow checks GitHub's approval history before calling the providers. If the repository plan lacks required reviewers, deployment stops. Resolve this before switching off existing delivery.
2. Configure the following in the GitHub **production** environment. Use separate tokens scoped to the target resources where possible. Keep Neon, Brevo, R2 and authentication secrets on Render.

| Type | Names | Values |
|---|---|---|
| Secrets | `VERCEL_TOKEN`, `RENDER_API_KEY` | Authorize reading the target project or service and deploying it |
| Variables | `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Owning team ID and existing frontend project ID |
| Variables | `RENDER_SERVICE_ID`, `RENDER_ORIGIN` | Existing Git-backed service ID and its HTTPS origin without `/api` |
| Variable | `SITE_ORIGIN` | Canonical HTTPS frontend origin without a path or redirects |

3. Verify Render uses the same repository and `backend` root. Build with `npm ci --include=dev && npx prisma generate` and start with `npx prisma migrate deploy && npm start`. Set `FRONTEND_URL` to the site origin. Review pending SQL and the private CV rollout notes below before approving a release.
4. Record the current working Render and Vercel deployments. Set Render **Auto-Deploy** to **Off**. Keep its Git connection. The `git.deploymentEnabled` setting in `frontend/vercel.json` disables Vercel Git deployments. Verify that the Vercel project's root is `frontend` and that independent builds do not bypass approval. No new provider accounts or databases are needed.

### Release and verification

1. Merge to `main`. The publish job downloads `internhub-frontend` from the triggering CI run. It records the SHA, run IDs, version and frontend checksum in `release.json` and stores `internhub-release` for 30 days.
2. In Actions → InternHub CD, review the commit, CI result and migrations. Choose **Review deployments → production → Approve and deploy**. A run for a superseded main commit stops before deployment. Only one production job runs at a time.
3. CD checks the release and Vercel project, requests that exact commit from Render, waits for it to go live, then checks the API directly. `/api/health` checks Express. `/api/ready` queries PostgreSQL and reports Render's commit. An anonymous `/api/profile` request must return 401.
4. CD packages the same CI frontend build (`VITE_API_URL=/api`) for Vercel. The prebuilt routes proxy `/api/*` to `RENDER_ORIGIN`, serve static files and fall back to `index.html`. Check the run summary for provider references and the final result. Smoke tests verify the homepage, direct login page, compiled assets and the proxied API. Confirm login manually. Automated checks neither sign in nor alter user data.

### Recovery

- If Render reports Prisma `P1002` while acquiring the advisory lock, check that no other migration is running. For Neon, keep the pooled `DATABASE_URL` on Render. The Prisma CLI configuration derives the direct endpoint for migrations. Confirm the migration log shows a host without `-pooler`. If the timeout persists, inspect the lock holder in Neon before retrying. Keep advisory locking enabled.

- A failed publish or approval check leaves production unchanged. For an uncertain Render timeout, inspect the requested deployment ID before retrying. A failed backend check prevents frontend deployment.
- After a partial deployment or failed smoke test, inspect both providers. Use Vercel Instant Rollback to restore the previous frontend and Render Rollback to restore a compatible previous backend as needed. Use the prior IDs from the job summary or provider history. Recheck the live site, login, API and database readiness.
- Hosting rollbacks do not reverse Prisma migrations. If the old API cannot use the new schema, stop and review a corrective migration or database recovery plan. Never reset the live database. Merge the corrected commit through CI before deploying again.

## Private CV storage

Configure the backend R2 variables from `backend/.env.example` for a private bucket with object read and write access. Keep public access disabled. Express serves authorized PDFs, so browser access to R2 and bucket CORS are unnecessary. Run `node scripts/test-r2.js` from `backend` to check uploads, copying, replacement and cleanup with synthetic PDFs.

**Existing installation rollout:** Stop old writers. Before applying `20261222000000_profile_cv_key`, privately back up and verify the database and uploads, including the mapping of `StudentProfile.userId` to non-null `resumeUrl`. The migration drops every old URL and initializes all profile keys to NULL; it does not copy files. If already applied, recovery of those links requires a pre-migration backup. Never use an external URL as an object key or fetch legacy URLs automatically.

Inventory `UPLOAD_DIR/cv/<userId>.pdf` separately (even for profiles without a URL). Arrange validated owner re-upload through the profile CV workflow and verify preview before retiring old files. Preserve `UPLOAD_DIR/applications/` on persistent storage at the configured path: historical UUID filenames still read from that directory. Check an existing submission as its owner before cutover. Block deployment if backups, legacy snapshot files or a retention/re-upload plan are missing.

Check migration history for superseded draft IDs `20261215000100` and `20261215000200` before deployment; reconcile divergence without editing applied SQL. Deploy the full pending history with `npx prisma migrate deploy` from `backend`, regenerate Prisma Client (`npx prisma generate`), and coordinate the backend and frontend release: approve, reject, close and remove require the reviewed positive `version`.

A profile upload accepts a PDF up to 5 MB and sets `StudentProfile.cvStorageKey` to `cvs/<userId>/<uuid>.pdf`. Each application gets a separate copy under `applications/<uuid>.pdf`. Replacing or deleting the profile CV leaves those copies intact. Approved employers can preview or download the submitted PDF from My Internships through Manage Applicants. Keep the application copies for as long as the submissions must remain accessible.
