// Read-only. No SMTP connection, signup, mail delivery or student addresses.
// Run with node --env-file=.env.local scripts/beta/email-preflight.mjs
import { pathToFileURL } from "node:url";

async function getJson(request, url, headers) {
  try {
    const res = await request(url, {
      method: "GET", headers, redirect: "error", signal: AbortSignal.timeout(10_000),
    });
    return res.ok ? await res.json() : null;
  } catch {
    // Never echo a URL, headers, credentials, or provider diagnostic body.
    return null;
  }
}

export async function checkEmailPrerequisites(env, request = fetch) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/u, "");
  const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const hostOk = /^https:\/\/[a-z0-9]{20}\.supabase\.co$/u.test(url ?? "");
  const from = (env.DIANA_AUTH_SMTP_SENDER || env.RESEND_FROM || "").trim();
  const address = from.match(/^[^<>@\r\n]*<([^<>]+)>$/u)?.[1] ?? from;
  const domain = address.match(/^[^\s@<>,;]+@([a-z0-9.-]+\.[a-z]+)$/iu)?.[1]?.toLowerCase();
  const [settings, domains] = await Promise.all([
    hostOk && publicKey
      ? getJson(request, url + "/auth/v1/settings", { apikey: publicKey })
      : null,
    env.RESEND_API_KEY
      ? getJson(request, "https://api.resend.com/domains?limit=100", {
          Authorization: "Bearer " + env.RESEND_API_KEY,
        })
      : null,
  ]);
  const verified = domain && domain !== "resend.dev" && Array.isArray(domains?.data)
    && domains.data.some((entry) => typeof entry?.name === "string"
      && entry.name.toLowerCase() === domain && entry.status === "verified"
      && (entry.capabilities?.sending === undefined || entry.capabilities.sending === "enabled"));
  const checks = {
    emailSignupEnabled: settings?.external?.email === true && settings.disable_signup === false,
    confirmationRequired: settings?.mailer_autoconfirm === false,
    anonymousDisabled: settings?.external?.anonymous_users === false,
    senderDomainVerified: Boolean(verified),
  };
  return {
    checks,
    readyForDeliveryTest: Object.values(checks).every(Boolean),
    smtpAndInboxDelivery: "untested",
    invitationHook: "untested",
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await checkEmailPrerequisites(process.env);
  console.log(JSON.stringify(result, null, 2));
  if (!result.readyForDeliveryTest) process.exitCode = 1;
}
