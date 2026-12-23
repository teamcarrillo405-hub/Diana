import { describe, expect, it } from "vitest";
import { stagingOnHold } from "./staging";

describe("isolated beta staging", () => {
  const ref = "abcdefghijklmnopqrst";
  const settings = {
    TA_BETA_STAGING: "1", SUPABASE_STAGING_PROJECT_REF: ref,
    NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`,
    NEXT_PUBLIC_APP_URL: "https://beta.example.test",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "public", SUPABASE_SERVICE_ROLE_KEY: "private",
    LMS_OAUTH_STATE_SECRET: "x".repeat(32),
  };
  it("requires the expected dedicated project and recovery configuration", () => {
    expect(stagingOnHold(settings)).toBe(false);
    expect(stagingOnHold({ ...settings, LMS_OAUTH_STATE_SECRET: "" })).toBe(true);
    expect(stagingOnHold({ ...settings, NEXT_PUBLIC_APP_URL: "https://diana-umber.vercel.app/" })).toBe(true);
    expect(stagingOnHold({ ...settings, NEXT_PUBLIC_APP_URL: "https://beta.example.test/login" })).toBe(true);
    expect(stagingOnHold({ ...settings, SUPABASE_PRODUCTION_PROJECT_REF: ref })).toBe(true);
    expect(stagingOnHold({ ...settings, NEXT_PUBLIC_SUPABASE_URL: settings.NEXT_PUBLIC_SUPABASE_URL + ".example.org" })).toBe(true);
    expect(stagingOnHold({ VERCEL_PROJECT_ID: "prj_4dLKcaJXWu70BlrtlxcbCMICjgzC" })).toBe(true);
    expect(stagingOnHold({ VERCEL_PROJECT_ID: "prj_4dLKcaJXWu70BlrtlxcbCMICjgzC", VERCEL_ENV: "production" })).toBe(true);
    expect(stagingOnHold({ VERCEL: "1", VERCEL_GIT_COMMIT_REF: "codex/academy-beta-ready" })).toBe(true);
    expect(stagingOnHold({ VERCEL_TARGET_ENV: "staging" })).toBe(true);
    expect(stagingOnHold({ VERCEL_ENV: "production" })).toBe(false);
  });
  it("never accepts the live backend even when the staging reference was copied", () => {
    const live = "oitipayrriupcitgmzju";
    expect(stagingOnHold({ ...settings, SUPABASE_STAGING_PROJECT_REF: live, NEXT_PUBLIC_SUPABASE_URL: `https://${live}.supabase.co` })).toBe(true);
  });
});
