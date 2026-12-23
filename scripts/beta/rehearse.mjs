// CI-only. stdin is "supabase status -o env" from a new, disposable local stack.
// Never load a developer's credentials. Do not print URLs, mail or auth payloads.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";

const site = "http://localhost:3291";
const api = "http://127.0.0.1:54321";
const inbox = "http://127.0.0.1:54324";
const out = "test-results/beta-rehearsal";
let stage = "validate disposable environment";
const step = (name) => { stage = name; console.log(name); };
let browser, server;
const issues = [];
async function verifyStage(name, test) {
  step(name);
  try {
    await test();
  } catch (error) {
    const line = error.stack?.match(/rehearse\.mjs:(\d+)/)?.[1] ?? "unknown";
    console.error("Check stopped at %s (line %s, %s)", stage, line, error.name);
    if (typeof error.actual === "number") console.error("Observed number:", error.actual);
    issues.push(stage);
  }
}

async function until(read) {
  for (let i = 0; i < 80; i++) {
    const result = await read();
    if (result) return result;
    await delay(250);
  }
  throw new Error("Timed out");
}

async function nextLink(email, seen) {
  return until(async () => {
    const { messages } = await (await fetch(inbox + "/api/v1/messages", { redirect: "error" })).json();
    const message = messages.find((entry) => !seen.has(entry.ID) && entry.To.some((to) => to.Address === email));
    if (!message) return;
    seen.add(message.ID);
    const { HTML } = await (await fetch(inbox + "/api/v1/message/" + encodeURIComponent(message.ID), { redirect: "error" })).json();
    const link = new URL(HTML.match(/href="([^"]*\/verify\?[^"]+)"/i)[1].replaceAll("&amp;", "&"));
    assert.ok(link.origin === api && link.pathname === "/auth/v1/verify");
    const target = new URL(link.searchParams.get("redirect_to") || site);
    assert.ok(target.origin === site && (target.pathname === "/auth/callback" || target.pathname === "/"));
    return link.href;
  });
}

async function run() {
  assert.ok(process.env.GITHUB_ACTIONS === "true" && !existsSync(".env.local") && !existsSync(".env.production.local"));
  const stack = Object.fromEntries(Array.from(readFileSync(0, "utf8").matchAll(/^([A-Z_]+)="?([^"\r\n]+)"?$/gm), ([, key, value]) => [key, value]));
  assert.ok(stack.API_URL === api && stack.ANON_KEY && stack.SERVICE_ROLE_KEY);
  const db = new URL(stack.DB_URL);
  assert.ok(["postgresql:", "postgres:"].includes(db.protocol) && db.host === "127.0.0.1:54322" && db.pathname === "/postgres" && !db.search);
  const sql = (input) => execFileSync("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "--dbname=" + db.href], {
    input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
  assert.equal(sql("select count(*) from auth.users;"), "0");
  assert.equal(sql("select count(*) from diana_beta.seats;"), "0");
  assert.equal((await (await fetch(inbox + "/api/v1/messages", { redirect: "error" })).json()).total, 0);
  const env = {
    PATH: process.env.PATH, HOME: process.env.HOME, CI: "true",
    NEXT_PUBLIC_APP_URL: site, NEXT_PUBLIC_SUPABASE_URL: api, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: stack.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: stack.SERVICE_ROLE_KEY, LMS_OAUTH_STATE_SECRET: randomUUID() + randomUUID(),
    DIANA_STUDY_BUDDY_PROVIDER_ENABLED: "false", NEXT_TELEMETRY_DISABLED: "1",
  };
  const auth = (path, body) => fetch(api + "/auth/v1/" + path, {
    method: "POST", headers: { apikey: stack.ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body), redirect: "error",
  });
  const dob = (years) => sql("select (current_date - interval '" + years + " years')::date;");
  const password = randomUUID() + "aA1!";
  const reserved = (n) => "seat" + n + "@example.test";
  const metadata = { date_of_birth: dob(18) };
  step("Check unlisted and expired registrations through Supabase Auth");
  const denied = async (email) => {
    const response = await auth("signup", { email, password, data: metadata });
    console.log("Invitation denial HTTP", response.status);
    assert.equal(response.status, 403);
    const denial = await response.json();
    assert.match(denial.msg ?? denial.message, /invitation only/i);
  };
  await denied(reserved(1));
  sql("insert into diana_beta.seats(slot,email_sha256,expires_at,approval) select n,sha256(convert_to('seat'||n||'@example.test','UTF8')),now()+interval '2 hours',case when n<=2 then 'teen_with_family_permission' else 'adult' end from generate_series(1,10) n; update diana_beta.seats set expires_at=now()-interval '1 day' where slot=10;");
  await denied(reserved(10));
  await denied(reserved(11));
  await denied(reserved(1)); // Adult metadata cannot claim a teen seat.
  sql("update diana_beta.seats set expires_at=now()+interval '2 hours' where slot=10;");
  step("Check a rejected signup leaves its reservation available");
  for (const years of [12, 15]) {
    const response = await auth("signup", { email: reserved(1), password, data: { date_of_birth: dob(years) } });
    assert.ok(!response.ok);
    assert.equal(sql("select count(*) from diana_beta.seats where claimed_at is not null;"), "0");
  }
  step("Build a production copy for the disposable stack");
  execFileSync("npm", ["run", "build"], { env, stdio: "inherit" });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", "3291", "-H", "127.0.0.1"], { env, stdio: ["ignore", "ignore", "pipe"] });
  server.stderr.on("data", (chunk) => {
    const signature = String(chunk).match(/homework_context_query_failed:[a-z ]+|homework_policy_unavailable|TypeError|RangeError|ReferenceError|PGRST\d{3}|permission denied for table [a-z_]+|digest: '[0-9]+'/g);
    if (signature) console.log("App diagnostic", signature);
  });
  await until(() => fetch(site + "/api/health").then((res) => res.ok).catch(() => false));
  assert.equal(server.exitCode, null);
  mkdirSync(out, { recursive: true });
  browser = await chromium.launch();
  const seen = new Set();
  let previousAssignment;
  for (const [device, width, height, slot, age] of [["desktop", 1440, 960, 1, 13], ["phone", 390, 844, 2, 17]]) {
    const email = reserved(slot);
    const context = await browser.newContext({ viewport: { width, height }, isMobile: slot === 2, hasTouch: slot === 2, serviceWorkers: "block" });
    await context.route("**/*", (route) => [site, api].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on("pageerror", (error) => console.log("Browser error type", error.name));
    page.on("response", (response) => {
      if (!response.request().isNavigationRequest()) return;
      const url = new URL(response.url());
      const route = ["/dashboard", "/onboarding", "/login", "/auth/callback", "/auth/result", "/reset-password", "/signup", "/forgot-password"].includes(url.pathname) ? url.pathname : "other";
      console.log("Local navigation", response.status(), url.origin === site ? route : "auth");
    });
    page.setDefaultTimeout(15_000);
    const open = (path) => page.goto(site + path, { waitUntil: "networkidle" });
    const preview = async (name) => {
      await page.evaluate(() => document.fonts.ready);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.screenshot({ path: out + "/" + device + "-" + name + ".png", fullPage: true, animations: "disabled" });
    };
    step(device + " check age, guardian permission and confirmation");
    await open("/signup");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    const permission = page.getByRole("checkbox", { name: /parent or guardian/i });
    const create = page.getByRole("button", { name: "Create account" });
    await page.locator("#dob").fill(dob(12));
    await create.click();
    await page.getByText(/available to students age 13/).waitFor();
    await page.locator("#dob").fill(dob(age));
    await page.getByText(/available to students age 13/).waitFor({ state: "hidden" });
    assert.ok(!(await permission.isChecked()));
    await create.click();
    assert.ok(await permission.evaluate((field) => field.validity.valueMissing));
    await permission.check();
    await preview("signup");
    const signingUp = page.waitForResponse((response) => response.url().startsWith(api + "/auth/v1/signup") && response.request().method() === "POST");
    await create.click();
    const response = await signingUp;
    console.log("Signup HTTP", response.status());
    assert.ok(response.ok());
    await page.getByRole("heading", { name: "Check your email" }).waitFor();
    const firstLink = await nextLink(email, seen);
    const profile = " where user_id = (select id from auth.users where email='" + email + "')";
    assert.equal(sql("select count(*) from public.profiles" + profile + " and consent_ai=false and age_bracket='13_to_17' and teen_guardian_permission_attested_at is not null;"), "1");
    sql("update public.profiles set onboarded_at=now()" + profile + ";");
    await page.goto(firstLink);
    await page.waitForURL(site + "/dashboard");
    assert.equal(sql("select count(*) from auth.users where email='" + email + "' and email_confirmed_at is not null;"), "1");
    step(device + " validate the saved lesson, chart, and scrolling in the homework workspace");
    const assignment = randomUUID();
    const course = randomUUID();
    const problem = randomUUID();
    const lesson = {
      schemaVersion: 1, kind: "tutor_turn", inputMode: "typed", teachingTitle: "Where the lines meet",
      nextStudentPrompt: "Which line has the greater value when x = 1?",
      teachingBlocks: [{
        schemaVersion: 1, id: "intersection-demo", kind: "function_graph", title: "Where the lines meet",
        description: "The two functions intersect at (2, 2).",
        expressions: [{ expression: "x", label: "y = x" }, { expression: "4-x", label: "y = 4 - x" }],
        viewport: { xMin: 0, xMax: 4, yMin: 0, yMax: 4 }, xLabel: "Input x", yLabel: "Output y",
      }],
    };
    const owner = sql("select id from auth.users where email='" + email + "';");
    assert.match(owner, /^[a-f0-9-]{36}$/);
    sql([
      "insert into public.classes(id,owner_id,name,ai_mode) values ('" + course + "','" + owner + "','Algebra I','green');",
      "insert into public.assignments(id,owner_id,class_id,title,description,kind,status,estimated_minutes,difficulty,reading_load,writing_load,work_profile,work_profile_source) values ('" + assignment + "','" + owner + "','" + course + "','Graph two functions','Explain where the two lines meet.','problem_set','todo',20,2,1,1,'math','persisted');",
      "insert into public.assignment_problems(id,owner_id,assignment_id,problem_number,problem_text,source,student_work,unit_type) values ('" + problem + "','" + owner + "','" + assignment + "',1,'Graph y = x and y = 4 - x. Find their intersection.','manual','{}','problem');",
      "insert into public.assignment_problem_messages(owner_id,assignment_id,problem_id,role,content,visual_aid,attachments,completion_state,client_turn_id) values ('" + owner + "','" + assignment + "','" + problem + "','assistant','The lines meet at (2, 2). Substitute 2 in each equation to check.','" + JSON.stringify(lesson) + "','[]','complete','example:graph:assistant');",
    ].join("\n"));
    const login = await auth("token?grant_type=password", { email, password });
    assert.ok(login.ok);
    const jwt = (await login.json()).access_token;
    const studentRequest = async (path, changes, expectedStatus = 200) => {
      const response = await fetch(api + "/rest/v1/" + path, {
        method: changes ? "PATCH" : "GET", redirect: "error",
        headers: { apikey: stack.ANON_KEY, Authorization: "Bearer " + jwt,
          "Content-Type": "application/json", Prefer: "return=representation" },
        body: changes ? JSON.stringify(changes) : undefined,
      });
      console.log("Student data access", path.split("?")[0], response.status);
      assert.equal(response.status, expectedStatus);
      return response.json();
    };
    await verifyStage(device + " verify owner access through the student API", async () => {
      for (const table of ["classes", "assignments", "assignment_problems", "assignment_problem_messages"]) {
        const records = await studentRequest(table + "?select=owner_id");
        assert.equal(records.length, 1);
        assert.ok(records[0].owner_id === owner);
      }
      const saved = await studentRequest("assignment_problems?id=eq." + problem + "&select=id", {
        student_work: { work: "At x = 2 both lines give y = 2." },
      });
      assert.equal(saved.length, 1);
      if (previousAssignment) {
        const changed = await studentRequest("assignments?id=eq." + previousAssignment + "&select=id", { title: "Other student" });
        assert.equal(changed.length, 0);
      }
    });
    await verifyStage(device + " view the saved graph and edit a message", async () => {
      const view = await open("/assignments/" + assignment + "/workspace");
      console.log("Workspace HTTP", view?.status());
      await preview("homework");
      const composer = page.getByLabel("Message your tutor", { exact: true });
      await composer.waitFor();
      await page.locator('[aria-label="Current demonstration"] svg').first().waitFor();
      await page.getByText(lesson.nextStudentPrompt, { exact: true }).first().waitFor();
      const tall = [];
      for (const n of [1, 8, 12]) {
        await composer.fill(Array(n).fill("My next step").join("\n"));
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        tall.push(await composer.evaluate((el) => [el.clientHeight, el.scrollHeight]));
      }
      assert.ok(tall[1][0] > tall[0][0] && Math.abs(tall[1][0] - tall[2][0]) <= 2 && tall[2][1] > tall[2][0]);
    });
    await verifyStage(device + " check opt-in, withdrawal and stale sessions with no model calls", async () => {
      const check = (id = assignment) => context.request.get(site + "/api/diana/assignment-realtime?assignmentId=" + id, { maxRedirects: 0 }).then((res) => res.status());
      assert.equal(await check(), 403);
      const profilePath = "profiles?user_id=eq." + owner + "&select=consent_ai";
      const [enabled] = await studentRequest(profilePath, { consent_ai: true });
      assert.equal(enabled.consent_ai, true);
      assert.equal(await check(), 204);
      if (previousAssignment) assert.equal(await check(previousAssignment), 404);
      previousAssignment = assignment;
      const [disabled] = await studentRequest(profilePath, { teen_guardian_permission_withdrawn_at: new Date().toISOString() });
      assert.equal(disabled.consent_ai, false);
      assert.equal(await check(), 403);
      for (const path of ["study-buddy", "assignment-realtime", "assignment-realtime/reason"]) {
        const resp = await context.request.post(site + "/api/diana/" + path, {
          data: { assignmentId: assignment, question: "How do I check the intersection?" }, maxRedirects: 0,
        });
        assert.equal(resp.status(), 403);
      }
    });
    await verifyStage(device + " refuse both audio controls before opening a microphone", async () => {
      await page.evaluate(() => {
        window.micRequests = 0;
        Object.defineProperty(navigator.mediaDevices, "getUserMedia", { configurable: true, value: async () => {
          window.micRequests++;
          throw new DOMException("No physical microphone", "NotAllowedError");
        } });
      });
      for (const name of ["Live voice", "Dictate message"]) {
        const denied = page.waitForResponse((res) => res.request().method() === "GET" && res.url().startsWith(site + "/api/diana/assignment-realtime?"));
        await page.getByRole("button", { name, exact: true }).click();
        assert.equal((await denied).status(), 403);
      }
      await page.getByText(/Voice is off. Check your coaching/).nth(1).waitFor({ state: "attached" });
      assert.equal(await page.evaluate(() => window.micRequests), 0);
    });
    await verifyStage(device + " require family review and a separate choice after withdrawal", async () => {
      const path = "profiles?user_id=eq." + owner + "&select=consent_ai,teen_guardian_permission_withdrawn_at";
      const changeAge = await studentRequest(path, { date_of_birth: dob(18), age_bracket: "adult" }, 403);
      assert.equal(changeAge.code, "42501");
      const renewal = {
        teen_guardian_permission_attested_at: new Date().toISOString(),
        teen_guardian_permission_policy_version: "teen_openai_beta_v1",
        teen_guardian_permission_source: "profile_center_attestation",
        teen_guardian_permission_withdrawn_at: null, consent_ai: true,
      };
      const denied = await studentRequest(path, renewal, 403);
      assert.equal(denied.code, "42501");
      const [held] = await studentRequest(path);
      assert.ok(held.teen_guardian_permission_withdrawn_at && !held.consent_ai);
      // Simulate the organizer reopening the statement only after a family review.
      sql("update public.profiles set consent_ai=false, teen_guardian_permission_attested_at=null, teen_guardian_permission_source=null, teen_guardian_permission_policy_version=null, teen_guardian_permission_withdrawn_at=null" + profile + " and teen_guardian_permission_withdrawn_at is not null;");
      const [renewed] = await studentRequest(path, renewal);
      assert.equal(renewed.teen_guardian_permission_withdrawn_at, null);
      assert.equal(renewed.consent_ai, false);
      const [chosen] = await studentRequest(path, { consent_ai: true });
      assert.equal(chosen.consent_ai, true);
      const [stopped] = await studentRequest(path, { teen_guardian_permission_withdrawn_at: new Date().toISOString() });
      assert.equal(stopped.consent_ai, false);
    });
    await verifyStage(device + " test password recovery and used links", async () => {
      await context.clearCookies();
      await open("/forgot-password");
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByRole("button", { name: "Send reset link" }).click();
      await page.getByRole("heading", { name: "Check your email" }).waitFor();
      const resetLink = await nextLink(email, seen);
      step(device + " open the recovery callback and set a new password");
      await page.goto(resetLink);
      await page.waitForURL(site + "/reset-password");
      const newPassword = randomUUID() + "aA1!";
      await page.locator("#new-password").fill(newPassword);
      await page.locator("#confirm-password").fill(newPassword);
      await page.getByRole("button", { name: "Save password" }).click();
      await page.getByRole("heading", { name: "Password saved" }).waitFor();
      assert.ok((await auth("token?grant_type=password", { email, password: newPassword })).ok);
      assert.ok(!(await auth("token?grant_type=password", { email, password })).ok);
      await context.clearCookies();
      step(device + " reject replay of confirmation and reset links");
      for (const link of [firstLink, resetLink]) {
        await page.goto(link);
        await page.waitForURL((url) => url.origin === site && url.pathname === "/auth/result" && url.searchParams.get("status") === "link-unavailable" && !url.hash);
      }
    });
    await context.close();
  }
  step("Complete ten registrations and check concurrent use of the same reservation");
  const signup = (n) => auth("signup", { email: reserved(n), password, data: metadata });
  const race = await Promise.all([signup(3), signup(3)]);
  assert.ok(race.some((response) => response.ok));
  assert.equal(sql("select count(*) from auth.users where email='seat3@example.test';"), "1");
  for (let n = 4; n <= 10; n++) assert.ok((await signup(n)).ok);
  assert.equal(sql("select count(*) from auth.users;"), "10");
  assert.equal(sql("select count(*) from diana_beta.seats where claimed_at is not null and email_sha256 is null and approval is null;"), "10");
  await denied(reserved(11));
  step("Verify that an expired email link is rejected and a fresh link works");
  const expired = await nextLink(reserved(10), seen);
  sql("update auth.users set confirmation_sent_at=now()-interval '2 days' where email='seat10@example.test';");
  const verify = async (href) => {
    const result = await fetch(href, { redirect: "manual" });
    assert.ok([302, 303].includes(result.status));
    return new URL(result.headers.get("location"));
  };
  const stale = await verify(expired);
  assert.ok(stale.searchParams.has("error") || stale.hash.includes("error"));
  await delay(1200);
  assert.ok((await auth("resend?redirect_to=" + encodeURIComponent(site + "/auth/callback"), { type: "signup", email: reserved(10) })).ok);
  await verify(await nextLink(reserved(10), seen));
  assert.equal(sql("select count(*) from auth.users where email='seat10@example.test' and email_confirmed_at is not null;"), "1");
  assert.equal(issues.length, 0, "Every desktop and phone check must pass");
  console.log("Disposable beta passed. No external mail or AI provider was used.");
}

try {
  await run();
} catch (error) {
  // Playwright navigation exceptions can include an entire email token.
  const line = error.stack?.match(/rehearse\.mjs:(\d+)/)?.[1] ?? "unknown";
  console.error("Rehearsal stopped at %s (line %s, %s)", stage, line, error.name);
  if (error.name === "AssertionError" && typeof error.actual === "number") console.error("Observed number:", error.actual);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
}
