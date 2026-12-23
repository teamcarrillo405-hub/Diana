// This is the public project reference used by the live app. Its dashboard
// name contains "staging", so a name comparison cannot establish isolation.
const liveRef = "oitipayrriupcitgmzju";
const stagingWebProject = "prj_4dLKcaJXWu70BlrtlxcbCMICjgzCC";

function isStagingOrigin(value?: string) {
  try {
    const url = new URL(value ?? "");
    return url.protocol === "https:" && url.origin === value &&
      url.hostname.replace(/\.$/, "") !== "diana-umber.vercel.app";
  } catch {
    return false;
  }
}

export function stagingOnHold(env: Record<string, string | undefined>) {
  const staging = env.VERCEL_PROJECT_ID === stagingWebProject ||
    env.VERCEL_TARGET_ENV === "staging" || env.TA_BETA_STAGING === "1" ||
    (env.VERCEL === "1" && env.VERCEL_GIT_COMMIT_REF === "codex/academy-beta-ready");
  if (!staging) return false;
  const ref = env.SUPABASE_STAGING_PROJECT_REF ?? "";
  if (!/^[a-z]{20}$/.test(ref) || ref === liveRef || ref === env.SUPABASE_PRODUCTION_PROJECT_REF) return true;
  return env.NEXT_PUBLIC_SUPABASE_URL !== `https://${ref}.supabase.co` ||
    !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    !env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    !isStagingOrigin(env.NEXT_PUBLIC_APP_URL) ||
    (env.LMS_OAUTH_STATE_SECRET?.trim().length ?? 0) < 32;
}
