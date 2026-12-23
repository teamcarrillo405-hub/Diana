"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore, useTransition } from "react";

import { hasCurrentTeenGuardianPermission } from "@/lib/learner-access-policy";
import type { ProfilePrefs } from "@/lib/profile";
import { saveProfileCenter } from "./actions";
import { profileSchoolYearLabel } from "./source-models";

// Only connect the external submit button once React can handle the form.
// A native GET here would place the student's profile fields in the URL.
const subscribe = () => () => {};

export function ProfileCenterForm({
  profile,
  formId = "profile-center-form",
  readOnly = false,
}: {
  profile: ProfilePrefs;
  formId?: string;
  readOnly?: boolean;
}) {
  const router = useRouter();
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [tone, setTone] = useState<"ok" | "warn">("ok");
  const teen = profile.age_bracket === "13_to_17";
  const currentPermission = teen && hasCurrentTeenGuardianPermission(profile);
  // A refresh can bring a withdrawal from another device. Only submit choices
  // the student has actually changed since the last save.
  const [permissionEdit, setPermissionEdit] = useState<boolean | null>(null);
  const [consentEdit, setConsentEdit] = useState<boolean | null>(null);
  const needsReview = teen && Boolean(profile.teen_guardian_permission_withdrawn_at);
  const permission = !needsReview && (permissionEdit ?? currentPermission);
  const canEnableAI = profile.age_bracket === "adult" || (teen && currentPermission && permission);
  const aiConsent = canEnableAI && (consentEdit ?? profile.consent_ai);

  return (
    <form
      id={ready ? formId : undefined}
      method="post"
      aria-busy={!ready || pending}
      className="sd-profile-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (readOnly || pending) return;
        const formData = new FormData(event.currentTarget);
        const schoolYear = String(formData.get("school_year") ?? "").trim();
        startTransition(async () => {
          const result = await saveProfileCenter({
            display_name: String(formData.get("display_name") ?? ""),
            school_year: schoolYear ? Number(schoolYear) : null,
            timezone: String(formData.get("timezone") ?? ""),
            learning_hurdle: nullableValue(formData.get("learning_hurdle")) as ProfilePrefs["learning_hurdle"],
            study_schedule_preference: nullableValue(formData.get("study_schedule_preference")) as ProfilePrefs["study_schedule_preference"],
            ...(consentEdit !== null ? { consent_ai: aiConsent } : {}),
            ...(teen && permission !== currentPermission ? {
              guardianPermissionChange: permission ? "attest" : "withdraw",
            } : {}),
          });
          setTone(result.ok ? "ok" : "warn");
          setMessage(result.message);
          if (result.ok) {
            if ((permissionEdit === false || consentEdit === false) && typeof BroadcastChannel === "function") {
              const channel = new BroadcastChannel("tutoring-academy-coaching");
              channel.postMessage("stop");
              channel.close();
            }
            setConsentEdit(null);
            setPermissionEdit(null);
            router.refresh();
          }
        });
      }}
    >
      <fieldset disabled={!ready || pending || readOnly}>
        <label>
          <span>Display name</span>
          <input name="display_name" defaultValue={profile.display_name ?? ""} maxLength={80} />
        </label>
        <label>
          <span>School year</span>
          <select name="school_year" defaultValue={profile.school_year ?? ""}>
            <option value="">Not set</option>
            {Array.from({ length: 11 }, (_, index) => index + 6).map((year) => (
              <option key={year} value={year}>{profileSchoolYearLabel(year)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Timezone</span>
          <input name="timezone" defaultValue={profile.timezone} maxLength={80} />
        </label>
        <label>
          <span>Main learning hurdle</span>
          <select name="learning_hurdle" defaultValue={profile.learning_hurdle ?? ""}>
            <option value="">Not set</option>
            <option value="time_management">Managing time</option>
            <option value="exam_stress">Exam stress</option>
            <option value="complex_concepts">Complex concepts</option>
            <option value="staying_consistent">Staying consistent</option>
          </select>
        </label>
        <label>
          <span>Best study time</span>
          <select name="study_schedule_preference" defaultValue={profile.study_schedule_preference ?? ""}>
            <option value="">Not set</option>
            <option value="morning">Morning</option>
            <option value="after_practice">After practice</option>
            <option value="late_night">Late night</option>
          </select>
        </label>
        {teen && (
          <label className="sd-profile-check">
            <input
              type="checkbox"
              checked={permission}
              disabled={needsReview}
              aria-describedby={needsReview ? "permission-review" : undefined}
              onChange={(event) => {
                setPermissionEdit(event.target.checked === currentPermission ? null : event.target.checked);
                if (!event.target.checked) setConsentEdit(false);
              }}
            />
            <span>I have parent or guardian permission to use Tutoring Academy’s AI tutor.</span>
          </label>
        )}
        {needsReview ? (
          <p id="permission-review" role="status">Coaching is off. Ask your beta organizer to review renewed family permission before turning it back on.</p>
        ) : teen && !currentPermission && permission ? (
          <p role="status">Save permission first. You can choose coaching afterward.</p>
        ) : null}
        <label className="sd-profile-check">
          <input
            name="consent_ai"
            type="checkbox"
            checked={aiConsent}
            disabled={!canEnableAI}
            onChange={(event) => setConsentEdit(event.target.checked)}
          />
          <span>Allow age-appropriate AI coaching</span>
        </label>
      </fieldset>
      {message ? <p role="status" className="sd-profile-form-message" data-tone={tone}>{message}</p> : null}
    </form>
  );
}

function nullableValue(value: FormDataEntryValue | null): string | null {
  const normalized = typeof value === "string" ? value.trim() : "";
  return normalized || null;
}
