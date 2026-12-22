export const TEEN_GUARDIAN_PERMISSION_POLICY_VERSION = "teen_openai_beta_v1" as const;

export const TEEN_GUARDIAN_PERMISSION_SOURCES = [
  "signup_attestation",
  "profile_center_attestation",
  "synthetic_qa_fixture",
] as const;

export type TeenGuardianPermissionSource =
  (typeof TEEN_GUARDIAN_PERMISSION_SOURCES)[number];

export type TeenGuardianPermissionRecord = {
  age_bracket?: unknown;
  consent_ai?: unknown;
  teen_guardian_permission_attested_at?: unknown;
  teen_guardian_permission_policy_version?: unknown;
  teen_guardian_permission_source?: unknown;
  teen_guardian_permission_withdrawn_at?: unknown;
};

export function isTeenGuardianPermissionSource(
  value: unknown,
): value is TeenGuardianPermissionSource {
  return typeof value === "string"
    && TEEN_GUARDIAN_PERMISSION_SOURCES.some((source) => source === value);
}

export function hasCurrentTeenGuardianPermission(
  record: TeenGuardianPermissionRecord,
  now: Date = new Date(),
): boolean {
  const attestedAt = record.teen_guardian_permission_attested_at;
  if (typeof attestedAt !== "string") return false;

  const attestedAtMs = Date.parse(attestedAt);
  if (!Number.isFinite(attestedAtMs) || attestedAtMs > now.getTime()) return false;

  return record.teen_guardian_permission_policy_version
      === TEEN_GUARDIAN_PERMISSION_POLICY_VERSION
    && isTeenGuardianPermissionSource(record.teen_guardian_permission_source)
    && record.teen_guardian_permission_withdrawn_at == null;
}

export type ProfileEligibility = TeenGuardianPermissionRecord;

export const ELIGIBILITY_FIELDS = "age_bracket,consent_ai,teen_guardian_permission_attested_at,teen_guardian_permission_policy_version,teen_guardian_permission_source,teen_guardian_permission_withdrawn_at" as const;

export type EligibilityResult =
  | { allowed: true }
  | {
      allowed: false;
      code:
        | "under_13"
        | "age_bracket_invalid"
        | "teen_permission_required"
        | "ai_consent_required";
    };

export function evaluateProfileEligibility(profile: ProfileEligibility): EligibilityResult {
  if (profile.age_bracket === "under_13") return { allowed: false, code: "under_13" };
  if (profile.age_bracket !== "13_to_17" && profile.age_bracket !== "adult") {
    return { allowed: false, code: "age_bracket_invalid" };
  }
  if (profile.consent_ai !== true) return { allowed: false, code: "ai_consent_required" };
  if (profile.age_bracket === "13_to_17" && !hasCurrentTeenGuardianPermission(profile)) {
    return { allowed: false, code: "teen_permission_required" };
  }
  return { allowed: true };
}

export function isDeletionActive(status: unknown): boolean {
  if (status === undefined || status === null) return false;
  return status !== "completed" && status !== "cancelled";
}

export function suppliedOwnerMatches(authenticatedOwnerId: string, suppliedOwnerId: unknown): boolean {
  return suppliedOwnerId === undefined || suppliedOwnerId === null || suppliedOwnerId === authenticatedOwnerId;
}

export function effectiveAiMode(
  assignmentOverride: unknown,
  classMode: unknown,
): "green" | "yellow" | "red" | "unknown" {
  const mode = assignmentOverride ?? classMode;
  return mode === "green" || mode === "yellow" || mode === "red" ? mode : "unknown";
}

export function isOwnedStoragePath(ownerId: string, storageKey: string): boolean {
  if (!ownerId || !storageKey || storageKey.includes("\\")) return false;
  const segments = storageKey.split("/");
  if (segments[0] !== ownerId || segments.length < 2) return false;
  return segments.every((segment) => segment.length > 0 && segment !== "." && segment !== "..");
}
