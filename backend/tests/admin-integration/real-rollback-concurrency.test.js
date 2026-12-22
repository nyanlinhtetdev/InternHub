const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { setTimeout: delay } = require("node:timers/promises");
const test = require("node:test");
const {
  prisma, createContext, createUser, createEmployer, createAdmin, createInternship, authed,
} = require("./harness");
const {
  getProfileCvDir, getProfileCvPath, getApplicationsCvDir, resolveSnapshotPath,
} = require("../../src/services/cvSnapshot.service");

const bounded = { timeout: 20000 };
const cv = Buffer.from("%PDF-1.4\nsynthetic application\n%%EOF");

async function fixture(t, status = "APPROVED", listingStatus = "APPROVED") {
  const ctx = createContext(t);
  const admin = await createAdmin(ctx);
  const owner = await createEmployer(ctx, status, "Concurrent Company");
  const listing = await createInternship(ctx, {
    employerId: owner.employerId, companyName: owner.companyName, sourceUrl: null,
    status: listingStatus, noExperienceRequired: true,
  });
  const transition = (action, reason = action) =>
    authed.patch(`/api/admin/employers/${owner.id}/${action}`, admin.token).send({ reason });
  const state = async () => ({
    profile: await prisma.employerProfile.findUniqueOrThrow({ where: { id: owner.employerId } }),
    internship: await prisma.internship.findUniqueOrThrow({ where: { id: listing.id } }),
    audits: await prisma.companyAuditLog.findMany({
      where: { employerId: owner.employerId }, orderBy: { id: "asc" },
    }),
    logs: await prisma.moderationLog.findMany({ where: { adminId: admin.id }, orderBy: { id: "asc" } }),
    applications: await prisma.application.findMany({ where: { internshipId: listing.id } }),
  });
  return { ctx, owner, admin, listing, transition, state };
}

async function applicant(t, f) {
  const student = await createUser(f.ctx);
  const previous = process.env.UPLOAD_DIR;
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "p5-cv-"));
  process.env.UPLOAD_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = previous;
    await fs.rm(dir, { recursive: true, force: true });
  });
  await fs.mkdir(getProfileCvDir());
  await fs.mkdir(getApplicationsCvDir());
  await fs.writeFile(getProfileCvPath(student.id), cv);
  return () => authed.post("/api/applications", student.token).send({ internshipId: f.listing.id });
}

// Only the synthetic target and actor can fire the trigger. Sequence increments
// survive rollback, proving that this insert (not an unrelated 500) failed.
async function withInsertFailure(f, table, run) {
  const name = "p5_fault_" + randomUUID().replaceAll("-", "");
  const { owner, admin } = f;
  const condition = table === "CompanyAuditLog"
    ? `NEW."employerId" = ${owner.employerId} AND NEW."actorId" = ${admin.id}`
    : `NEW."targetType" = 'EMPLOYER' AND NEW."targetId" = ${owner.id} AND NEW."adminId" = ${admin.id}`;
  await prisma.$transaction([
    prisma.$executeRawUnsafe(`CREATE SEQUENCE ${name}`),
    prisma.$executeRawUnsafe(`CREATE FUNCTION ${name}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        PERFORM nextval('${name}');
        RAISE EXCEPTION 'injected ${name} failure';
      END; $$`),
    prisma.$executeRawUnsafe(`CREATE TRIGGER ${name} BEFORE INSERT ON "${table}"
      FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION ${name}()`),
  ]);
  try {
    await run();
    assert.deepEqual(await prisma.$queryRawUnsafe(`SELECT is_called, last_value::int FROM ${name}`),
      [{ is_called: true, last_value: 1 }]);
  } finally {
    await prisma.$transaction([
      prisma.$executeRawUnsafe(`DROP TRIGGER ${name} ON "${table}"`),
      prisma.$executeRawUnsafe(`DROP FUNCTION ${name}()`),
      prisma.$executeRawUnsafe(`DROP SEQUENCE ${name}`),
    ]);
  }
}

for (const action of ["deactivate", "reactivate"]) {
  for (const table of ["CompanyAuditLog", "ModerationLog"]) {
    test(`REAL-ROLLBACK: ${action} on failed ${table} insert`, bounded, async t => {
      const f = await fixture(t);
      const apply = await applicant(t, f);
      await apply().expect(201);
      await f.transition("deactivate").expect(200);
      if (action === "deactivate") await f.transition("reactivate").expect(200);
      const before = await f.state();
      assert.equal(before.profile.verificationStatus, action === "deactivate" ? "APPROVED" : "DEACTIVATED");
      await withInsertFailure(f, table, async () => {
        const res = await f.transition(action).timeout(6000).expect(500);
        assert.deepEqual(res.body, { success: false, message: "Internal server error" });
        assert.deepEqual(await f.state(), before);
        assert.deepEqual(await fs.readFile(resolveSnapshotPath(before.applications[0].cvStorageKey)), cv);
      });
    });
  }
}

// A separate transaction holds the profile row. Start each HTTP request only
// once PostgreSQL confirms its predecessor is queued. The second writer/reader
// must wait behind the first, not just happen to finish later in JavaScript.
async function waiter(tx, blocker) {
  const end = performance.now() + 2500;
  do {
    const rows = await tx.$queryRaw`
      SELECT DISTINCT pid FROM pg_locks
      WHERE NOT granted AND ${blocker}::int = ANY(pg_blocking_pids(pid))`;
    if (rows.length) {
      assert.equal(rows.length, 1);
      return rows[0].pid;
    }
    await delay(10);
  } while (performance.now() < end);
  assert.fail(`No PostgreSQL waiter behind PID ${blocker}`);
}

async function ordered(owner, first, second, independent = false, holdListing = false) {
  const requests = [];
  function start(make) {
    const promise = make().timeout(8000).then(response => ({ response }), error => ({ error }));
    requests.push(promise);
    return promise;
  }
  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '2s'`;
      if (holdListing) {
        // Approval is read-only while PUBLICATION_BLOCKED. Gate its SELECT
        // in this isolated serial suite; no profile write depends on this table.
        await tx.$executeRaw`LOCK TABLE "Internship" IN ACCESS EXCLUSIVE MODE`;
      } else {
        await tx.$queryRaw`SELECT id FROM "EmployerProfile" WHERE id = ${owner.employerId} FOR UPDATE`;
      }
      const [{ pid }] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`;
      start(first);
      const firstPid = await waiter(tx, pid);
      const next = start(second);
      if (independent) await next;
      else await waiter(tx, firstPid);
    }, { timeout: 6500 });
  } finally {
    // Drain in-flight handlers after the gate commits or rolls back, before cleanup.
    await Promise.all(requests);
  }
  return (await Promise.all(requests)).map(({ response, error }) => {
    if (error) throw error;
    return response;
  });
}

function checkTransition(f, state, action, reason) {
  const [from, to] = action === "deactivate" ? ["APPROVED", "DEACTIVATED"] : ["DEACTIVATED", "APPROVED"];
  assert.equal(state.profile.verificationStatus, to);
  const audits = state.audits.filter(row => row.actorId === f.admin.id);
  assert.equal(audits.length, 1);
  assert.deepEqual(audits[0].changes, { verificationStatus: { from, to } });
  assert.equal(state.logs.length, 1);
  const log = state.logs[0];
  assert.equal(log.actionType, action.toUpperCase() + "_EMPLOYER");
  assert.equal(log.targetType, "EMPLOYER");
  assert.equal(log.targetId, f.owner.id);
  assert.equal(log.previousStatus, from);
  assert.equal(log.newStatus, to);
  assert.equal(log.reason, reason);
}

for (const action of ["deactivate", "reactivate"]) {
  test(`CONCURRENCY: two ordered ${action} requests log only the winner`, bounded, async t => {
    const f = await fixture(t, action === "deactivate" ? "APPROVED" : "DEACTIVATED");
    const results = await ordered(f.owner, () => f.transition(action, "  first  "), () => f.transition(action, "second"));
    assert.deepEqual(results.map(r => [r.status, r.body.changed]), [[200, true], [200, false]]);
    const state = await f.state();
    assert.equal(state.audits.length, 1);
    assert.deepEqual(state.internship, f.listing);
    checkTransition(f, state, action, "first");
  });
}

for (const scenario of ["profile", "approve", "reject", "apply", "submit", "close", "publish", "decision"]) {
  for (const pauseFirst of [true, false]) {
    test(`CONCURRENCY: ${scenario} ${pauseFirst ? "after" : "before"} deactivation`, bounded, async t => {
      const initial = scenario === "submit" ? "DRAFT" : scenario === "publish" ? "PENDING" : "APPROVED";
      const f = await fixture(t, "APPROVED", initial);
      const { owner, listing, admin, transition } = f;
      const base = `/api/employer/internships/${listing.id}`;
      const hasCv = scenario === "apply" || scenario === "decision";
      const apply = hasCv && await applicant(t, f);
      if (scenario === "decision") await apply().expect(201);
      const before = await f.state();
      const operations = {
        profile: () => authed.put("/api/employer/profile", owner.token).send({
          companyName: owner.companyName, companyAddress: "Mandalay", companyWebsite: "https://example.test",
          registrationNumber: "", contactName: "Updated Recruiter",
        }),
        approve: () => transition("approve"),
        reject: () => transition("reject"),
        apply,
        submit: () => authed.patch(base + "/submit", owner.token).send({
          version: listing.version, title: "Developer", location: "Yangon", workType: "REMOTE",
          description: "Build apps", requirements: "JS", deadline: "2099-04-04T08:00:00+08:00",
        }),
        close: () => authed.patch(base + "/close", owner.token).send({ version: listing.version }),
        publish: () => authed.patch(`/api/admin/internships/${listing.id}/approve`, admin.token).send({}),
        decision: () => authed.patch(`${base}/applicants/${before.applications[0].id}/status`, owner.token)
          .send({ status: "SELECTED" }),
      };
      const pause = () => transition("deactivate");
      const other = operations[scenario];
      // Publication never writes or locks the employer. Hold the later request
      // until the earlier one has completed, with the two HTTP calls overlapping.
      const independent = scenario === "publish";
      const holdPause = independent ? !pauseFirst : pauseFirst;
      const responses = await ordered(owner, holdPause ? pause : other, holdPause ? other : pause,
        independent, independent && pauseFirst);
      const [paused, result] = holdPause ? responses : responses.reverse();
      assert.equal(paused.status, 200);
      assert.equal(paused.body.changed, true);
      const state = await f.state();
      checkTransition(f, state, "deactivate", "deactivate");
      assert.equal(state.audits.length, scenario === "profile" ? 2 : 1);
      if (scenario === "profile") {
        assert.equal(result.status, 200);
        assert.equal(state.profile.companyAddress, "Mandalay");
        const edit = state.audits[pauseFirst ? 1 : 0];
        assert.equal(edit.actorId, owner.id);
        assert.deepEqual(edit.changes.companyAddress, { from: "Yangon", to: "Mandalay" });
        assert.equal(edit.changes.contactName.to, "Updated Recruiter");
        assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: owner.id } })).name, "Updated Recruiter");
      } else if (scenario === "approve" && !pauseFirst) {
        assert.equal(result.status, 200);
        assert.equal(result.body.changed, false);
      } else if (scenario === "approve" || scenario === "reject") {
        assert.equal(result.status, 409);
        assert.equal(result.body.code, pauseFirst ? "DEACTIVATED_TRANSITION_BLOCKED" : "DEACTIVATION_REQUIRED");
      } else if (scenario === "publish") {
        assert.equal(result.status, 409);
        assert.equal(result.body.code, "PUBLICATION_BLOCKED");
      } else if (scenario === "apply") {
        assert.equal(result.status, pauseFirst ? 404 : 201);
        assert.equal(state.applications.length, pauseFirst ? 0 : 1);
        if (!pauseFirst) assert.equal(state.applications[0].status, "SUBMITTED");
      } else if (scenario === "decision") {
        assert.equal(result.status, pauseFirst ? 403 : 200);
        assert.equal(state.applications.length, 1);
        const [row] = state.applications;
        if (pauseFirst) assert.deepEqual(row, before.applications[0]);
        else {
          assert.equal(row.status, "SELECTED");
          assert.equal(row.decidedById, owner.id);
          assert.equal(row.cvStorageKey, before.applications[0].cvStorageKey);
        }
      } else {
        assert.equal(result.status, pauseFirst ? 403 : 200);
      }
      if (!pauseFirst && (scenario === "submit" || scenario === "close")) {
        assert.equal(state.internship.status, scenario === "submit" ? "PENDING" : "CLOSED");
        assert.equal(state.internship.version, listing.version + 1);
      } else assert.deepEqual(state.internship, listing);
      if (hasCv) {
        assert.deepEqual(await fs.readdir(getApplicationsCvDir()), state.applications.map(a => a.cvStorageKey));
        for (const row of state.applications) assert.deepEqual(await fs.readFile(resolveSnapshotPath(row.cvStorageKey)), cv);
      } else assert.deepEqual(state.applications, []);
    });
  }
}
