"use server";

import { createClient } from "@/lib/supabase/server";
import { studyBuddyEligibility } from "@/lib/assignment-help/study-buddy-eligibility";
import { ownerStorageKey, validateFileUpload } from "@/lib/security/upload-validation";

/**
 * Upload a recorded voice blob to Supabase Storage (note-audio bucket).
 * Returns the storage key so VoiceTextarea can pass it to transcribe-voice.
 */
async function uploadVoiceBlob(
  formData: FormData,
): Promise<{ ok: true; storageKey: string } | { ok: false; error: string }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const assignmentId = formData.get("assignmentId");
  if (assignmentId !== null && (typeof assignmentId !== "string" || !assignmentId.trim())) {
    return { ok: false, error: "Select your assignment before using dictation." };
  }
  const access = await studyBuddyEligibility(supabase, { ownerId: user.id, assignmentId, classId: null });
  if (!access.ok) return { ok: false, error: access.error };

  const file = formData.get("audio") as File | null;
  if (!file) return { ok: false, error: "No audio file provided." };
  const validation = await validateFileUpload("voiceAudio", file);
  if (!validation.ok) return { ok: false, error: validation.error };
  const storageKey = ownerStorageKey(user.id, "voice", `${crypto.randomUUID()}.${validation.value.extension}`);

  const { error } = await supabase.storage
    .from("note-audio")
    .upload(storageKey, file, { contentType: validation.value.mimeType });

  if (error) return { ok: false, error: error.message };
  return { ok: true, storageKey };
}

export async function transcribeVoiceBlob(
  formData: FormData,
): Promise<{ ok: true; text: string; storageKey: string } | { ok: false; error: string; storageKey?: string }> {
  const uploadResult = await uploadVoiceBlob(formData);
  if (!uploadResult.ok) return uploadResult;

  const supabase = await createClient();
  const result = await invokeVoiceTranscription(supabase, uploadResult.storageKey);

  return result.ok
    ? { ok: true, storageKey: uploadResult.storageKey, text: result.text }
    : { ok: false, storageKey: uploadResult.storageKey, error: result.error };
}

async function invokeVoiceTranscription(
  supabase: Awaited<ReturnType<typeof createClient>>,
  storageKey: string,
): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const { data, error } = await supabase.functions.invoke("transcribe-voice", {
    body: { audioStorageKey: storageKey, bucket: "note-audio" },
  });

  if (error) {
    console.error("Voice transcription function unavailable:", error);
    return {
      ok: false,
      error: "Tutoring Academy recorded the audio, but transcription is not connected right now. Check the transcribe-voice Edge Function deployment and secrets.",
    };
  }

  if (data?.ok === false || !data?.ok) {
    const message = typeof data?.message === "string"
      ? data.message
      : typeof data?.error === "string"
        ? data.error
        : "Transcription did not finish.";
    const detail = typeof data?.detail === "string" ? ` ${data.detail}` : "";
    return {
      ok: false,
      error: `${message}${detail}`.trim(),
    };
  }

  if (!data?.ok || typeof data.text !== "string" || !data.text.trim()) {
    return {
      ok: false,
      error: "Tutoring Academy recorded the audio, but no transcript came back. Try again or use the typed fallback.",
    };
  }

  return {
    ok: true,
    text: data.text.trim(),
  };
}
