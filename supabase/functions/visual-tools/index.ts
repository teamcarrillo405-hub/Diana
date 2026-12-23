import { withStudentSecurity } from "../_shared/student-handler.ts";
import { loadStudentSupportFromRequest } from "../_shared/student-support-edge.ts";

// supabase/functions/visual-tools/index.ts
// Phase 17: visual learning tools for notes and diagram photos.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  checkTokenBudget,
  incrementTokens,
  logInteraction,
  resetBudgetIfNewDay,
} from "../_shared/safety.ts";
import { runAssignmentScopedHomeworkAdapter, type AssignmentHelpContext } from "../_shared/learning/assignment-help-boundary.ts";
import { buildPersonalizationPrompt, composeSystemPrompt } from "../_shared/system-prompts.ts";
import { adaptationLineForOwner } from "../_shared/adaptation.ts";

const TEXT_MODES = new Set(["mind_map", "concept_graph", "timeline", "comparison_table"]);
const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

const VISUAL_PROMPT = `You are Tutoring Academy's visual learning tool for a high-school student.

Return exactly one JSON object. Do not use markdown.

For mind_map or concept_graph:
{
  "title": string,
  "nodes": [{ "id": string, "label": string, "group": string | null }],
  "edges": [{ "from": string, "to": string, "label": string | null }],
  "events": [],
  "columns": [],
  "rows": []
}

For timeline:
{
  "title": string,
  "nodes": [],
  "edges": [],
  "events": [{ "date": string, "label": string, "note": string }],
  "columns": [],
  "rows": []
}

For comparison_table:
{
  "title": string,
  "nodes": [],
  "edges": [],
  "events": [],
  "columns": [string],
  "rows": [{ "label": string, "values": [string] }]
}

Rules:
- Keep labels short.
- Use only facts from the note text.
- For concept_graph, edge labels should explain relationships in 1 to 4 words.
- For timeline, include only events with visible date or clear order.
- For comparison_table, choose 2 to 4 concepts worth comparing.
- Calm tone. No shame/scolding words.`;

const DIAGRAM_PROMPT = `Analyze this class diagram photo for study support.
Return JSON only:
{
  "title": string,
  "annotations": [
    { "label": string, "x": number, "y": number, "prompt": string }
  ],
  "quizPrompt": string
}

x and y are percentages from 0 to 100 of the image width/height.
Label only visible, study-relevant parts. Do not invent details.`;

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

async function runDiagramAnnotation(
  assistance: AssignmentHelpContext,
  // deno-lint-ignore no-explicit-any
  supabase: { storage: any },
  ownerId: string,
  storageKey: string,
  bucket: string,
): Promise<{ content: string; tokens: number; model: string }> {
  const ext = (storageKey.split(".").pop() ?? "").toLowerCase();
  const mimeType = MIME_BY_EXT[ext];
  if (!mimeType) throw new Error("Pick a .jpg, .png, .webp, or .gif image.");

  const { data: blob, error } = await supabase.storage.from(bucket).download(storageKey);
  if (error || !blob) throw new Error("Diagram image not found.");
  const base64Data = uint8ArrayToBase64(new Uint8Array(await blob.arrayBuffer()));

  const system = composeSystemPrompt(DIAGRAM_PROMPT, {
    includeRefuseRedirect: true,
    includeFrustration: false,
    includeMinorSafety: true,
  });
  const modelResult = await runAssignmentScopedHomeworkAdapter(assistance, {
    task: "visual_tool",
    ownerId,
    // The service client also provides the RPC surface used by the guard.
    // deno-lint-ignore no-explicit-any
    supabase: supabase as any,
    system,
    user: "Annotate the diagram for study. Do not invent unseen labels.",
    parts: [
      { type: "image", mediaType: mimeType, data: base64Data },
      { type: "text", text: "Annotate the diagram for study. Do not invent unseen labels." },
    ],
    maxTokens: 900,
    quality: "quality",
    json: true,
    fallbackContent: JSON.stringify({
      title: "Diagram study check",
      annotations: [],
      quizPrompt: "Name one visible label and explain how it connects to another visible part.",
    }),
  });
  return {
    content: modelResult.content,
    tokens: modelResult.tokens,
    model: modelResult.model,
  };
}

Deno.serve(withStudentSecurity("visual-tools", async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders() });
  }

  try {
    const body = await req.json() as {
      ownerId?: unknown;
      noteId?: unknown;
      aiMode?: unknown;
      mode?: unknown;
      noteTitle?: unknown;
      text?: unknown;
      storageKey?: unknown;
      bucket?: unknown;
    };
    const ownerId = typeof body.ownerId === "string" ? body.ownerId : "";
    const noteId = typeof body.noteId === "string" ? body.noteId : null;
    const mode = typeof body.mode === "string" ? body.mode : "";
    const _aiMode = typeof body.aiMode === "string" ? body.aiMode : "green";
    if (!ownerId) return jsonResponse({ error: "ownerId required" }, 400);

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    await resetBudgetIfNewDay(ownerId, supabase);
    const { allowed } = await checkTokenBudget(ownerId, supabase);
    if (!allowed) {
      return jsonResponse({ error: "You've used your AI quota for today. It resets at midnight." }, 429);
    }

    let content = "";
    let tokens = 0;
    let model = "gpt-5-mini";
    if (mode === "diagram_annotation") {
      const storageKey = typeof body.storageKey === "string" ? body.storageKey : "";
      const bucket = typeof body.bucket === "string" && body.bucket.length > 0 ? body.bucket : "note-docs";
      const result = await runDiagramAnnotation({ request: req, body, feature: "visual-tools" }, supabase, ownerId, storageKey, bucket);
      content = result.content;
      tokens = result.tokens;
      model = result.model;
    } else {
      if (!TEXT_MODES.has(mode)) return jsonResponse({ error: "Unknown visual mode" }, 400);
      const noteTitle = typeof body.noteTitle === "string" ? body.noteTitle.slice(0, 200) : "Note";
      const text = typeof body.text === "string" ? body.text.slice(0, 7000) : "";
      if (text.trim().length < 20) return jsonResponse({ error: "Add a little more note text first." }, 400);

      const { data: profile } = await supabase
        .from("profiles")
        .select("interests")
        .eq("user_id", ownerId)
        .single();
      const personalization = buildPersonalizationPrompt({
        interests: Array.isArray(profile?.interests) ? profile.interests : [],
      });
      const systemPrompt = composeSystemPrompt(VISUAL_PROMPT, {
        includeRefuseRedirect: true,
        includeFrustration: false,
        includeMinorSafety: true,
        personalization: [personalization, await adaptationLineForOwner(ownerId, supabase), await loadStudentSupportFromRequest(req, ownerId)].filter(Boolean).join("\n") || null,
      });
      const modelResult = await runAssignmentScopedHomeworkAdapter({ request: req, body, feature: "visual-tools" }, {
        task: "visual_tool",
        ownerId,
        supabase,
        system: systemPrompt,
        user: `Mode: ${mode}\nTitle: ${noteTitle}\nNote text:\n${text}`,
        maxTokens: 1200,
        json: true,
        fallbackContent: "{}",
      });
      content = modelResult.content;
      tokens = modelResult.tokens;
      model = modelResult.model;
    }

    Promise.resolve()
      .then(async () => {
        await logInteraction(
          {
            ownerId,
            assignmentId: null,
            feature: "visual_tool",
            model,
            promptSummary: `${mode}:${noteId ?? "note"}`,
            tokensUsed: tokens,
          },
          supabase,
        );
        await incrementTokens(ownerId, tokens, supabase);
      })
      .catch((e) => console.warn("post-response side effects failed", e));

    return jsonResponse({ content });
  } catch (err) {
    if (err instanceof Response) return err;
    console.error("visual-tools error:", err);
    const message = err instanceof Error ? err.message : "Something went wrong. Try again.";
    return jsonResponse({ error: message }, 500);
  }
}));
