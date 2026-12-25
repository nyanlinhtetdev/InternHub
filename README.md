# InternHub

We built InternHub as **Team 02** for the **Christmas Code Lab 2026** competition. Our goal was to help students, graduates and self-taught learners in Myanmar find and apply internships.

## How it works

| Role | What you can do |
| --- | --- |
| Job seeker | Search by title, location or work type, bookmark openings, upload a PDF CV, apply and track your application status. |
| Employer | Register a company, submit listings for review and manage openings. Once approved, review applicants, preview or download CVs, and select or reject candidates. |
| Administrator | Verify companies, review internship listings, investigate reports and manage user accounts. |

**Each application keeps its own copy of the CV.** If you replace or delete your profile CV, employers can still see the version you submitted for their opening.

## Tech stack

- [Frontend](frontend/) runs React, TypeScript, Vite and Tailwind CSS on Vercel.
- [Backend](backend/) runs Node.js and Express on Render, with Prisma and PostgreSQL on Neon.
- Cloudflare R2 stores private CVs. Brevo sends password reset and email verification links.

## Run locally

Install **Node.js 24** with npm and start **PostgreSQL**. You can explore listings and bookmarks without cloud credentials.

### 1. Install dependencies

```sh
git clone https://github.com/nyanlinhtetdev/InternHub.git
cd InternHub
npm --prefix backend ci
npm --prefix frontend ci
```

### 2. Configure the backend

Create a local database by running `CREATE DATABASE internhub_db;` in PostgreSQL. Copy [backend/.env.example](backend/.env.example) to `backend/.env` and set `DATABASE_URL` to your local connection string. Generate a random value for `JWT_SECRET` and paste it into the same file.

```sh
node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"
```

Keep secrets out of Git. Restart the backend whenever you change `backend/.env`.

### 3. Start the API

From the repository root, run these commands in the first terminal. The seed command adds fictional listings to your local database and is optional.

```sh
cd backend
npx prisma migrate deploy
npx prisma generate
node prisma/seed-discovery.js
npm run dev
```

### 4. Start the frontend

In a second terminal at the repository root, run `npm --prefix frontend run dev`.

Open [InternHub](http://localhost:5173), register as a job seeker and bookmark a sample listing. Check [API readiness](http://localhost:5000/api/ready) if the app cannot connect.

## Optional features

| Feature | Setup in `backend/.env` |
| --- | --- |
| CVs and applications | Configure the `R2_*` settings for a private bucket with read and write access. Upload a PDF up to 5 MB. |
| Password recovery | Set `BREVO_API_KEY` and `PASSWORD_RESET_FROM` using a verified sender. Set `FRONTEND_URL` to your frontend origin. |
| Email verification | After confirming email delivery, set `EMAIL_VERIFICATION_REQUIRED=true`. This also affects existing unverified job seekers and employers. |
| Local administrator | Set `ADMIN_NAME`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` (at least 16 characters). Run `node prisma/seed-admin.js` from `backend/`. |

## Testing and deployment

Run `npm --prefix frontend test` for Vitest and `npm --prefix backend run test:person1` for the account tests. The [CI workflow](.github/workflows/ci.yml) lists all test suites, including API integration tests with a separate PostgreSQL database.

After CI passes on `main`, [GitHub Actions](.github/workflows/cd.yml) packages the release for production approval. See the [deployment guide](docs/deployment.md) for setup, smoke tests, rollback and CV migration instructions.
