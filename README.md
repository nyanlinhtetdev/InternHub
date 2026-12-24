# InternHub

**Team 02 ** 

InternHub helps university students, graduates and self-taught learners find internships in Myanmar. All applicants use one **User** account type. Employers register their company for manual review before they can publish internships.

[Local setup](#local-setup) · [Check the app](#check-the-app) · [API reference](#api-reference) · [Team workflow](#team-workflow) · [Troubleshooting](#troubleshooting)

## Project status

The shared foundation includes registration, login, JWT authentication, role checks, profile editing, password changes and employer verification status. The team shares one frontend, one backend and one migration history. **Each developer runs a separate local PostgreSQL database.** Local accounts and uploaded files do not travel with Git.

| Area | Current scope |
| --- | --- |
| Accounts | Public signup for USER and EMPLOYER. ADMIN accounts are provisioned separately. |
| Profiles | Users can edit personal details, optional education, skills and links. Students upload a PDF CV and can set a profile image URL. |
| Employer verification | New employers start as PENDING. They may sign in. The posting API must enforce APPROVED status. |
| Other MVP work | Discovery, bookmarking, applications, employer tools and moderation are separate team modules. Confirm their status with the owners below. |

The browser holds its access token in memory and restores valid sessions using the session cookie. Students and employers can request a single-use password reset link when `BREVO_API_KEY`, `PASSWORD_RESET_FROM` and the trusted `FRONTEND_URL` are configured. Resetting the password revokes existing sessions.

## Project layout

| Path | Purpose |
| --- | --- |
| `frontend/` | React, TypeScript, Vite and Tailwind CSS |
| `frontend/src/account/` | Account forms, routes, API client and profile screens |
| `backend/` | Node.js, Express and CommonJS modules |
| `backend/src/` | Controllers, services, middleware, routes and server entry point |
| `backend/prisma/` | PostgreSQL schema and committed SQL migrations |
| `backend/src/generated/prisma/` | Generated Prisma Client. Recreate locally with Prisma. |

## Local setup

Use Git, Node.js 24 with npm, and a running PostgreSQL server. The commands below use Windows PowerShell. Run the frontend and backend in separate terminals.

### 1. Clone and install

If you already have a checkout, open its root directory and skip the first two commands.

```powershell
git clone https://github.com/nyanlinhtetdev/InternHub.git
Set-Location InternHub
npm --prefix backend ci
npm --prefix frontend ci
```

### 2. Create a local database

In pgAdmin, connect to your local server and open the Query Tool on the existing `postgres` database. Run the following SQL once. Skip it if your local `internhub_db` already exists.

```sql
CREATE DATABASE internhub_db;
```

### 3. Configure the backend

From the repository root, create your local settings without overwriting an existing file.

```powershell
if (!(Test-Path backend/.env)) {
    Copy-Item backend/.env.example backend/.env
}
```

Open `backend/.env` and update `DATABASE_URL` with your local PostgreSQL username, password, port and database name. URL-encode special characters in the password, for example `@` becomes `%40`. Keep `?schema=public`.

For a new installation, generate a unique JWT secret locally. This command copies the value to the Windows clipboard.

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(64).toString('hex'))" | Set-Clipboard
```

Paste it between the quotes for `JWT_SECRET` in `backend/.env`, save and clear the clipboard. Never share this value or commit the local file. Keep an existing development secret unless you intend to invalidate existing tokens.

| Setting | Default or use |
| --- | --- |
| `PORT` | Express port, normally `5000` |
| `JWT_EXPIRES_IN` | Token lifetime, normally `1h` |
| `FRONTEND_URL` | Local browser origin for backend configuration |
| `VITE_API_URL` | Optional API base. Defaults to `http://localhost:5000/api` in development and `/api` in production. |

The frontend defaults work locally. To override them, copy `frontend/.env.example` to `frontend/.env.local` and edit the URL. Restart Vite after changes. Keep database credentials and signing secrets out of all frontend settings.

### 4. Apply migrations and start the API

In terminal A, from the repository root, confirm that the database URL points to your own development database.

```powershell
Set-Location backend
npx prisma validate
npx prisma migrate deploy
npx prisma generate
npm run dev
```

Open [the health endpoint](http://localhost:5000/api/health). A success response confirms Express is reachable. Registration below also checks database access. Leave this terminal running.

### 5. Start the frontend

In terminal B, from the repository root, run the following command.

```powershell
npm --prefix frontend run dev
```

Open [Register](http://localhost:5173/register) or [Login](http://localhost:5173/login). If Vite prints another port, use that port. The root page may still display a placeholder.

## Check the app

Use fictitious account details. A fresh database has no shared test users.

1. Register a **User**, choose a password of at least eight characters and sign in. Confirm that the profile belongs to the new account.
2. Edit the bio and skills, save, sign out and sign in again. Check that the saved details remain. University and major are optional.
3. Change the password. Check that the new password works and the old one fails.
4. Register an **Employer** with a different email, contact name, company name, website or social URL, address and registration number. Sign in and verify that the company is PENDING.
5. Check the profile API permissions below. An employer must receive 403 on the user profile endpoint, even after company approval.

For an optional database check, run `npx prisma studio` from another backend terminal. A user registration creates a User and a StudentProfile. An employer registration creates a User and an EmployerProfile. Do not share screenshots containing credentials or password hashes.

## API reference

Default base URL is `http://localhost:5000/api`. Send JSON bodies. Protected routes expect `Authorization: Bearer <token>`.

| Method | Path relative to base | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | Check the API process |
| POST | `/auth/register` | Public | Create a USER or EMPLOYER |
| POST | `/auth/login` | Public | Return a token and account |
| GET | `/auth/me` | Signed in | Read the current identity |
| GET | `/profile` | USER | Read the user's own profile |
| PUT | `/profile` | USER | Update the user's own profile |
| PATCH | `/profile/password` | Signed in | Change the current password |

- Registration accepts `name`, `email`, `password` and `role`. EMPLOYER also requires `companyName`, `companyAddress`, `companyWebsite` and `registrationNumber`. Public registration rejects ADMIN.
- Login accepts `email` and `password`. The server determines the account role.
- Profile updates accept `name`, `phone`, `university`, `major`, `bio`, `skills` (a string array) and `profileImage`.
- Password changes require `currentPassword`, `newPassword` and `confirmPassword`.
- Missing or expired authentication returns 401. A disallowed role returns 403. Duplicate registration returns 409.

**Schema compatibility:** Prisma maps `USER` to the existing PostgreSQL enum value `STUDENT`. Use `USER` in JavaScript and API requests. The internal relation name `studentProfile` covers all job seekers, including self-taught learners.

## Team workflow

| Owner | Scope | Branch |
| --- | --- | --- |
| Person 1 | Shared setup, authentication and user profiles | `main` |
| Person 2 | Internship discovery, filters and bookmarks | `feature/internship-discovery` |
| Person 3 | Applications and status tracking | `feature/application-management` |
| Person 4 | Employer portal, listings and applicants | `feature/employer-portal` |
| Person 5 | Employer verification and moderation | `feature/admin-portal` |

For a new feature branch, substitute your assigned branch below. If it already exists, switch to it without `-c`.

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/internship-discovery
```

Before submitting changes, review the diff, build the frontend, run relevant tests and stage only intended files. Push the branch with `git push -u origin HEAD`. Open a pull request targeting `main`. Request a teammate review and check the build before merging. To update a clean feature branch, run `git fetch origin` followed by `git merge origin/main`.

**Database changes:** Agree on shared models and API contracts first. The author creates a named migration with `npx prisma migrate dev --name describe_change` in `backend`. Commit the schema and migration together. Teammates apply the committed migrations with `npx prisma migrate deploy` and regenerate the client. Never edit a previously applied migration or reset another member's database.

**Access checks:** Use `protect` before role checks. Use `authorizeRoles("USER")` for applicant-only actions and `requireApprovedEmployer` for employer posting. Check ownership of each listing or application separately. Admin approval belongs to the moderation module.

## Deployment notes

The planned stack is Vercel for the frontend, Render for Express and Neon for PostgreSQL. Verify each deployment independently.

- **Frontend:** Set Vercel's root to `frontend`, build with `npm run build` and publish `dist`. Keep `VITE_API_URL=/api` on Vercel. The rewrite in `frontend/vercel.json` forwards browser requests to Render. A direct Render URL bypasses the proxy. Test direct navigation to `/login` after deployment.
- **Backend:** Use `backend` as the service root. Configure server-only environment values and the production frontend origin. Generate Prisma Client during the build, apply migrations as a release step and start with `npm start`. Check `/api/health`.
- **Repository:** Keep real environment files, uploads, generated clients and dependencies out of Git. Commit both lockfiles and the example settings with placeholders.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Prisma P1003 | Confirm the local database exists and the spelling matches `internhub_db`. |
| Windows EPERM on Prisma generation | Stop the project's backend and Prisma Studio, regenerate the client and restart the backend. |
| Vite command lock | Reuse the running frontend terminal or stop that process before starting another. |
| Profile returns 403 | Confirm the signed-in role is USER. Employers use the employer status page. |
| Login cannot reach the API | Check the health endpoint and the API base. On Vercel, verify that `/api/health` reaches Render through the rewrite. |
| Direct Vercel links return 404 | Configure an SPA fallback to `/index.html` in the frontend project. See [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite). |

## Person 2 discovery module

After P1 setup, run from backend: `npx prisma migrate deploy`, `npx prisma generate`. For a local test database only, run `node prisma/seed-discovery.js` (fictional listings), then `node --test test/discovery.test.js`.

USER-authenticated GET /api/internships accepts title, location, workType (REMOTE/ONSITE) and page. GET /api/internships/:id returns approved or closed details with availability. Bookmark GET /api/bookmarks and PUT/DELETE /api/bookmarks/:id require a USER bearer token. Bookmark identity is the composite userId/internshipId.

P4 must coordinate the initial Internship model and migration before merging its own listing management. P3 must implement application submission and enforce active eligibility server-side; curated roles can link directly to their original source. P5 must implement POST /api/reports accepting { internshipId, reason } and authenticated authorization. The frontend report form calls this proposed contract; success requires P5 to be integrated. These modules are not implemented by Person 2.


### Private CV storage

Configure the backend R2 variables from `backend/.env.example` for a private bucket with object read and write access. Keep public access disabled. Express serves authorized PDFs, so browser access to R2 and bucket CORS are unnecessary. Run `node scripts/test-r2.js` from `backend` to check uploads, copying, replacement and cleanup with synthetic PDFs.

**Existing installation rollout:** Stop old writers. Before applying `20261222000000_profile_cv_key`, privately back up and verify the database and uploads, including the mapping of `StudentProfile.userId` to non-null `resumeUrl`. The migration drops every old URL and initializes all profile keys to NULL; it does not copy files. If already applied, recovery of those links requires a pre-migration backup. Never use an external URL as an object key or fetch legacy URLs automatically.

Inventory `UPLOAD_DIR/cv/<userId>.pdf` separately (even for profiles without a URL). Arrange validated owner re-upload through the profile CV workflow and verify preview before retiring old files. Preserve `UPLOAD_DIR/applications/` on persistent storage at the configured path: historical UUID filenames still read from that directory. Check an existing submission as its owner before cutover. Block deployment if backups, legacy snapshot files or a retention/re-upload plan are missing.

Check migration history for superseded draft IDs `20261215000100` and `20261215000200` before deployment; reconcile divergence without editing applied SQL. Deploy the full pending history with `npx prisma migrate deploy` from `backend`, regenerate Prisma Client (`npx prisma generate`), and coordinate the backend and frontend release: approve, reject, close and remove require the reviewed positive `version`.

A profile upload accepts a PDF up to 5 MB and sets `StudentProfile.cvStorageKey` to `cvs/<userId>/<uuid>.pdf`. Each application gets a separate copy under `applications/<uuid>.pdf`. Replacing or deleting the profile CV leaves those copies intact. Approved employers can preview or download the submitted PDF from My Internships through Manage Applicants. Keep the application copies for as long as the submissions must remain accessible.
