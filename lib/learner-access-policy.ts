import type { AgeBracket } from "@/lib/age";

export {
  TEEN_GUARDIAN_PERMISSION_POLICY_VERSION,
  TEEN_GUARDIAN_PERMISSION_SOURCES,
  hasCurrentTeenGuardianPermission,
  isTeenGuardianPermissionSource,
  type TeenGuardianPermissionRecord,
  type TeenGuardianPermissionSource,
} from "@/supabase/functions/_shared/auth-policy";

export const DIANA_CONTENT_LEVELS = [
  "middle_school",
  "high_school",
  "college",
  "advanced_independent_study",
] as const;

export type DianaContentLevel = typeof DIANA_CONTENT_LEVELS[number];

export type LearnerAccessDecision = {
  contentCoverage: "supported";
  accountAccess: "allowed" | "requires_verified_guardian_workflow";
  directAiAccess:
    | "allowed"
    | "requires_parent_guardian_permission"
    | "requires_verified_guardian_workflow";
  reason: string | null;
};

/**
 * Curriculum coverage is independent from account eligibility. Diana can
 * scaffold middle-school content without permitting an unverified under-13
 * account to use student AI routes.
 */
export function learnerAccessForAgeBracket(bracket: AgeBracket): LearnerAccessDecision {
  if (bracket === "under_13") {
    return {
      contentCoverage: "supported",
      accountAccess: "requires_verified_guardian_workflow",
      directAiAccess: "requires_verified_guardian_workflow",
      reason: "Tutoring Academy does not yet have a verified guardian-consent workflow for students under 13.",
    };
  }
  if (bracket === "13_to_17") {
    return {
      contentCoverage: "supported",
      accountAccess: "allowed",
      directAiAccess: "requires_parent_guardian_permission",
      reason: "AI tutoring for ages 13 to 17 requires parent or guardian permission.",
    };
  }
  return {
    contentCoverage: "supported",
    accountAccess: "allowed",
    directAiAccess: "allowed",
    reason: null,
  };
}
