# InternHub employer portal requirements

**Owner** — Person 4 · **Branch** — `employer-portal` · **Last verified** — December 20, 2026

## Development tracker

### Company profiles for job seekers

- Signed-in USER accounts can open `/companies/:id` from an internship's company name or its View company profile action. The corresponding API is GET `/api/companies/:id?page=1`.
- Employers can use Company Profile → Preview public profile at `/employer/company/preview`. The owner-only GET `/api/employer/profile/preview` derives the company from the session, uses the same public-field projection and listing rules, and clearly marks unapproved profiles as private previews rather than publishing them.
- Only approved companies with active employer accounts are visible. The response projects company name, address, website and verification status, plus paginated approved internships with future deadlines. It excludes registration numbers, account/contact data, audit records, analytics and applicants. Curated listings without an employer account have no company-profile link.
- The current schema has no public company logo or introduction fields; the page uses company initials and existing company details. No migration is required.

### Analytics update

- GET `/api/employer/analytics?days=30&internshipId=<owned-id>` requires an employer session. `days` accepts 7 or 30; omitting the internship returns all owned listings. Other employers' listings return 404.
- Reports cover submission dates from the first day's midnight in Asia/Yangon through the response snapshot. Daily buckets include zero-application days. Summary and table show current application statuses for that submission period, not historical status transitions.
- Application metrics include owned APPROVED/CLOSED listings and require current company approval, matching applicant access. Unapproved companies can see their inventory with unavailable application metrics. Active listings, listing statuses and deadlines are current snapshots.
- The analytics page includes date and internship filters, application totals, daily trends, status distribution, listing performance, applicant links and CSV export. No view or conversion data is fabricated. CSV contains listing aggregates rather than applicant identities. No schema migration is needed.

**Phase 11 integrated.** Approved employers can review applicants by internship and access submitted CVs.

| Order | Development task | Status |
|---|---|---|
| 1 | Review and finalize requirements | ✅ Complete |
| 2 | Set up backend testing infrastructure | ✅ Complete |
| 3 | Implement company profile backend using TDD | ✅ Complete |
| 4 | Update Prisma schema for drafts and versioning | ✅ Complete |
| 5 | Implement internship management backend using TDD | Complete |
| 6 | Implement dashboard statistics backend | Complete |
| 7 | Set up frontend testing infrastructure | Complete |
| 8 | Implement employer layout and routing | Complete |
| 9 | Implement dashboard and company profile UI | Complete |
| 10 | Implement internship management UI | Complete |
| 11 | Integrate applicant management and private CV access | Implemented |
| 12 | Complete end-to-end testing | Planned |

GitHub Actions can be introduced now that the first test suite is working. CI setup remains optional and is still pending.

### Phase 10 handoff

- [x] [My Internships](frontend/src/employer/EmployerInternships.tsx) supports filtered list and detail URLs, pagination and confirmed state changes. The [editor](frontend/src/employer/InternshipEditor.tsx) uses local deadlines, saves incomplete drafts and reuses the saved ID on submission retry. Stale saves preserve input until explicit reload.
- [x] All 30 frontend tests and 69 backend tests passed locally, along with frontend lint and production build. Headless Chrome checked desktop and mobile views, conflict handling, Myanmar time conversion and submission retry using mocked API responses.
- [x] APP-06 is covered by [listing tests](frontend/src/employer/EmployerInternships.test.tsx). Eligible listings link to the authorized application API. Employer views use submitted snapshots.
- [x] Phase 11 integrates the application records, employer dashboard counts, applicant management and private CV access. Discovery closure checks and admin review remain tracked separately.

### Phase 9 handoff

- [x] Dashboard loads the five counts and recent listings from the employer dashboard API. Company Profile supports the dedicated edit URL, validation, cancel, save and explicit resubmission. Verification refreshes on entry and focus.
- [x] All 17 frontend tests, lint and the production build passed. Local headless Chrome checks used mock API responses at desktop and mobile widths. Verified keyboard menu, edit, save and resubmission. Deployed cookies and live data remain for end-to-end testing.
- [x] Phase 10 connected the dashboard links to the internship pages.

### Phase 8 handoff

- [x] [Employer layout](frontend/src/employer/EmployerLayout.tsx) and [routing tests](frontend/src/employer/EmployerRoutes.test.tsx) cover the employer entry points, role guards, keyboard navigation, nested session restoration, token renewal, settings, password change and logout. All 12 frontend tests, lint and the production build passed.
- [x] Phase 9 dashboard and dedicated company edit route implemented and browser checked.
- [x] Phase 10 replaced the internship placeholder with list, create, detail and edit pages.

### Phase 7 handoff

- [x] Vitest runs React Testing Library and user-event in jsdom. The two [company editor tests](frontend/src/employer/CompanyEditor.test.tsx) cover cancellation and retry after a failed authenticated save. Frontend lint and production build passed.
- [x] Use [server and apiUrl](frontend/src/test/server.ts) with MSW handlers registered via server.use() before rendering. Tests target https://internhub.test/api. Unmocked HTTP requests fail the test. [Setup](frontend/src/test/setup.ts) cleans up rendered components, resets handlers and restores the root URL after each test.
- [x] NAV-01 now passes in jsdom. Browser cookies still require end-to-end verification.

From the repository root on a fresh checkout, install dependencies with `npm.cmd --prefix frontend ci`. No running API or database is required.

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run test:watch
npm.cmd --prefix frontend run lint
npm.cmd --prefix frontend run build
```

### Phase 6 handoff

- [x] GET `/api/employer/dashboard` requires an employer bearer token. All 69 backend tests passed locally, including three [dashboard tests](backend/tests/employer/integration/dashboard.test.js).
- [x] The response includes `success`, `companyName`, `verificationStatus`, `canCreateDraft`, `canSubmit`, `counts` and `recent`. Counts cover active, pending, drafts, closed and expired. Active requires current company approval and an approved listing with a future deadline. Only elapsed approved listings count as expired.
- [x] Recent includes up to five owned posts across all states, newest creation first with descending ID as the tie-breaker. Each includes id, title, deadline, createdAt, status, displayStatus, version and actions.
- [x] Phase 9 renders the verification notice, counts, links and empty state.

### Phase 5 handoff

- [x] All 66 backend tests passed locally, including six new [internship API tests](backend/tests/employer/integration/internships.test.js). No new migration required.
- [x] Employer APIs enforce ownership and current permissions. Keep UI and cross-module checks pending until their own phases.
- [x] The entire row opens details from My Internships and Recent internships. Show management actions only on the detail page. Show Edit for drafts, Withdraw & Edit for pending and Revise & Edit for rejected. Confirm withdrawal, closing and deletion. Wait for a successful withdrawal or revision before opening the editor. Approved posts never show Edit.
- [ ] On a 409 reload the current listing separately, preserve unsaved form input and explain the current status. Never retry automatically with a newer version.

### Phase 4 handoff

- [x] Applied `20261219100000_internship_drafts_and_version` to local development and test databases. Regenerated Prisma Client and verified all five existing listing statuses and field values survived the test migration. Neon was untouched.
- [x] Passed 60 backend tests including four [draft schema tests](backend/tests/employer/integration/draftSchema.test.js) for privacy, curated defaults, missing fields and competing writes.
- [x] Phase 5 explicitly sets DRAFT. PostgreSQL keeps the PENDING default and requires non-null publication fields outside drafts. Validate nonblank values and a future deadline before submission. Version increments are explicit in each conditional write.
- [ ] Before deployment, apply pending migrations to Neon. Share the nullable fields and version contract with discovery, applications and admin owners.

### Phase 3 handoff

- [x] Read and update the signed-in employer's own profile and handle rejected-company resubmission. See [integration tests](backend/tests/employer/integration/profile.test.js).
- [x] Profile edits preserve approval and listing visibility. The API logs actual changes and rejected-company resubmissions.
- [x] Verified 13 employer tests and 43 existing backend tests. Frontend production build and targeted ESLint checks passed.
- [x] The company editor is available through the portal.
- [ ] Coordinate audit history and manual deactivation with Person 5, discovery with Person 2 and application eligibility with Person 3.

An employer can maintain a company profile, prepare an internship privately, submit it for review, and manage applicants from that internship. The portal uses the same website and sign-in system as the job seeker and admin areas.

Each checkbox describes observable behavior. Check it when the behavior works and its tests pass. Keep the IDs in test names so a failed test points back to a requirement. Unchecked items include existing behavior that needs regression coverage.

## 1. Decisions and assumptions

### Agreed workflow

- Approved companies can update their profiles immediately and keep `APPROVED`. Admins can inspect the change history and manually deactivate a company. This policy applies to company profiles only.
- Employers edit drafts. They withdraw pending posts before the editor opens. Approved content stays locked.
- Every listing has an integer `version`. An admin can approve only the exact version they reviewed.
- **Manage Applicants** opens the applicants for one internship. There is no separate all-applicants page in the first release.
- Closing a listing stops new applications and preserves existing ones.

### Working defaults for implementation

| Decision | Suggested behavior |
|---|---|
| Unverified companies | Allow private drafts and company profile edits. Require approval to submit, manage live listings or access applicants. |
| Draft completeness | Require only a nonblank title to save. Validate all publication fields on submission. |
| Rejected listings | Allow revision through a draft. Retain the rejection reason when the admin module supplies one. |
| Work types | Start with `REMOTE` and `ONSITE`, the two values supported by the current schema and discovery filters. |
| Corrections after approval | Close the listing and submit a new one. No reopening or in-place edits in the first release. |
| Applicant decisions | Use Person 3's shared application statuses and transition rules. Only SUBMITTED applications can transition to SELECTED or REJECTED. |

## 2. Portal access, navigation and account settings

**User story** — As an employer, I want to reach my recruitment workspace after login and see which actions are available to my company.

- [x] **NAV-01** An employer who signs in or visits `/` reaches `/employer/dashboard`, including pending and rejected employers. Wait for session restoration before deciding where to redirect.
- [x] **NAV-02** The logo and Dashboard link open the dashboard. The employer portal root `/employer` opens the dashboard, which displays company verification status. Guest, job seeker and admin landing behavior remains unchanged.
- [x] **NAV-03** A signed-out visitor opening an employer URL reaches login. A signed-in job seeker or admin reaches their own home. Neither sees employer data.
- [x] **NAV-04** The shared layout offers Dashboard, My Internships, Post Internship, Company Profile, Settings and Sign Out. Show the current section and provide keyboard-accessible mobile navigation. Keep visible focus outlines and omit hover underlines throughout the employer portal.
- [x] **NAV-05** A refresh on an authorized nested page restores the same page when the session is valid. Use the shared API client for token renewal and sign-out.
- [x] **ACC-01** `/employer/settings` shows the contact name, work email and a link to the existing change-password flow. Keep email read-only.
- [x] **ACC-02** Signing out clears the current session. Protected pages remain inaccessible after Back or refresh. A successful password change follows the existing sign-in-again flow.
- [ ] **UI-01** Each data page handles loading, no results and request failure separately. Allow retry, retain unsaved input after failed saves and prevent duplicate submissions while a request is pending.

## 3. Company profile and verification

**User story** — As an employer, I want to keep my company information current without waiting for another approval. As an admin, I want to see what changed and deactivate a company if necessary.

- [x] **CO-01** `/employer/company` displays the signed-in employer's company name, address, website or social URL, optional registration number, contact name, work email, registration date and verification status.
- [x] **CO-02** `/employer/company/edit` prefills the editable details. Require nonblank company name, contact name and address, and a valid HTTP(S) website or social URL. Cancel leaves persisted data unchanged.
- [x] **CO-03** Save only allowed fields. The server derives identity from the session and prevents changes to ownership, role or approval through profile input.
- [x] **CO-04** Show an under-review notice for `PENDING`, a verified badge for `APPROVED`, and corrective instructions for `REJECTED`. If status cannot be loaded, show Retry and withhold approval-only actions.
- [x] **CO-05** Fetch current verification on entry and tab focus. Reflect admin decisions without forcing logout. The API checks current permissions on every protected action.
- [x] **CO-06** Valid edits to company name, address, website, registration number or contact name take effect immediately. Preserve the current verification status. An approved employer keeps posting and applicant access. Existing listings, bookmarks and applications remain available under their normal rules. No review confirmation or resubmission is required.
- [x] **CO-07** A rejected company can correct details and explicitly resubmit. Only admins can approve or reject. A company resubmission never approves a listing.
- [x] **CO-08** Save each successful profile change and its audit entry in one transaction. Record company ID, actor ID, timestamp and the old and new values of changed fields only. Skip unchanged or failed saves. Exclude passwords, tokens and unrelated account data.
- [ ] **CO-09** (Person 5) Admins can inspect a company's audit history newest first, including who changed each field and when. Employers cannot alter or delete audit history. Restrict the audit history endpoint to admins.
- [ ] **CO-10** (Person 5) Only an explicit admin deactivation can withdraw an approved company's verification. Record the admin action in the audit log. While deactivated, block recruitment actions and new applications, hide the company's listings from discovery and preserve existing records. A profile edit, including a concurrent save, must never undo deactivation.

## 4. Dashboard

- [x] **DASH-01** Show the company name, verification notice and actions available for that company. Unverified employers can save drafts and see why submission is unavailable.
- [x] **DASH-02** Count only owned listings. Active means approved with a future deadline and a verified company. Show pending review, drafts, closed and expired separately.
- [x] **DASH-03** Show up to five most recently created internships with status and links to details. View All opens My Internships. A company with no listings sees a create-draft action.
- [x] **DASH-04** After application integration, approved companies see total applications, submissions awaiting initial review and five recent applications linked to their respective listings. Count applications, so two submissions from one person to different listings count twice.
- [x] **DASH-05** Omit applicant metrics until real data is available. Never expose applicant information or counts to unverified employers.

## 5. Recruitment management

### My Internships

- [x] **LIST-01** `/employer/internships` lists only internships owned by the signed-in employer profile. Never infer ownership from a company name or claim unowned curated listings.
- [x] **LIST-02** Support title search, filtering by status, newest first and ten results per page. Changing filters resets pagination. Returning from details restores the previous filters and page.
- [x] **LIST-03** Show title, location, work type, deadline and status. Make each row a keyboard-accessible link with a pointer cursor. Keep management actions on the detail page. Omit missing draft details. Show applicant counts and Manage Applicants when eligible.
- [x] **LIST-04** `/employer/internships/:id` shows the saved content, status and permitted actions. The server enforces the same ownership and state rules for direct requests.

### Drafts and submission

- [x] **DFT-01** `/employer/internships/create` offers Save as Draft and Submit for Review. A title-only save creates a private `DRAFT` at version 1. The server supplies the employer profile ID and company name.
- [x] **DFT-02** `/employer/internships/:id/edit` loads an owned draft. Saving and reopening preserves the entered values. Direct edit URLs for other states show the current status and safe next action.
- [x] **DFT-03** The owner can delete a draft after confirmation. Cancel keeps it. Published, closed and submitted listings cannot be permanently deleted by employers.
- [ ] **DFT-04** Drafts never appear in job seeker searches, public details, saved-listing content or the admin review queue.
- [x] **SUB-01** Submission requires current company approval, title, location, supported work type, description, requirements and a future deadline. Display field errors without losing input.
- [x] **SUB-02** Validate again on the server. Save valid content and transition to `PENDING` together. Submitting directly from creation must not leave duplicate listings. Interpret input in Myanmar time (Asia/Yangon, UTC+06:30), store the corresponding UTC instant and display deadlines in Myanmar time on every device.
- [x] **SUB-03** Pending listings show Withdraw & Edit. Explain that the listing leaves the review queue and requires resubmission. Cancel does nothing. Only open the editor after the server confirms withdrawal to `DRAFT`.
- [x] **SUB-04** Revise & Edit returns a rejected listing to draft. Resubmission follows the same validation and review rules as a new submission.
- [x] **SUB-05** Approved, closed, removed and expired listings cannot be edited. Hiding buttons and directly calling the API must produce consistent results.

### Lifecycle and visibility

| Current state | Allowed action | Result |
|---|---|---|
| DRAFT | Owner saves, submits or deletes | DRAFT, PENDING or deleted |
| PENDING | Owner withdraws | DRAFT |
| PENDING | Admin approves or rejects the reviewed version | APPROVED or REJECTED |
| REJECTED | Owner starts revision | DRAFT |
| APPROVED, deadline in future | Owner closes after confirmation | CLOSED |
| APPROVED, deadline reached | Time passes | Display Expired without changing the enum |
| CLOSED or expired | Approved owner reviews existing applicants | Listing stays unavailable for new applications |
| REMOVED | Admin moderation applies | No employer edits or applicant access |

- [ ] **CLS-01** Closing requires confirmation, removes the listing from active discovery and keeps existing applications and bookmarks. Cancelling leaves it active.
- [ ] **CLS-02** Authorized job seekers can open closed or expired details through a saved link. Show Applications Closed and disable Apply. The application API rejects new submissions even if the job seeker loaded the page before closure.
- [ ] **CLS-03** Drafts and rejected posts with past deadlines can be corrected before submission. Pending posts past deadline cannot be approved and can be withdrawn for correction.

### Concurrent edits and moderation

- [ ] **VER-01** Return the listing version with employer and admin detail responses. The client sends the version originally displayed when requesting a change. Reject missing or invalid versions.
- [ ] **VER-02** Check the expected version, permitted current status and ownership where applicable in the same database write. Increment the version once for each successful content or status change. A failed write leaves the listing unchanged.
- [x] **VER-03** If approval wins before withdrawal, show the approved listing and explain why editing is unavailable before opening the editor. If withdrawal wins, the admin cannot approve the draft.
- [ ] **VER-04** If the admin reads version 1, the employer withdraws, edits and resubmits, approval of version 1 fails even though the listing is pending again. Require a fresh review. Never silently retry approval with a newer version.
- [ ] **VER-05** When two tabs save the same version, only one succeeds. Preserve the other tab's unsaved input and offer to reload the current record. Two simultaneous admin decisions also produce only one successful change.

## 6. Applicants by internship

The shared application API uses `SUBMITTED` followed by a final `SELECTED` or `REJECTED` decision. Employers review the submitted profile and PDF snapshot.

- [x] **APP-01** Manage Applicants opens `/employer/internships/:id/applicants`. Show the internship title, status, deadline, total applications and a return link to My Internships.
- [x] **APP-02** Show only this internship's applicants with name, date applied and status. Support name search, status filter, pagination and an empty state.
- [x] **APP-03** Open applicant details in a side panel. Show submitted information and authorized CV access when available. Closing the panel preserves the current list position and filters.
- [x] **APP-04** Allow valid application status changes. Persist the decision and update the list, dashboard counts and job seeker's application history. Reject invalid transitions without changing the previous status.
- [x] **APP-05** Approved employers can continue reviewing after closure or expiry. Verify company ownership and that the application belongs to the requested internship on every read, update and CV request.
- [x] **APP-06** Use the shared application API. Do not expose a job seeker's private profile or reuse the account owner's personal CV endpoint for employer access.

## 7. API and database agreement

Proposed Express routes share the prefix `/api/employer`. Reuse the existing authenticated request helper, JWT middleware and server-side employer profile lookup.

| Methods | Relative path | Purpose |
|---|---|---|
| GET | `/dashboard` | Company-specific summary |
| GET, PUT | `/profile` | Read or update the signed-in company's details |
| POST | `/profile/resubmit` | Request another company review |
| GET, POST | `/internships` | List owned records or create a draft |
| GET, PUT, DELETE | `/internships/:id` | Read one listing, edit a draft or delete a draft |
| PATCH | `/internships/:id/:action` | Use `submit`, `withdraw`, `revise` or `close` as the final path segment |
| GET | `/internships/:id/applicants` | List applicants for one internship |
| GET | `/internships/:id/applicants/:applicationId` | Read a submitted application |
| GET | `/internships/:id/applicants/:applicationId/cv` | Read the submitted PDF after checking ownership |
| PATCH | `/internships/:id/applicants/:applicationId/status` | Record a hiring decision |

- [x] **API-01** Test missing authentication (401), wrong role or missing company approval (403), absent or other-company resources (404), invalid inputs (400) and stale versions or invalid state transitions (409). Provide a useful message without disclosing another company's data.
- [x] **API-02** For Submit for Review on a new form, create the draft once, then submit its returned ID and version. If submission fails, retain the saved draft and reuse its ID on retry.
- [x] **DB-01** Reuse the existing nullable `employerId` relation and index. Keep legacy curated listings working. Newly created employer listings always have an owner.
- [x] **DB-02** Add `DRAFT` and an integer `version` initialized to 1. Explicitly create employer drafts as DRAFT. Preserve existing statuses and the current database default for other creation paths.
- [x] **DB-03** Support incomplete drafts by allowing missing location, work type, description, requirements and deadline. Require them before submission. Test that discovery never exposes incomplete drafts and existing complete listings remain usable.
- [x] **DB-04** Apply new migrations to a dedicated test database with existing sample listings. Verify row preservation and regenerate Prisma Client. Team coordination remains tracked in the Phase 4 handoff.

## 8. How to use this document for TDD

Plan the whole module now. Pick one behavior, write a failing test, run it, implement the smallest change that passes, then refactor and rerun relevant tests. A test must fail for the expected behavior before its implementation is meaningful.

| Test level | Proposed tools | Example coverage |
|---|---|---|
| Backend unit | Existing Node.js test runner and strict assertions | Submission validation, lifecycle and eligibility rules |
| Backend integration | Node.js test runner, Supertest, Prisma and isolated PostgreSQL | Role checks, ownership, persistence and competing writes |
| Frontend component | Vitest, React Testing Library, user-event, jsdom and MSW | Navigation, forms, disabled actions and conflict messages |
| Browser | Playwright | Sign in, draft, submit, withdraw, revise, close and review applicants |
| Continuous integration | GitHub Actions | Run stable suites on pull requests as they become available |

### Phase 5 internship API contract

All paths below use the `/api/employer` prefix. A listing includes `version`, persisted `status`, computed `displayStatus` and permitted `actions`. Eligible listings include `applicantCount`.

- `GET /internships?title=dev&status=DRAFT&page=1` returns `{ success, items, total, page, pageSize }`. Omit filters for all owned posts. APPROVED filters future deadlines and EXPIRED filters elapsed approved listings.
- `POST /internships` creates a draft (201). `GET /internships/:id` reads it. `PUT /internships/:id` saves supplied draft fields with the displayed version. Each returns `{ success, internship }`.
- Content fields are title, location, workType, description, requirements and deadline (ISO timestamp with offset or Z). Only title is required to create a draft. Send null to clear optional text, work type or deadline.
- `PATCH /internships/:id/submit` accepts version plus optional content and validates the merged listing before saving and entering review. On a new form create once, retain the returned ID and version, then submit. On validation errors use `fields` and retry against that same draft.
- PATCH actions withdraw, revise and close take only `{ version }`. DELETE on the listing also takes `{ version }` and returns `{ success, deleted }`.

### Phase 3 profile API contract

All three routes require an employer bearer token and return `{ success: true, profile }` on success. The profile includes `contactName`, `email`, `companyName`, `companyAddress`, `companyWebsite`, `registrationNumber`, `verificationStatus` and `createdAt`.

- `GET /api/employer/profile` reads the current profile even when the session still contains an older verification status.
- `PUT /api/employer/profile` requires contact name, company name, address and website. Omit the registration number to keep it or send null or a blank string to clear it. Save valid changes immediately, preserve verification and return the updated profile. No review confirmation flag is required.
- `POST /api/employer/profile/resubmit` requires no body. Only rejected companies can return to pending. A second submission returns 409.

**CO-01 — Retrieve the signed-in employer's company**

- **Given** two employers with the same company name and distinct addresses, one pending and one approved.
- **When** the pending employer calls `GET /api/employer/profile` with a valid bearer token.
- **Then** return 200, their own company and contact details, their pending status and registration date. Exclude the other employer's information, password hashes and session credentials.
- Repeat without credentials (401) and as a job seeker (403). Start with one failing case and add the others as each behavior passes.

### First frontend routing test for Phase 8

**NAV-01 — Pending employer reaches the dashboard**

- **Given** the shared session API restores an employer whose company is pending.
- **When** the employer visits `/`.
- **Then** the URL becomes `/employer/dashboard`, the page shows Under review and the employer cannot submit an internship.

### Admin module handoff

Person 4 records profile changes and resubmissions in `CompanyAuditLog`. Profile saves preserve verification, including a deactivation performed elsewhere. Person 5 owns admin audit views, access controls, deactivation and reactivation endpoints, and logging those decisions. No admin routes or screens are included in the employer module.

Apply migration `20261219090000_company_audit_log` before deploying the updated API.

### Integration decisions before release

- **People 2, 3 and 5** — Discovery hides listings during deactivation. Apply the same rule to future application submissions (CO-10). Preserve the company name stored on approved listings as a snapshot.
- **Person 5** — Admin approval and rejection must use the version displayed to the reviewer. Test the complete VER-04 sequence when the admin API is available.
- **Person 3** maintains the shared application contract and decision transitions.

### Running the backend tests

From the repository root, install backend dependencies with `npm.cmd --prefix backend ci` on a fresh checkout. Create the separate local PostgreSQL database once with `CREATE DATABASE internhub_test;` in pgAdmin if it does not already exist.

The test harness reuses credentials from a local `DATABASE_URL` pointing to `internhub_db` and switches only the test process to `internhub_test`. Alternatively set `TEST_DATABASE_URL` to a local PostgreSQL URL ending in `/internhub_test?schema=public`. Remote targets and other database names are rejected. Keep credentials out of Git.

```powershell
# After a fresh checkout or a migration change
npm.cmd --prefix backend run test:employer:setup

# During each TDD cycle
npm.cmd --prefix backend run test:employer
```

The setup command applies committed migrations and generates Prisma Client. The tests exercise the existing authentication routes through Supertest and remove only their own fixtures. New integration tests should import the employer harness before loading application code. Do not check off an entire feature based on these infrastructure checks.

Use a dedicated local `internhub_test` database or disposable CI PostgreSQL instance. Refuse destructive test setup against development or hosted application databases. Run existing account and discovery regression tests alongside the employer suite before merging.
