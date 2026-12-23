import { withStudentSecurity } from "../_shared/student-handler.ts";
import { loadStudentSupportFromRequest } from "../_shared/student-support-edge.ts";

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checkTokenBudget,
  incrementTokens,
  logInteraction,
  resetBudgetIfNewDay,
} from "../_shared/safety.ts";
import { runAssignmentScopedHomeworkAdapter } from "../_shared/learning/assignment-help-boundary.ts";
import { composeSystemPrompt } from "../_shared/system-prompts.ts";
import { adaptationLineForOwner } from "../_shared/adaptation.ts";

const MODES = ["health_question", "movement_goal", "cpr_first_aid", "sleep_recovery"] as const;
type HealthMode = (typeof MODES)[number];

const HEALTH_PROMPT = `You are Tutoring Academy's PE, health, and wellness scaffold.
Return ONLY JSON:
{
  "prompts": ["student-facing question first"],
  "cards": [{"title": "short", "body": "short explanation", "action": "student action"}],
  "checklist": ["short check"]
}
Rules:
- Keep health class answers calm, factual, medically accurate, and age-appropriate.
- Do not diagnose, prescribe, or replace a clinician, school nurse, counselor, guardian, or emergency service.
- For urgent symptoms or immediate safety concerns, tell the student to get in-person help now.
- For reproductive health, use neutral biology terms and tell the student to follow class materials and ask a trusted adult or clinician for personal situations.
- For nutrition, focus on energy, hydration, regular meals, and class concepts. Do not create body-size or restriction goals.
- For mental health, validate feelings, suggest a small support step, and name trusted support.
- For CPR and first aid, frame content as study support and defer to certified course protocol.
- Keep every item short.`;

const corsHeaders = {
  "Access-Control-Allow-Headers": "authorization, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(withStudentSecurity("health-scaffold", async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json() as {
      ownerId?: unknown;
      assignmentId?: unknown;
      mode?: unknown;
      prompt?: unknown;
      aiMode?: unknown;
      classContext?: unknown;
    };
    const ownerId = typeof body.ownerId === "string" ? body.ownerId : "";
    const assignmentId = typeof body.assignmentId === "string" ? body.assignmentId : null;
    const mode = MODES.includes(body.mode as HealthMode) ? body.mode as HealthMode : null;
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const _aiMode = typeof body.aiMode === "string" ? body.aiMode : "green";
    const classContext = typeof body.classContext === "string" ? body.classContext : "";

    if (!ownerId || !mode || prompt.length < 2) return json({ error: "Missing scaffold input" }, 400);
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    await resetBudgetIfNewDay(ownerId, supabase);
    const { allowed } = await checkTokenBudget(ownerId, supabase);
    if (!allowed) return json({ error: "You've used your AI quota for today - resets at midnight." }, 429);

    const system = composeSystemPrompt(HEALTH_PROMPT, {
      includeRefuseRedirect: true,
      includeFrustration: true,
      includeMinorSafety: true,
      personalization: [
        await adaptationLineForOwner(ownerId, supabase),
        await loadStudentSupportFromRequest(req, ownerId),
      ].filter(Boolean).join("\n") || null,
    });

    const ai = await runAssignmentScopedHomeworkAdapter({ request: req, body, feature: "health-scaffold" }, {

      task: "health_scaffold",
      ownerId,
      supabase,
      system,
      user: [
        `Mode: ${mode}`,
        classContext ? `Class context:\n${classContext.slice(0, 2500)}` : "",
        `Student context:\n${prompt.slice(0, 5000)}`,
      ].filter(Boolean).join("\n\n"),
      maxTokens: 550,
      json: true,
    });
    const raw = ai.content;
    const tokens = ai.tokens;

    Promise.resolve()
      .then(async () => {
        await logInteraction({
          ownerId,
          assignmentId,
          feature: "health_scaffold",
          model: ai.model,
          promptSummary: `${mode}: ${prompt}`.slice(0, 200),
          tokensUsed: tokens,
        }, supabase);
        await incrementTokens(ownerId, tokens, supabase);
      })
      .catch((e) => console.warn("health-scaffold side effects failed", e));

    return json({ raw });
  } catch (err) {
    if (err instanceof Response) return err;
    console.error("health-scaffold error:", err);
    return json({ error: "Internal error" }, 500);
  }
}));
