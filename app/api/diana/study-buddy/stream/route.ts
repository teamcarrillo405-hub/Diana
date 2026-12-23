import { POST as runBufferedStudyBuddy } from "../route";

import { parseTutorResponseEvidence } from "@/lib/ai/tutor-response-evidence";
import { parseVisibleTutorProviderState } from "@/lib/assignment-help/provider-state";
import type {
  StudyBuddyRouteResponse,
  StudyBuddyStreamEvent,
} from "@/lib/assignment-workspace-contracts";

const encoder = new TextEncoder();

function encodeEvent(event: StudyBuddyStreamEvent): Uint8Array {
  return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const headers = new Headers(request.headers);
  headers.set("Content-Type", "application/json");

  const abort=new AbortController();
  let cancelled=false;
  const onAbort=()=>abort.abort(request.signal.reason);
  request.signal.addEventListener("abort",onAbort,{once:true});
  if(request.signal.aborted) onAbort();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      if(abort.signal.aborted){request.signal.removeEventListener("abort",onAbort);controller.close();return;}
      controller.enqueue(encodeEvent({ type: "thinking" }));
      try {
        const bufferedRequest = new Request(request.url.replace(/\/stream(?:\?.*)?$/u, ""), {
          method: "POST",
          headers,
          body: rawBody,
          signal: abort.signal,
        });
        const bufferedResponse = await runBufferedStudyBuddy(bufferedRequest);
        const payload = await bufferedResponse.json() as StudyBuddyRouteResponse;
        if(abort.signal.aborted) return;
        const evidence = parseTutorResponseEvidence("evidence" in payload ? payload.evidence : null);
        const providerState = parseVisibleTutorProviderState(
          "providerState" in payload ? payload.providerState : null,
        );
        const completeEnvelope = payload.ok && payload.response && evidence && providerState
          ? { response: payload.response, evidence, providerState,
              ...(payload.provider ? { provider: payload.provider } : {}),
              ...(payload.routing ? { routing: payload.routing } : {}),
            }
          : null;

        if (!bufferedResponse.ok || !completeEnvelope) {
          const error = providerState?.visible
            ? providerState.message ?? "Tutoring Academy was interrupted before the reply finished."
            : !payload.ok
              ? payload.error
              : "Tutoring Academy could not verify the tutor response envelope. Please try again.";
          if (
            bufferedResponse.status === 429 ||
            bufferedResponse.status >= 500 ||
            (bufferedResponse.ok && payload.ok)
          ) {
            const retryAfter = Number(bufferedResponse.headers.get("Retry-After") ?? 0);
            controller.enqueue(encodeEvent({
              type: "retryable_error",
              error,
              retryAfterMs: Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : undefined,
              evidence: evidence ?? undefined,
              providerState: providerState ?? undefined,
            }));
          } else {
            controller.enqueue(encodeEvent({
              type: "interrupted",
              error,
              evidence: evidence ?? undefined,
              providerState: providerState ?? undefined,
            }));
          }
          return;
        }

        // Only publish the validated completed turn; never simulate provider token streaming.
        controller.enqueue(encodeEvent({ type: "complete", ...completeEnvelope }));
      } catch {
        if(abort.signal.aborted) return;
        controller.enqueue(encodeEvent({
          type: "retryable_error",
          error: "Tutoring Academy was interrupted before the reply finished. Your message is still here.",
        }));
      } finally {
        request.signal.removeEventListener("abort",onAbort);
        if(!cancelled) controller.close();
      }
    },
    cancel(reason){cancelled=true;abort.abort(reason);request.signal.removeEventListener("abort",onAbort);},
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      Connection: "keep-alive",
    },
  });
}

export const runtime = "nodejs";
