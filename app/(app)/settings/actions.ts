"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { hasCurrentTeenGuardianPermission, TEEN_GUARDIAN_PERMISSION_POLICY_VERSION } from "@/lib/learner-access-policy";
import { createClient } from "@/lib/supabase/server";

const Prefs = z.object({
  font_size: z.enum(["small","normal","large","xlarge"]).optional(),
  line_spacing: z.enum(["compact","normal","loose"]).optional(),
  dyslexia_font: z.boolean().optional(),
  reduced_motion: z.boolean().optional(),
  high_contrast: z.boolean().optional(),
  tts_enabled: z.boolean().optional(),
  tts_provider: z.enum(["browser", "openai", "elevenlabs"]).optional(),
  tts_speed: z.number().min(0.7).max(1.5).optional(),
  tts_pitch: z.number().min(0.5).max(1.5).optional(),
  tts_voice: z.string().trim().min(1).max(80).optional(),
  bionic_reading: z.boolean().optional(),
  visual_pacing: z.enum(["off", "word", "line"]).optional(),
  line_focus: z.boolean().optional(),
  reading_letter_spacing: z.enum(["normal", "wide", "wider"]).optional(),
  reading_word_spacing: z.enum(["normal", "wide", "wider"]).optional(),
  reading_font: z.enum(["system","lexend","atkinson","opendyslexic"]).optional(), // F19
});

const ProfileCenterInput = z.object({
  display_name: z.string().trim().min(1).max(80),
  school_year: z.number().int().min(6).max(16).nullable(),
  timezone: z.string().trim().min(1).max(80),
  learning_hurdle: z
    .enum(["time_management", "exam_stress", "complex_concepts", "staying_consistent"])
    .nullable(),
  study_schedule_preference: z
    .enum(["morning", "after_practice", "late_night"])
    .nullable(),
  consent_ai: z.boolean().optional(),
  guardianPermissionChange: z.enum(["attest", "withdraw"]).optional(),
});

export async function savePrefs(input: z.infer<typeof Prefs>) {
  const parsed = Prefs.safeParse(input);
  if (!parsed.success) return { error: "Invalid input." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const { error } = await supabase
    .from("profiles")
    .update(parsed.data)
    .eq("user_id", user.id);
  if (error) return { error: error.message };

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveProfileCenter(
  input: z.infer<typeof ProfileCenterInput>,
): Promise<{ ok: true; message: string } | { ok: false; message: string }> {
  const parsed = ProfileCenterInput.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Check the highlighted profile values and try again." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again to save these settings." };

  const { data: currentProfile, error: currentProfileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (currentProfileError || !currentProfile) {
    return { ok: false, message: "Tutoring Academy could not verify this profile yet. Try again in a moment." };
  }
  if (currentProfile.age_bracket === "under_13") {
    return { ok: false, message: "Tutoring Academy accounts are not available for students under 13." };
  }

  if (currentProfile.age_bracket !== "adult" && currentProfile.age_bracket !== "13_to_17") {
    return { ok: false, message: "Tutoring Academy could not verify your age. Please contact support." };
  }

  const { guardianPermissionChange, ...values } = parsed.data;
  const teen = currentProfile.age_bracket === "13_to_17";
  const current = teen && hasCurrentTeenGuardianPermission(currentProfile);
  const withdraw = teen && guardianPermissionChange === "withdraw";
  const attest = teen && !current && guardianPermissionChange === "attest";
  if (attest && currentProfile.teen_guardian_permission_withdrawn_at) {
    return { ok: false, message: "Ask your beta organizer to review renewed family permission first." };
  }
  if (teen && values.consent_ai && !withdraw && !current && !attest) {
    return { ok: false, message: "Parent or guardian permission is required to turn on AI coaching." };
  }
  // An ordinary profile save never renews permission. The database stamps changes.
  const profileValues = {
    ...values,
    ...(withdraw ? {
      consent_ai: false,
      ...(current ? { teen_guardian_permission_withdrawn_at: new Date().toISOString() } : {}),
    } : attest ? {
      // A renewed permission statement is separate from choosing coaching.
      consent_ai: false,
      teen_guardian_permission_attested_at: new Date().toISOString(),
      teen_guardian_permission_policy_version: TEEN_GUARDIAN_PERMISSION_POLICY_VERSION,
      teen_guardian_permission_source: "profile_center_attestation",
      teen_guardian_permission_withdrawn_at: null,
    } : {}),
  };

  const { error } = await supabase
    .from("profiles")
    .update(profileValues)
    .eq("user_id", user.id);
  if (error) {
    if (/learning_hurdle|study_schedule_preference/iu.test(error.message)) {
      const {
        learning_hurdle: _learningHurdle,
        study_schedule_preference: _studySchedule,
        ...legacyProfileValues
      } = profileValues;
      const { error: legacyError } = await supabase
        .from("profiles")
        .update(legacyProfileValues)
        .eq("user_id", user.id);
      if (!legacyError) {
        revalidatePath("/", "layout");
        revalidatePath("/settings");
        revalidatePath("/me");
        return {
          ok: true,
          message: "Profile saved. New onboarding choices will save after the database update.",
        };
      }
    }
    return {
      ok: false,
      message: "Tutoring Academy could not save these settings yet. Try again in a moment.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/settings");
  revalidatePath("/me");
  return { ok: true, message: "Settings saved." };
}
