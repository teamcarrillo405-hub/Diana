"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  applySubjectVerbosity,
  buildDataInventory,
  buildPrivacyExportPdf,
  categoryLabel,
  deletionRequestPatch,
  PRIVACY_DELETE_CATEGORIES,
  type NotificationPreferences,
  type PrivacyDeleteCategory,
} from "@/lib/privacy/export";
import { emailConfigured, sendEmail } from "@/lib/email/resend";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";

const NotificationPrefsInput = z.object({
  assignment_reminders: z.boolean(),
  ai_budget: z.boolean(),
  weekly_reflection: z.boolean(),
  parent_summary: z.boolean(),
  quiet_hours: z.boolean(),
});

const VerbosityInput = z.object({
  classId: z.string().uuid(),
  verbosity: z.enum(["minimal", "balanced", "detailed"]),
});

const BackupImportInput = z.object({
  profile: z.object({
    ai_verbosity_by_subject: z.record(z.string(), z.enum(["minimal", "balanced", "detailed"])).optional(),
    notification_preferences: NotificationPrefsInput.optional(),
    privacy_preferences: z.record(z.string(), z.unknown()).optional(),
    tts_enabled: z.boolean().optional(),
    dyslexia_font: z.boolean().optional(),
    high_contrast: z.boolean().optional(),
    reduced_motion: z.boolean().optional(),
  }),
});

const DeleteCategoryInput = z.object({
  category: z.enum(PRIVACY_DELETE_CATEGORIES),
});

export type DataExportResult =
  | { ok: true; data: string }
  | { ok: false; error: string };

export type AiHistoryEmailResult =
  | { ok: true; recordCount: number }
  | { ok: false; error: string };

const AI_HISTORY_EXPORT_DAYS = 45;
const MAX_EMAIL_ATTACHMENT_BYTES = 28 * 1024 * 1024;

export async function saveNotificationPreferences(
  input: NotificationPreferences,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = NotificationPrefsInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check notification settings." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to save settings." };

  const { error } = await supabase
    .from("profiles")
    .update({ notification_preferences: parsed.data as Json })
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function saveSubjectVerbosity(
  input: z.infer<typeof VerbosityInput>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = VerbosityInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check AI style settings." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to save settings." };

  const { data: profile } = await supabase
    .from("profiles")
    .select("ai_verbosity_by_subject")
    .eq("user_id", user.id)
    .single();
  const next = applySubjectVerbosity(
    profile?.ai_verbosity_by_subject,
    parsed.data.classId,
    parsed.data.verbosity,
  );
  const { error } = await supabase
    .from("profiles")
    .update({ ai_verbosity_by_subject: next as Json })
    .eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/settings");
  return { ok: true };
}

export async function exportUserDataJson(): Promise<DataExportResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to export your data." };

  const [
    profile,
    classes,
    assignments,
    notes,
    flashcards,
    studyArtifacts,
    studentStateSnapshots,
    authorshipLog,
    competitiveBenchmarks,
    teenTestObservations,
    aiInteractions,
    masteryConcepts,
    learnerProfileSnapshots,
    learningEvents,
    shareLinks,
    dailySupportChoices,
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).single(),
    supabase.from("classes").select("*").eq("owner_id", user.id),
    supabase.from("assignments").select("*").eq("owner_id", user.id),
    supabase.from("notes").select("*").eq("owner_id", user.id),
    supabase.from("flashcards").select("*").eq("owner_id", user.id),
    supabase.from("study_artifacts").select("*").eq("owner_id", user.id),
    supabase.from("student_state_snapshots").select("*").eq("owner_id", user.id),
    supabase.from("authorship_log").select("*").eq("owner_id", user.id),
    supabase.from("competitive_benchmark_runs").select("*").eq("owner_id", user.id),
    supabase.from("teen_test_observations").select("*").eq("owner_id", user.id),
    supabase.from("ai_interactions").select("*").eq("owner_id", user.id),
    supabase.from("mastery_concepts").select("*").eq("owner_id", user.id),
    supabase.from("learner_profile_snapshots").select("*").eq("owner_id", user.id),
    supabase.from("learning_events").select("*").eq("owner_id", user.id),
    supabase.from("share_links").select("*").eq("owner_id", user.id),
    supabase.from("student_daily_support_needs").select("need, updated_at, expires_at").eq("owner_id", user.id),
  ]);

  const exportQueries = [
    profile,
    classes,
    assignments,
    notes,
    flashcards,
    studyArtifacts,
    studentStateSnapshots,
    authorshipLog,
    competitiveBenchmarks,
    teenTestObservations,
    aiInteractions,
    masteryConcepts,
    learnerProfileSnapshots,
    learningEvents,
    shareLinks,
    dailySupportChoices,
  ];
  if (exportQueries.some((query) => query.error)) {
    return { ok: false, error: "Your export could not be prepared yet. Please try again." };
  }

  return { ok: true, data: JSON.stringify({
    exportedAt: new Date().toISOString(),
    ownerId: user.id,
    profile: profile.data,
    classes: classes.data ?? [],
    assignments: assignments.data ?? [],
    notes: notes.data ?? [],
    flashcards: flashcards.data ?? [],
    studyArtifacts: studyArtifacts.data ?? [],
    studentStateSnapshots: studentStateSnapshots.data ?? [],
    authorshipLog: authorshipLog.data ?? [],
    competitiveBenchmarks: competitiveBenchmarks.data ?? [],
    teenTestObservations: teenTestObservations.data ?? [],
    aiInteractions: aiInteractions.data ?? [],
    masteryConcepts: masteryConcepts.data ?? [],
    learnerProfileSnapshots: learnerProfileSnapshots.data ?? [],
    learningEvents: learningEvents.data ?? [],
    shareLinks: shareLinks.data ?? [],
    dailySupportChoices: dailySupportChoices.data ?? [],
  }, null, 2) };
}

export async function exportUserDataPdf(): Promise<DataExportResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to export your data." };
  const inventory = await inventoryForUser(user.id);
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .single();
  if (error) return { ok: false, error: "Your PDF could not be prepared yet. Please try again." };
  const pdf = buildPrivacyExportPdf({
    displayName: profile?.display_name ?? "Student",
    inventory,
  });
  return { ok: true, data: Buffer.from(pdf).toString("base64") };
}

export async function emailAiHistoryExport(): Promise<AiHistoryEmailResult> {
  if (!emailConfigured()) {
    return { ok: false, error: "Email delivery is not available yet." };
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.email) return { ok: false, error: "Sign in with an email address to request this export." };

  const cutoff = new Date(Date.now() - AI_HISTORY_EXPORT_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [interactions, authorship] = await Promise.all([
    supabase
      .from("ai_interactions")
      .select("created_at, feature, assignment_id, model, prompt_summary, tokens_used")
      .eq("owner_id", user.id)
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(10_000),
    supabase
      .from("authorship_log")
      .select("created_at, actor, event_type, assignment_id")
      .eq("owner_id", user.id)
      .gte("created_at", cutoff)
      .order("created_at", { ascending: false })
      .limit(10_000),
  ]);

  if (interactions.error || authorship.error) {
    return { ok: false, error: "Your AI activity export could not be prepared yet. Please try again." };
  }

  const rows = [
    ...(interactions.data ?? []).map((row) => ({
      createdAt: row.created_at,
      values: ["AI interaction", row.feature, row.assignment_id, row.model, row.prompt_summary, row.tokens_used],
    })),
    ...(authorship.data ?? []).map((row) => ({
      createdAt: row.created_at,
      values: ["Authorship record", `${row.actor}: ${row.event_type}`, row.assignment_id, null, null, null],
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const csv = [
    "created_at,record_type,activity,assignment_id,model,summary,tokens_used",
    ...rows.map((row) => [row.createdAt, ...row.values].map(aiHistoryCsvCell).join(",")),
  ].join("\n");
  if (Buffer.byteLength(csv, "utf8") > MAX_EMAIL_ATTACHMENT_BYTES) {
    return { ok: false, error: "This 45-day export is too large to email. Please try the full data export instead." };
  }

  const endDate = new Date().toISOString().slice(0, 10);
  const email = await sendEmail({
    to: user.email,
    subject: "Your Tutoring Academy AI activity export",
    html: `<p>Your AI activity from the last ${AI_HISTORY_EXPORT_DAYS} days is attached.</p>`,
    text: `Your AI activity from the last ${AI_HISTORY_EXPORT_DAYS} days is attached.`,
    attachments: [{
      filename: `tutoring-academy-ai-activity-${endDate}.csv`,
      content: Buffer.from(csv, "utf8").toString("base64"),
    }],
  });
  if (!email.ok) return { ok: false, error: "Your export could not be emailed yet. Please try again." };

  return { ok: true, recordCount: rows.length };
}

export async function exportProfileBackup(): Promise<DataExportResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to export your backup." };
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("ai_verbosity_by_subject, notification_preferences, privacy_preferences, tts_enabled, dyslexia_font, high_contrast, reduced_motion")
    .eq("user_id", user.id)
    .single();
  if (error) return { ok: false, error: "Your backup could not be prepared yet. Please try again." };
  return {
    ok: true,
    data: JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), profile }, null, 2),
  };
}

export async function importProfileBackup(
  input: { profile: unknown },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = BackupImportInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check backup file." };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to import settings." };

  const profile = parsed.data.profile;
  const { error } = await supabase.from("profiles").update({
    ...(profile.ai_verbosity_by_subject && { ai_verbosity_by_subject: profile.ai_verbosity_by_subject as Json }),
    ...(profile.notification_preferences && { notification_preferences: profile.notification_preferences as Json }),
    ...(profile.privacy_preferences && { privacy_preferences: profile.privacy_preferences as Json }),
    ...(typeof profile.tts_enabled === "boolean" && { tts_enabled: profile.tts_enabled }),
    ...(typeof profile.dyslexia_font === "boolean" && { dyslexia_font: profile.dyslexia_font }),
    ...(typeof profile.high_contrast === "boolean" && { high_contrast: profile.high_contrast }),
    ...(typeof profile.reduced_motion === "boolean" && { reduced_motion: profile.reduced_motion }),
  }).eq("user_id", user.id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  revalidatePath("/settings");
  return { ok: true };
}

export async function requestAccountDeletion(): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to request deletion." };
  const now = new Date().toISOString();
  const patch = deletionRequestPatch(now);

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      consent_ai: patch.consent_ai,
      daily_token_budget: patch.daily_token_budget,
      tokens_used_today: patch.tokens_used_today,
      privacy_preferences: patch.privacy_preferences as Json,
    })
    .eq("user_id", user.id);
  if (profileError) return { ok: false, error: profileError.message };

  const results = await Promise.all([
    supabase.from("classes").update({ ai_mode: "red" }).eq("owner_id", user.id),
    supabase.from("assignments").update({ ai_mode_override: "red" }).eq("owner_id", user.id),
    supabase.from("data_deletion_requests").insert({
      owner_id: user.id,
      ai_disabled_at: now,
      notes: "AI disabled immediately; export offered before account purge.",
    }),
  ]);
  if (results.some((result) => result.error)) {
    return {
      ok: false,
      error: "AI access was turned off, but the deletion request needs another try.",
    };
  }

  revalidatePath("/", "layout");
  revalidatePath("/settings");
  return { ok: true };
}

export async function deleteDataCategory(
  input: { category: PrivacyDeleteCategory },
): Promise<{ ok: true; label: string } | { ok: false; error: string }> {
  const parsed = DeleteCategoryInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a data category." };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in to clear data." };

  const category = parsed.data.category;
  const result = await deleteCategoryRows(supabase, user.id, category);
  if (result.error) return { ok: false, error: result.error.message };

  revalidatePath("/settings");
  if (category === "notes") revalidatePath("/notes");
  if (category === "flashcards") revalidatePath("/study");
  if (category === "study_artifacts") {
    revalidatePath("/notes");
    revalidatePath("/assignments");
    revalidatePath("/study");
  }
  if (category === "student_state_snapshots") revalidatePath("/dashboard");
  if (category === "authorship_log") revalidatePath("/settings");
  if (category === "competitive_benchmarks" || category === "teen_test_observations") revalidatePath("/proof");
  if (category === "mastery_concepts") revalidatePath("/classes");
  if (category === "student_daily_support_needs") revalidatePath("/dashboard");
  return { ok: true, label: categoryLabel(category) };
}

function aiHistoryCsvCell(value: string | number | null): string {
  const raw = value === null ? "" : String(value);
  const safe = /^[=+\-@]/u.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export async function inventoryForUser(ownerId: string) {
  const supabase = await createClient();
  const [
    classes,
    assignments,
    notes,
    flashcards,
    studyArtifacts,
    studentStateSnapshots,
    authorshipLog,
    competitiveBenchmarks,
    teenTestObservations,
    aiInteractions,
    masteryConcepts,
    learnerProfileSnapshots,
    learningEvents,
    shareLinks,
    dailySupportChoices,
  ] = await Promise.all([
    supabase.from("classes").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("assignments").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("notes").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("flashcards").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("study_artifacts").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("student_state_snapshots").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("authorship_log").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("competitive_benchmark_runs").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("teen_test_observations").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("ai_interactions").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("mastery_concepts").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("learner_profile_snapshots").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("learning_events").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("share_links").select("id", { count: "exact", head: true }).eq("owner_id", ownerId),
    supabase.from("student_daily_support_needs").select("owner_id", { count: "exact", head: true }).eq("owner_id", ownerId),
  ]);
  return buildDataInventory({
    classes: classes.count ?? 0,
    assignments: assignments.count ?? 0,
    notes: notes.count ?? 0,
    flashcards: flashcards.count ?? 0,
    studyArtifacts: studyArtifacts.count ?? 0,
    studentStateSnapshots: studentStateSnapshots.count ?? 0,
    authorshipLog: authorshipLog.count ?? 0,
    competitiveBenchmarks: competitiveBenchmarks.count ?? 0,
    teenTestObservations: teenTestObservations.count ?? 0,
    aiInteractions: aiInteractions.count ?? 0,
    masteryConcepts: masteryConcepts.count ?? 0,
    learnerProfileSnapshots: learnerProfileSnapshots.count ?? 0,
    learningEvents: learningEvents.count ?? 0,
    shareLinks: shareLinks.count ?? 0,
    dailySupportChoices: dailySupportChoices.count ?? 0,
  });
}

async function deleteCategoryRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerId: string,
  category: PrivacyDeleteCategory,
) {
  switch (category) {
    case "notes":
      return supabase.from("notes").delete().eq("owner_id", ownerId);
    case "flashcards":
      return supabase.from("flashcards").delete().eq("owner_id", ownerId);
    case "study_artifacts":
      return supabase.from("study_artifacts").delete().eq("owner_id", ownerId);
    case "student_state_snapshots":
      return supabase.from("student_state_snapshots").delete().eq("owner_id", ownerId);
    case "authorship_log":
      return supabase.from("authorship_log").delete().eq("owner_id", ownerId);
    case "competitive_benchmarks":
      return supabase.from("competitive_benchmark_runs").delete().eq("owner_id", ownerId);
    case "teen_test_observations":
      return supabase.from("teen_test_observations").delete().eq("owner_id", ownerId);
    case "ai_interactions":
      return supabase.from("ai_interactions").delete().eq("owner_id", ownerId);
    case "mastery_concepts":
      return supabase.from("mastery_concepts").delete().eq("owner_id", ownerId);
    case "learner_profile_snapshots":
      return supabase.from("learner_profile_snapshots").delete().eq("owner_id", ownerId);
    case "learning_events":
      return supabase.from("learning_events").delete().eq("owner_id", ownerId);
    case "share_links":
      return supabase.from("share_links").delete().eq("owner_id", ownerId);
    case "session_handoff":
      return supabase.from("session_handoffs").delete().eq("owner_id", ownerId);
    case "student_daily_support_needs":
      return supabase.from("student_daily_support_needs").delete().eq("owner_id", ownerId);
  }
}
