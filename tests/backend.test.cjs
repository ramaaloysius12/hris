/*
 * Focused server logic tests. Supabase, auth, Next cache, and redirects are mocked.
 * No environment file is loaded and no live database or network is used.
 * Run: node --test tests/backend.test.cjs
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");

const projectRoot = path.resolve(__dirname, "..");
const projectRequire = createRequire(path.join(projectRoot, "package.json"));
const ts = projectRequire("typescript");
const ID = "22222222-2222-4222-8222-222222222222";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const plain = (value) => JSON.parse(JSON.stringify(value));
const quickInput = {
  job_id: ID,
  full_name: "  Rama   Pratama  ",
  major: "Teknik Komputer & Jaringan",
  job_title: "Admin Gudang",
};
const activeJob = {
  id: ID,
  title: "Admin Gudang",
  is_active: true,
  deadline: null,
};
const jobResponse = (overrides = {}) => ({ data: { ...activeJob, ...overrides }, error: null });
const hasMutation = (query) => ["insert", "update", "delete", "rpc"].some((method) => method in query);
const jobInput = {
  title: "Staff Admin",
  department: "Operasional",
  location: "Bandung",
  employment_type: "full_time",
  summary: "Mengelola administrasi harian.",
  requirements_text: "- Teliti\n- Menguasai Excel",
  deadline: "2028-02-29",
  is_active: true,
};

function createHarness() {
  const cache = new Map();
  const state = {
    env: {
      NEXT_PUBLIC_HR_WHATSAPP: "6281234567890",
      NEXT_PUBLIC_COMPANY_NAME: "CV Kunikita Persada",
    },
    admin: { id: ADMIN_ID, role: "hr_admin", is_active: true },
    user: { id: ADMIN_ID },
    authError: null,
    denyAdmin: false,
    clientUnavailable: false,
    clientCalls: 0,
    signOutCalls: 0,
    responses: [],
    rpcError: null,
    queries: [],
    invalidations: [],
  };

  async function createClient() {
    state.clientCalls++;
    if (state.clientUnavailable) throw new Error("Unavailable test connection");
    return {
      auth: {
        getUser: async () => ({ data: { user: state.user }, error: state.authError }),
        signInWithPassword: async () => ({ data: { user: state.user }, error: state.authError }),
        signOut: async () => { state.signOutCalls++; return { error: null }; },
      },
      async rpc(name, args) {
        state.queries.push({ rpc: name, args });
        return { error: state.rpcError };
      },
      from(table) {
        const query = { table };
        const chain = {};
        for (const name of ["select", "eq", "insert", "update", "delete"]) {
          chain[name] = (...args) => { query[name] = args; return chain; };
        }
        for (const name of ["single", "maybeSingle"]) {
          chain[name] = async () => {
            state.queries.push(query);
            if (!state.responses.length) throw new Error("Unexpected database query in test");
            return state.responses.shift();
          };
        }
        return chain;
      },
    };
  }

  const mocks = {
    "next/cache": { revalidatePath: (...args) => state.invalidations.push(args) },
    "next/navigation": { redirect: (url) => { throw new Error(`REDIRECT ${url}`); } },
    "@/lib/supabase/server": { createClient },
    "@/lib/auth/admin": {
      requireHrAdmin: async () => {
        if (state.denyAdmin) throw new Error("ACCESS_DENIED");
        return state.admin;
      },
    },
  };

  function load(relativePath) {
    const filename = path.resolve(projectRoot, relativePath);
    if (cache.has(filename)) return cache.get(filename).exports;
    const compiledModule = { exports: {} };
    cache.set(filename, compiledModule);
    const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
    }).outputText;
    const resolveImport = (specifier) => {
      if (mocks[specifier]) return mocks[specifier];
      if (specifier.startsWith("@/")) return load(`src/${specifier.slice(2)}.ts`);
      return projectRequire(specifier);
    };
    vm.runInNewContext(code, {
      module: compiledModule,
      exports: compiledModule.exports,
      require: resolveImport,
      process: { env: state.env },
      console: { ...console, error() {} },
      URL, Intl, Date, Map,
    }, { filename });
    return compiledModule.exports;
  }

  return { state, load };
}

test("WhatsApp form prepares only name, major and one selected position", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  h.state.responses = [jobResponse()];
  const result = await submitQuickApplicationAction(quickInput);
  assert.equal(result.success, true);
  const url = new URL(result.data.whatsappUrl);
  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/6281234567890");
  const message = url.searchParams.get("text");
  assert.match(message, /Nama lengkap: Rama Pratama/);
  assert.match(message, /Jurusan: Teknik Komputer & Jaringan/);
  assert.match(message, /Posisi yang dilamar: Admin Gudang/);
  assert.match(message, /Hormat saya,\nRama Pratama$/);
  assert.equal(h.state.clientCalls, 1);
  assert.equal(h.state.queries.length, 1);
  assert.equal(h.state.queries[0].table, "job_openings");
  assert.deepEqual(plain(h.state.queries[0].eq), ["id", ID]);
  assert.doesNotMatch(message, /Email:|WhatsApp: /);
  assert.ok(!h.state.queries.some(hasMutation));
  assert.equal(h.state.responses.length, 0);
  assert.equal(h.state.invalidations.length, 0);
});

test("Quick apply rejects malformed, missing and overlong input", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  const invalid = [null, undefined, { ...quickInput, full_name: "" },
    { ...quickInput, major: 123 }, { ...quickInput, major: "x".repeat(101) },
    { ...quickInput, job_id: "invalid" }, { ...quickInput, job_id: null },
    { ...quickInput, job_id: undefined }, { ...quickInput, job_title: "" }];
  for (const input of invalid) {
    const result = await submitQuickApplicationAction(input);
    assert.equal(result.success, false);
    assert.equal(result.data, undefined);
  }
  assert.equal(h.state.clientCalls, 0);
});

test("HR phone formats normalize and missing or invalid configuration returns a failure", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  h.state.responses = [jobResponse()];
  const baseline = await submitQuickApplicationAction(quickInput);
  for (const phone of ["081234567890", "+62 812-3456-7890"]) {
    h.state.env.NEXT_PUBLIC_HR_WHATSAPP = phone;
    h.state.responses = [jobResponse()];
    assert.equal((await submitQuickApplicationAction(quickInput)).data.whatsappUrl, baseline.data.whatsappUrl);
  }
  const readsBeforeInvalidConfiguration = h.state.clientCalls;
  for (const phone of ["", undefined, "abc6281234567890", "123"]) {
    h.state.env.NEXT_PUBLIC_HR_WHATSAPP = phone;
    assert.equal((await submitQuickApplicationAction(quickInput)).success, false);
  }
  assert.equal(h.state.clientCalls, readsBeforeInvalidConfiguration);
});

test("Legacy database titles produce exactly one selected position in WhatsApp", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  const cases = [
    ["Staff Administrasi & Operasional", "Staff Operasional"],
    ["Staff Administrasi dan Operasional", "Staff Operasional"],
    ["Staff Administrasi and Operasional", "Staff Operasional"],
    ["Digital Marketing & Social Media Specialist", "Digital Marketing"],
    ["Digital Marketing dan Social Media Specialist", "Digital Marketing"],
    ["Digital Marketing and Social Media Specialist", "Digital Marketing"],
  ];
  for (const [storedTitle, selectedTitle] of cases) {
    h.state.responses = [jobResponse({ title: storedTitle })];
    const result = await submitQuickApplicationAction({ ...quickInput, job_title: selectedTitle });
    assert.equal(result.success, true, storedTitle);
    const message = new URL(result.data.whatsappUrl).searchParams.get("text");
    assert.deepEqual(message.split("\n").filter((line) => line.startsWith("Posisi yang dilamar:")),
      [`Posisi yang dilamar: ${selectedTitle}`]);
    assert.match(message, /Jurusan: Teknik Komputer & Jaringan/);
  }
  assert.equal(h.state.queries.filter((query) => query.rpc === "record_whatsapp_application").length, 0);
  assert.equal(h.state.responses.length, 0);
});

test("A client cannot submit combined positions or impersonate another job title", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  for (const job_title of ["Staff Operasional & Digital Marketing", "Staff Operasional dan Digital Marketing"]) {
    const result = await submitQuickApplicationAction({ ...quickInput, job_title });
    assert.equal(result.success, false);
    assert.equal(result.data, undefined);
  }
  assert.equal(h.state.clientCalls, 0);
  h.state.responses = [jobResponse({ title: "Staff Administrasi & Operasional" })];
  const forged = await submitQuickApplicationAction({ ...quickInput, job_title: "Digital Marketing" });
  assert.equal(forged.success, false);
  assert.equal(forged.data, undefined);
  assert.ok(h.state.queries.every((query) => !hasMutation(query)));
});

test("Unavailable, closed, expired or unresolved combined jobs never create a WhatsApp URL", async () => {
  const h = createHarness();
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  const cases = [
    { data: null, error: null },
    jobResponse({ is_active: false }),
    jobResponse({ deadline: "2000-01-01" }),
    jobResponse({ title: "Staff Operasional & Digital Marketing" }),
    { data: null, error: { code: "42501", message: "private database detail" } },
  ];
  for (const response of cases) {
    h.state.responses = [response];
    const result = await submitQuickApplicationAction(quickInput);
    assert.equal(result.success, false);
    assert.equal(result.data, undefined);
    assert.ok(!result.message.includes("private database detail"));
    assert.equal(h.state.responses.length, 0);
  }
  h.state.clientUnavailable = true;
  const disconnected = await submitQuickApplicationAction(quickInput);
  assert.equal(disconnected.success, false);
  assert.equal(disconnected.data, undefined);
  assert.ok(h.state.queries.every((query) => !hasMutation(query)));
});

test("An active job remains open on its closing date in Jakarta", async () => {
  const h = createHarness();
  const { todayInJakarta } = h.load("src/lib/utils.ts");
  const { submitQuickApplicationAction } = h.load("src/actions/applications.ts");
  for (const deadline of [todayInJakarta(), "2999-12-31"]) {
    h.state.responses = [jobResponse({ deadline })];
    assert.equal((await submitQuickApplicationAction(quickInput)).success, true);
  }
});

test("Job title compatibility maps only known legacy roles and preserves other names", () => {
  const h = createHarness();
  const { normalizeJobTitle, isSingleJobTitle } = h.load("src/lib/job-titles.ts");
  assert.equal(normalizeJobTitle("  Staff  Administrasi & Operasional  "), "Staff Operasional");
  assert.equal(normalizeJobTitle("Digital Marketing & Social Media Specialist"), "Digital Marketing");
  for (const title of ["Admin Gudang", "Brand Manager", "Mandarin Interpreter", "Project Coordinator", "C++ Developer", "UI/UX Designer"]) {
    assert.equal(normalizeJobTitle(title), title);
    assert.equal(isSingleJobTitle(title), true, title);
  }
  const unknown = "Staff Operasional & Digital Marketing";
  assert.equal(normalizeJobTitle(unknown), unknown);
  for (const title of [unknown, "Admin / Kasir", "Admin + Kasir", "Admin, Kasir", "Admin; Kasir",
    "Admin dan Kasir", "Admin and Cashier", "Admin atau Kasir", "Admin or Cashier"]) {
    assert.equal(isSingleJobTitle(title), false, title);
  }
});

test("Utility functions normalize phone/slug and handle invalid dates safely", () => {
  const h = createHarness();
  const u = h.load("src/lib/utils.ts");
  assert.equal(u.normalizeWhatsAppNumber("+62 (812) 3456-7890"), "6281234567890");
  assert.equal(u.buildWhatsAppUrl("", "hello"), "");
  assert.equal(u.slugify("  Stáff Administrasi & Operasional  "), "staff-administrasi-operasional");
  assert.equal(u.isValidISODate("2028-02-29"), true);
  assert.equal(u.isValidISODate("2027-02-29"), false);
  assert.equal(u.formatDateID("not-a-date"), "—");
});

test("Job validation checks calendar dates and real, newline-separated requirements", () => {
  const h = createHarness();
  const s = h.load("src/lib/validations/recruitment.ts");
  assert.deepEqual(plain(s.parseRequirements("- Syarat pertama\r\n• Syarat kedua\n\n* Syarat ketiga")),
    ["Syarat pertama", "Syarat kedua", "Syarat ketiga"]);
  assert.equal(s.jobSchema.safeParse(jobInput).success, true);
  assert.equal(s.jobSchema.safeParse({ ...jobInput, deadline: "2027-02-29" }).success, false);
  assert.equal(s.jobSchema.safeParse({ ...jobInput, requirements_text: "-\n*\n•" }).success, false);
});

test("Existing SQL and legacy applicant rows normalize without changing their stored status", () => {
  const h = createHarness();
  const u = h.load("src/lib/utils.ts");
  const records = u.normalizeApplicantRecords([
    { id: ID, job_id: "job", phone: "081234567890", status: "offered" },
    { id: ID, job_title: "Marketing", whatsapp_number: "628999999999", status: "interview" },
    { id: ID, phone: "", status: "future-value" },
  ], [{ id: "job", title: "Admin Gudang" }]);
  assert.equal(records[0].job_title, "Admin Gudang");
  assert.equal(records[0].whatsapp_number, "081234567890");
  assert.equal(records[0].status, "offered");
  assert.equal(records[0].status_model, "standard");
  assert.equal(records[1].status_model, "legacy");
  assert.equal(records[2].status, "unknown");
  assert.ok(u.getApplicantStatusOptions(records[0]).some((x) => x.value === "offered"));
  assert.ok(!u.getApplicantStatusOptions(records[1]).some((x) => x.value === "offered"));
});

test("Status updates use the existing row's standard or legacy status model", async () => {
  const h = createHarness();
  const a = h.load("src/actions/applications.ts");
  h.state.responses = [{ data: { id: ID, phone: "081234567890", status: "interview" }, error: null },
    { data: { id: ID }, error: null }];
  assert.equal((await a.updateApplicationStatusAction(ID, "hired")).success, true);
  assert.deepEqual(plain(h.state.queries.at(-1).update), [{ status: "hired" }]);
  h.state.responses = [{ data: { id: ID, whatsapp_number: "6281234567890", status: "interview" }, error: null }];
  assert.equal((await a.updateApplicationStatusAction(ID, "hired")).success, false);
  h.state.responses = [{ data: { id: ID, whatsapp_number: "6281234567890", status: "interview" }, error: null },
    { data: { id: ID }, error: null }];
  assert.equal((await a.updateApplicationStatusAction(ID, "diterima")).success, true);
  assert.equal((await a.updateApplicationStatusAction("invalid", "hired")).success, false);
  assert.equal(h.state.responses.length, 0);
});

test("Deleting a missing applicant does not report success", async () => {
  const h = createHarness();
  const a = h.load("src/actions/applications.ts");
  h.state.responses = [{ data: null, error: null }];
  assert.equal((await a.deleteApplicationAction(ID)).success, false);
  assert.equal((await a.deleteApplicationAction("invalid")).success, false);
});

test("Job creation writes parsed requirements and creator, then refreshes all affected routes", async () => {
  const h = createHarness();
  const a = h.load("src/actions/jobs.ts");
  h.state.responses = [{ data: { id: ID }, error: null }];
  assert.equal((await a.createJobAction(jobInput)).success, true);
  const inserted = h.state.queries.at(-1).insert[0];
  assert.deepEqual(plain(inserted.requirements), ["Teliti", "Menguasai Excel"]);
  assert.equal(inserted.created_by, ADMIN_ID);
  assert.ok(inserted.slug.startsWith("staff-admin-"));
  for (const route of ["/", "/admin", "/hrd"]) {
    assert.ok(h.state.invalidations.some((x) => x[0] === route));
  }
});

test("Every job create or edit entry point rejects new combined position titles", async () => {
  const h = createHarness();
  const jobs = h.load("src/actions/jobs.ts");
  const legacy = h.load("src/actions/admin-jobs.ts");
  for (const title of ["Staff Operasional & Digital Marketing", "Staff Administrasi & Operasional",
    "Digital Marketing dan Social Media Specialist", "Admin / Kasir"]) {
    const input = { ...jobInput, title };
    const results = [
      await jobs.createJobAction(input),
      await jobs.updateJobAction(ID, input),
      await legacy.saveJobOpeningAction(input),
      await legacy.saveJobOpeningAction({ ...input, id: ID }),
    ];
    for (const result of results) {
      assert.equal(result.success, false, title);
      assert.ok(result.fieldErrors?.title?.length > 0, title);
    }
  }
  assert.equal(h.state.clientCalls, 0);
  assert.equal(h.state.queries.length, 0);
});

test("Job edits and toggles reject invalid IDs and report missing rows", async () => {
  const h = createHarness();
  const a = h.load("src/actions/jobs.ts");
  assert.equal((await a.updateJobAction("invalid", jobInput)).success, false);
  assert.equal((await a.toggleJobStatusAction(ID, "true")).success, false);
  h.state.responses = [{ data: null, error: null }];
  assert.equal((await a.updateJobAction(ID, jobInput)).success, false);
});

test("A referenced job cannot be deleted and raw database errors stay out of the response", async () => {
  const h = createHarness();
  const a = h.load("src/actions/jobs.ts");
  h.state.responses = [{ data: null, error: { code: "23503", message: "internal DB detail" } }];
  const result = await a.deleteJobAction(ID);
  assert.equal(result.success, false);
  assert.match(result.message, /Nonaktifkan/);
  assert.ok(!result.message.includes("internal"));
});

test("Admin authorization is required before a mutation accesses Supabase", async () => {
  const h = createHarness();
  const a = h.load("src/actions/jobs.ts");
  h.state.denyAdmin = true;
  await assert.rejects(() => a.createJobAction(jobInput), /ACCESS_DENIED/);
  assert.equal(h.state.clientCalls, 0);
});

test("Admin lookup handles unavailable configuration and rejects an unsupported role", async () => {
  const h = createHarness();
  const auth = h.load("src/lib/auth/admin.ts");
  h.state.clientUnavailable = true;
  assert.equal(await auth.getCurrentAdmin(), null);
  h.state.clientUnavailable = false;
  h.state.responses = [{ data: { ...h.state.admin, role: "viewer" }, error: null }];
  assert.equal(await auth.getCurrentAdmin(), null);
  h.state.responses = [{ data: h.state.admin, error: null }];
  assert.deepEqual(plain(await auth.getCurrentAdmin()), h.state.admin);
});

test("Login signs out unauthorized profiles and accepts an active HR admin", async () => {
  const h = createHarness();
  const a = h.load("src/actions/auth.ts");
  const input = { email: "hr@example.test", password: "correct-test-password" };
  h.state.responses = [{ data: { ...h.state.admin, role: "viewer" }, error: null }];
  assert.equal((await a.loginAdminAction(input)).success, false);
  assert.equal(h.state.signOutCalls, 1);
  h.state.responses = [{ data: h.state.admin, error: null }];
  assert.equal((await a.loginAdminAction(input)).success, true);
  assert.equal(h.state.responses.length, 0);
});

test("Legacy job action entry point delegates create and edit to the validated implementation", async () => {
  const h = createHarness();
  const a = h.load("src/actions/admin-jobs.ts");
  h.state.responses = [{ data: { id: ID }, error: null }];
  assert.equal((await a.saveJobOpeningAction(jobInput)).success, true);
  h.state.responses = [{ data: { id: ID }, error: null }];
  assert.equal((await a.saveJobOpeningAction({ ...jobInput, id: ID })).success, true);
  assert.ok(h.state.queries.at(-1).update);
});



test("Manual candidate input requires admin and saves a selected status", async () => {
  const h = createHarness();
  const a = h.load("src/actions/applications.ts");
  const manual = { full_name: "  Rina   Putri ", job_title: "Staff Operasional", email: "", whatsapp_number: "", status: "interview" };
  h.state.denyAdmin = true;
  await assert.rejects(a.createManualApplicantAction(manual), /ACCESS_DENIED/);
  assert.equal(h.state.clientCalls, 0);
  h.state.denyAdmin = false;
  h.state.responses = [{ data: { id: ID }, error: null }];
  assert.equal((await a.createManualApplicantAction(manual)).success, true);
  assert.equal(h.state.queries[0].table, "whatsapp_applications");
  assert.deepEqual(plain(h.state.queries[0].insert), [{ ...manual, full_name: "Rina Putri", source: "manual" }]);
  assert.equal((await a.createManualApplicantAction({ ...manual, status: "invalid" })).success, false);
});

test("New archive records retain standard status and use the new table for updates and deletes", async () => {
  const h = createHarness();
  const u = h.load("src/lib/utils.ts");
  const a = h.load("src/actions/applications.ts");
  const record = { id: ID, source: "whatsapp", whatsapp_number: "6281234567891", status: "pending", job_title: "Staff Operasional" };
  const [normalized] = u.normalizeApplicantRecords([record], []);
  assert.equal(normalized.status_model, "standard");
  assert.equal(normalized.source, "whatsapp");
  h.state.responses = [{ data: record, error: null }, { data: { id: ID }, error: null }];
  assert.equal((await a.updateApplicationStatusAction(ID, "interview", "whatsapp")).success, true);
  assert.equal(h.state.queries.at(-1).table, "whatsapp_applications");
  assert.equal(h.state.queries.at(-1).update[0].status, "interview");
  h.state.responses = [{ data: { id: ID }, error: null }];
  assert.equal((await a.deleteApplicationAction(ID, "manual")).success, true);
  assert.equal(h.state.queries.at(-1).table, "whatsapp_applications");
});


test("Incoming WhatsApp message keeps actual sender and only structured applications", () => {
  const { extractApplications } = createHarness().load(
    "src/lib/whatsapp-incoming.ts"
  );

  const value = {
    metadata: { phone_number_id: "test-hr" },
    messages: [
      {
        id: "wamid.test1",
        type: "text",
        from: "6281234567890",
        text: {
          body: "Nama lengkap: Kandidat Tes\nJurusan: RPL\nPosisi yang dilamar: Staff Operasional"
        }
      },
      {
        id: "wamid.test2",
        type: "text",
        from: "6281234567891",
        text: { body: "Halo HRD" }
      },
      {
        id: "wamid.test3",
        type: "text",
        user_id: "ID.123",
        text: {
          body: "Nama lengkap: Kandidat Lain\nJurusan: RPL\nPosisi yang dilamar: Admin Gudang"
        }
      }
    ]
  };

  const payload = {
    object: "whatsapp_business_account",
    entry: [{
      changes: [{ field: "messages", value }]
    }]
  };

  const rows = extractApplications(payload, "test-hr");

  assert.equal(rows.length, 2);
  assert.equal(rows[0].whatsapp_number, "6281234567890");
  assert.equal(rows[0].job_title, "Staff Operasional");
  assert.equal(rows[1].whatsapp_number, "");
  assert.equal(
    extractApplications(payload, "different-number").length,
    0
  );
});
