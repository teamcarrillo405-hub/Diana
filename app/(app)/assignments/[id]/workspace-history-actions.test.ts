import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

import { loadAssignmentProblemMessages, upsertAssignmentProblemMessage } from "./workspace-state-actions";
import { parseTutorTurnDetails, serializeTutorTurnDetails } from "@/lib/tutor-conversation";
import type { TutorTeachingBlock } from "@/lib/tutor-teaching-blocks";

const assignmentId = "11111111-1111-4111-8111-111111111111";
const problemId = "22222222-2222-4222-8222-222222222222";
const messageId = "33333333-3333-4333-8333-333333333333";
const block: TutorTeachingBlock = { schemaVersion: 1, id: "table-1", kind: "table", title: "Motion data", description: "Provided measurements.", columns: ["Time (s)", "Distance (m)"], rows: [["0", "0"], ["1", "4"]] };
const evidence = { verificationLevel: "ai_guidance" as const, confidence: 0.5, validatedAnchors: [], verifierResult: null, limitations: ["An illustrative teaching example."], escalationReason: null };
const providerState = { availability: "available" as const, visible: false, title: null, message: null, reasonCode: null, retryable: false, retryAfterSeconds: null, verificationLevelCap: "tool_checked" as const, confidenceCap: 1, escalationReason: null };
const details = { teachingBlocks: [block], evidence, providerState, inputMode: "voice" as const, sentAt: 1_700_000_000_000, sequence: 2 };
function message(index: number) {
  return { id: index === 0 ? messageId : `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`, problem_id: problemId, role: "assistant", content: `Teaching turn ${index}`, attachments: [], visual_aid: serializeTutorTurnDetails(details), completion_state: "complete", client_turn_id: `voice:turn-${index}`, created_at: new Date(Date.UTC(2026, 10, 19, 0, 0, 60-index)).toISOString() };
}
function setup(input: { rows?: unknown[]; signedIn?: boolean; ownsProblem?: boolean; error?: unknown } = {}) {
  const problem: any = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => ({ data: input.ownsProblem === false ? null : { id: problemId }, error: null })) };
  problem.select.mockReturnValue(problem); problem.eq.mockReturnValue(problem);
  let written: Record<string, unknown> | null = null;
  const messages: any = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), or: vi.fn(), upsert: vi.fn((value: Record<string, unknown>) => { written = value; return messages; }), single: vi.fn(async () => ({ data: { ...message(0), ...written }, error: input.error ?? null })), then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve({ data: input.rows ?? [], error: input.error ?? null }).then(resolve, reject) };
  for (const name of ["select", "eq", "order", "limit", "or"]) messages[name].mockReturnValue(messages);
  const supabase = { auth: { getUser: vi.fn(async () => ({ data: { user: input.signedIn === false ? null : { id: "student-1" } } })) }, from: vi.fn((table: string) => table === "assignment_problems" ? problem : messages) };
  mocks.createClient.mockResolvedValue(supabase);
  return { problem, messages, supabase };
}
beforeEach(() => vi.clearAllMocks());

describe("saved tutoring history and metadata", () => {
  it("loads a bounded, chronological page only from the owned assignment and problem", async () => {
    const rows = Array.from({ length: 31 }, (_, index) => message(index));
    const { problem, messages } = setup({ rows });
    const result = await loadAssignmentProblemMessages({ assignmentId, problemId });
    expect(problem.eq.mock.calls).toEqual([["id", problemId], ["assignment_id", assignmentId], ["owner_id", "student-1"]]);
    expect(messages.eq.mock.calls).toEqual([["owner_id", "student-1"], ["assignment_id", assignmentId], ["problem_id", problemId]]);
    expect(messages.limit).toHaveBeenCalledWith(31);
    expect(messages.order.mock.calls).toEqual([["created_at", { ascending: false }], ["id", { ascending: false }]]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.hasMore).toBe(true);
    expect(result.value.messages).toHaveLength(30);
    expect(result.value.messages[0].content).toBe("Teaching turn 29");
    expect(result.value.messages.at(-1)?.content).toBe("Teaching turn 0");
    expect(parseTutorTurnDetails(result.value.messages[0].visualAid)).toMatchObject(details);
  });

  it("uses a stable same-timestamp cursor and validates it before account access", async () => {
    const { messages } = setup();
    const before = { createdAt: "2026-11-19T00:00:00.000Z", id: messageId };
    expect((await loadAssignmentProblemMessages({ assignmentId, problemId, before })).ok).toBe(true);
    expect(messages.or).toHaveBeenCalledWith(`created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${messageId})`);
    vi.clearAllMocks();
    expect((await loadAssignmentProblemMessages({ assignmentId, problemId, before: { ...before, id: "bad-id" } })).ok).toBe(false);
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("does not reveal history from another account or an unavailable problem", async () => {
    const { supabase } = setup({ ownsProblem: false, rows: [message(0)] });
    expect((await loadAssignmentProblemMessages({ assignmentId, problemId })).ok).toBe(false);
    expect(supabase.from).toHaveBeenCalledTimes(1);
    setup({ signedIn: false });
    expect((await loadAssignmentProblemMessages({ assignmentId, problemId })).ok).toBe(false);
  });

  it("round-trips the exact teaching, voice ordering and trust metadata through saving", async () => {
    const { messages } = setup();
    const result = await upsertAssignmentProblemMessage({ assignmentId, problemId, role: "assistant", content: "Look at the data table.", attachments: [], visualAid: serializeTutorTurnDetails(details), completionState: "complete", clientTurnId: "voice:saved-turn" });
    expect(messages.upsert).toHaveBeenCalledWith(expect.objectContaining({ owner_id: "student-1", assignment_id: assignmentId, problem_id: problemId, role: "assistant", client_turn_id: "voice:saved-turn" }), { onConflict: "owner_id,problem_id,role,client_turn_id" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(parseTutorTurnDetails(result.value.visualAid)).toMatchObject(details);
  });

  it("keeps interrupted replies and exposes a readable history error", async () => {
    setup({ rows: [{ ...message(0), completion_state: "interrupted" }] });
    const result = await loadAssignmentProblemMessages({ assignmentId, problemId });
    expect(result.ok && result.value.messages[0].completionState).toBe("interrupted");
    setup({ error: { code: "unavailable" } });
    expect(await loadAssignmentProblemMessages({ assignmentId, problemId })).toEqual({ ok: false, error: "Earlier messages could not be loaded. Your current conversation is still here." });
  });
});
