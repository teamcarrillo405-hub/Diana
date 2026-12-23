import assert from "node:assert/strict";
import test from "node:test";
import { checkEmailPrerequisites } from "./email-preflight.mjs";

const env = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public-test-value",
  RESEND_FROM: "Tutoring Academy <hello@campus.example>",
  RESEND_API_KEY: "provider-test-value",
};
const auth = {
  external: { email: true, anonymous_users: false },
  disable_signup: false, mailer_autoconfirm: false,
};
const sender = { name: "campus.example", status: "verified" };
const mock = (settings, entries) => async (url) =>
  Response.json(url.startsWith("https://api.resend.com/") ? { data: entries } : settings);

test("two scoped reads can qualify a test but cannot certify delivery or the invite hook", async () => {
  const requests = [];
  const result = await checkEmailPrerequisites(env, async (url, init) => {
    requests.push({ url, ...init });
    return mock(auth, [sender])(url);
  });
  assert.equal(result.readyForDeliveryTest, true);
  assert.equal(result.smtpAndInboxDelivery, "untested");
  assert.equal(result.invitationHook, "untested");
  assert.equal(requests.length, 2);
  assert.ok(requests.every((r) => r.method === "GET" && !r.body && r.redirect === "error"));
  assert.equal(requests[0].url, env.NEXT_PUBLIC_SUPABASE_URL + "/auth/v1/settings");
  assert.deepEqual(requests[0].headers, { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY });
  assert.equal(requests[1].url, "https://api.resend.com/domains?limit=100");
  assert.deepEqual(requests[1].headers, { Authorization: "Bearer " + env.RESEND_API_KEY });
  assert.doesNotMatch(JSON.stringify(result), /campus|test-value|@/u);
});

test("requires confirmation, a matching sending domain and no anonymous signup", async () => {
  for (const [settings, entries] of [
    [auth, []], [auth, [{ ...sender, status: "pending" }]],
    [auth, [{ ...sender, name: "other.example" }]],
    [auth, [{ ...sender, capabilities: { sending: "disabled" } }]],
    [{ ...auth, mailer_autoconfirm: true }, [sender]],
    [{ ...auth, disable_signup: true }, [sender]],
    [{ ...auth, external: { ...auth.external, anonymous_users: true } }, [sender]],
  ]) {
    assert.equal((await checkEmailPrerequisites(env, mock(settings, entries))).readyForDeliveryTest, false);
  }
  const trial = await checkEmailPrerequisites({ ...env, RESEND_FROM: "trial@resend.dev" },
    mock(auth, [{ ...sender, name: "resend.dev" }]));
  assert.equal(trial.readyForDeliveryTest, false);
});

test("rejects unexpected origins and handles unavailable providers without disclosing details", async () => {
  const urls = [];
  const result = await checkEmailPrerequisites({
    ...env, NEXT_PUBLIC_SUPABASE_URL: env.NEXT_PUBLIC_SUPABASE_URL + ".example",
  }, async (url) => { urls.push(url); throw new Error(env.RESEND_API_KEY); });
  assert.deepEqual(urls, ["https://api.resend.com/domains?limit=100"]);
  assert.equal(result.readyForDeliveryTest, false);
  assert.ok(!JSON.stringify(result).includes(env.RESEND_API_KEY));
});
