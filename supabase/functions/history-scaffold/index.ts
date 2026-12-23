import { withStudentSecurity } from "../_shared/student-handler.ts";
import { loadStudentSupportFromRequest } from "../_shared/student-support-edge.ts";

// supabase/functions/history-scaffold/index.ts
// Phase 20: history and social studies scaffold engine.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checkTokenBudget,
  incrementTokens,
  logInteraction,
  resetBudgetIfNewDay,
  type SafetyMediaInput,
} from "../_shared/safety.ts";
import { runAssignmentScopedHomeworkAdapter, type AssignmentHelpContext } from "../_shared/learning/assignment-help-boundary.ts";
import { buildPersonalizationPrompt, composeSystemPrompt } from "../_shared/system-prompts.ts";
import { adaptationLineForOwner } from "../_shared/adaptation.ts";

const TEXT_MODES = new Set(["primary_source", "cause_effect", "happ", "dbq", "compare", "current_events"]);
const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const HISTORY_PROMPT = `You are Tutoring Academy's history and social studies scaffold engine for a high-school student.

Methodology:
- Evidence first. Ask the student to observe source details before interpretation.
- Never write the essay for the student.
- Primary source mode creates annotation prompts, not conclusions.
- Cause-effect mode creates a branching chain with evidence checkpoints.
- HAPP mode covers Historical context, Audience, Purpose, and Point of view.
- DBQ mode creates a six-part outline from the provided documents or prompt.
- Compare mode uses lenses such as context, evidence, cause, impact, and limitation.
- Current events mode connects a historical pattern to today while naming differences.

Return exactly one JSON object:
{
  "title": string,
  "cards": [
    { "label": string, "prompt": string, "sentenceFrame": string | null, "evidenceHint": string | null }
  ],
  "causeEffect": [
    { "cause": string, "effect": string, "connector": string | null }
  ],
  "happ": [
    { "key": "historical_context" | "audience" | "purpose" | "point_of_view", "prompt": string, "evidenceHint": string | null }
  ],
  "dbqOutline": [
    { "label": string, "goal": string, "evidenceSlots": string[] }
  ],
  "comparison": [
    { "lens": string, "first": string, "second": string, "bridge": string | null }
  ],
  "currentConnections": [
    { "then": string, "now": string, "bridgeQuestion": string }
  ],
  "checkPrompt": string
}

Rules:
- Use only the student's provided source, prompt, and class context.
- If evidence is missing, ask for the missing source detail.
- Keep prompts short and student-actionable.
- Calm tone. No shame/scolding words. No exclamation marks.`;

const MAP_PROMPT = `Analyze this map image for social studies support.
Return JSON only:
{
  "title": string,
  "annotations": [
    { "label": string, "x": number, "y": number, "prompt": string }
  ],
  "quizPrompt": string
}

x and y are percentages from 0 to 100 of the image width/height.
Label only visible, study-relevant regions, routes, borders, or symbols.
Prompts should ask the student to connect the map detail to history, geography, government, or economics.
Do not invent unseen regions.`;

function corsHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    "Access-Control-Allow-Headers": "authorization, content-type",
    ...extra,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders({ "Content-Type": "application/json" }),
  });
}

function uint8ArrayToBase64(uint8Array: Uint8Array): string {
  let binary = "";
  const chunkSize = 8192;
  for (let i = 0; i < uint8Array.length; i += chunkSize) {
    binary += String.fromCharCode(...uint8Array.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function loadMapImage(
  // deno-lint-ignore no-explicit-any
  supabase: { storage: any },
  storageKey: string,
  bucket: string,
): Promise<SafetyMediaInput> {
  const ext = (storageKey.split(".").pop() ?? "").toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) throw new Error("Pick a .jpg, .png, .webp, or .gif image.");

  const { data: blob, error } = await supabase.storage.from(bucket).download(storageKey);
  if (error || !blob) throw new Error("Map image not found.");
  return {
    mediaType: mimeType,
    data: uint8ArrayToBase64(new Uint8Array(await blob.arrayBuffer())),
  };
}

async function runMapAnnotation(
  assistance: AssignmentHelpContext,
  ownerId: string,
  // deno-lint-ignore no-explicit-any
  supabase: any,
  image: SafetyMediaInput,
): Promise<{ content: string; tokens: number; model: string }> {
  const ai = await runAssignmentScopedHomeworkAdapter(assistance, {
    task: "visual_tool",
    ownerId,
    supabase,
    system: MAP_PROMPT,
    user: "Annotate the map for a student label quiz. Use visible map details only.",
    maxTokens: 900,
    json: true,
    quality: "quality",
    parts: [
      { type: "text", text: "Annotate the map for a student label quiz. Use visible map details only." },
      { type: "image", mediaType: image.mediaType, data: image.data },
    ],
    fallbackContent: JSON.stringify({ title: "Map study", annotations: [], quizPrompt: "Name one visible detail from the map." }),
  });
  return {
    content: ai.content,
    tokens: ai.tokens,
    model: ai.model,
  };
}
Deno.serve(withStudentSecurity("history-scaffold", async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders() });

  try {
    const body = await req.json() as {
      ownerId?: unknown;
      assignmentId?: unknown;
      aiMode?: unknown;
      mode?: unknown;
      sourceText?: unknown;
      classContext?: unknown;
      storageKey?: unknown;
      bucket?: unknown;
    };
    const ownerId = typeof body.ownerId === "string" ? body.ownerId : "";
    const assignmentId = typeof body.assignmentId === "string" ? body.assignmentId : null;
    const mode = typeof body.mode === "string" ? body.mode : "";
    const _aiMode = typeof body.aiMode === "string" ? body.aiMode : "green";
    const sourceText = typeof body.sourceText === "string" ? body.sourceText.slice(0, 10000) : "";
    const classContext = typeof body.classContext === "string" ? body.classContext.slice(0, 3000) : "";
    if (!ownerId) return jsonResponse({ error: "ownerId required" }, 400);
    if (!TEXT_MODES.has(mode) && mode !== "map_annotation") {
      return jsonResponse({ error: "mode required" }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    await resetBudgetIfNewDay(ownerId, supabase);
    const { allowed } = await checkTokenBudget(ownerId, supabase);
    if (!allowed) return jsonResponse({ error: "You've used your AI quota for today - resets at midnight." }, 429);

    let content = "";
    let tokens = 0;
    let model = "gpt-5-mini";

    if (mode === "map_annotation") {
      const storageKey = typeof body.storageKey === "string" ? body.storageKey : "";
      const bucket = typeof body.bucket === "string" && body.bucket.length > 0 ? body.bucket : "note-docs";
      if (!storageKey) return jsonResponse({ error: "storageKey required" }, 400);
      const image = await loadMapImage(supabase, storageKey, bucket);
      const result = await runMapAnnotation({ request: req, body, feature: "history-scaffold" }, ownerId, supabase, image);
      content = result.content;
      tokens = result.tokens;
      model = result.model;
    } else {
      if (sourceText.trim().length < 5) return jsonResponse({ error: "Add the source or prompt first." }, 400);
      const { data: profile } = await supabase
        .from("profiles")
        .select("interests")
        .eq("user_id", ownerId)
        .single();
      const personalization = buildPersonalizationPrompt({
        interests: Array.isArray(profile?.interests) ? profile.interests : [],
      });
      const systemPrompt = composeSystemPrompt(HISTORY_PROMPT, {
        includeRefuseRedirect: true,
        includeFrustration: true,
        includeMinorSafety: true,
        personalization: [personalization, await adaptationLineForOwner(ownerId, supabase), await loadStudentSupportFromRequest(req, ownerId)].filter(Boolean).join("\n") || null,
      });
      const ai = await runAssignmentScopedHomeworkAdapter({ request: req, body, feature: "history-scaffold" }, {
        task: "history_scaffold",
        ownerId,
        supabase,
        system: systemPrompt,
        user: `Mode: ${mode}\nSource or prompt:\n${sourceText}\n\nClass context:\n${classContext}`,
        maxTokens: 650,
        quality: "quality",
        json: true,
      });
      content = ai.content;
      tokens = ai.tokens;
      model = ai.model;
    }

    Promise.resolve()
      .then(async () => {
        await logInteraction({
          ownerId,
          assignmentId,
          feature: "history_scaffold",
          model,
          promptSummary: `${mode}:${sourceText.slice(0, 180) || "map"}`,
          tokensUsed: tokens,
        }, supabase);
        await incrementTokens(ownerId, tokens, supabase);
      })
      .catch(() => console.warn("post-response side effects did not complete"));

    return jsonResponse({ content });
  } catch (err) {
    if (err instanceof Response) return err;
    console.error("history-scaffold request did not complete");
    return jsonResponse({ error: "History help is unavailable right now." }, 500);
  }
}));
