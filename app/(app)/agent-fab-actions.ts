// app/(app)/agent-fab-actions.ts
// Server action wrapping the agent-coach Edge Function for the global Agent
// Fab drawer (handoff_for_claude_code/designs/Agent Fab.dc.html, README §6).
"use server";

import { ELIGIBILITY_FIELDS, evaluateProfileEligibility } from "@/supabase/functions/_shared/auth-policy";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

type AssessmentAttemptStore = {
  from(table: "assessment_attempts"): {
    select(columns: string): {
      eq(
        column: string,
        value: string,
      ): {
        eq(
          column: string,
          value: string,
        ): {
          limit(count: number): Promise<{ data: Array<{ id: string }> | null }>;
        };
      };
    };
  };
};

const ChatInput = z.object({
  message: z.string().min(1).max(2000),
  pageLabel: z.string().max(80).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["student", "coach"]),
        content: z.string().max(2000),
      }),
    )
    .max(8)
    .default([]),
});

function calmError(rawMessage: string | undefined): string {
  const m = rawMessage ?? "";
  if (m.includes("quota")) {
    return "You've used your AI quota for today: resets at midnight.";
  }
  return "Tutoring Academy's offline for a moment. Try again shortly.";
}

export async function requestAgentCoach(
  input: z.infer<typeof ChatInput>,
): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
  const parsed = ChatInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid input." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const { data: profile } = await supabase
    .from("profiles")
    .select(ELIGIBILITY_FIELDS)
    .eq("user_id", user.id)
    .maybeSingle();

  if (profile?.age_bracket === "under_13") {
    return {
      ok: false,
      error: "AI features aren't available for under-13 accounts.",
    };
  }
  if (!profile || !evaluateProfileEligibility(profile).allowed) {
    return {
      ok: false,
      error: "Check AI coaching and permissions in Settings before chatting with your tutor.",
    };
  }
  const { data: openAssessments } = await (
    supabase as unknown as AssessmentAttemptStore
  )
    .from("assessment_attempts")
    .select("id")
    .eq("student_id", user.id)
    .eq("status", "in_progress")
    .limit(1);
  if ((openAssessments ?? []).length > 0) {
    return {
      ok: false,
      error: "Tutor chat is paused while a formal assessment is open.",
    };
  }

  const { data, error } = await supabase.functions.invoke("agent-coach", {
    body: { ownerId: user.id, ...parsed.data },
  });
  if (error) return { ok: false, error: calmError(error.message) };
  if (data?.error) return { ok: false, error: calmError(String(data.error)) };

  const content = typeof data?.content === "string" ? data.content.trim() : "";
  if (!content) return { ok: false, error: calmError(undefined) };
  return { ok: true, content };
}
