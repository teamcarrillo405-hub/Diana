import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn(), loadKernel: vi.fn(), saveArtifact: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/assignment-help/server-understanding", () => ({ loadAssignmentHomeworkKernel: mocks.loadKernel }));
vi.mock("./hm-actions", () => ({ saveAssignmentArtifactBlock: mocks.saveArtifact }));

import { saveTutorExampleToWork } from "./workspace-teaching-actions";
import { serializeTutorTurnDetails } from "@/lib/tutor-conversation";
import type { TutorTeachingBlock } from "@/lib/tutor-teaching-blocks";

const assignmentId = "11111111-1111-4111-8111-111111111111";
const problemId = "22222222-2222-4222-8222-222222222222";
const block: TutorTeachingBlock = { schemaVersion: 1, id: "crossing-1", kind: "function_graph", title: "Two functions", description: "An example comparing two lines.", expressions: [{ expression: "x", label: "y=x" }, { expression: "2-x", label: "y=2-x" }], viewport: { xMin: -2, xMax: 4, yMin: -2, yMax: 4 }, xLabel: "x", yLabel: "y" };
const validInput = { assignmentId, problemId, clientTurnId: "assistant-turn-1", blockId: block.id, studentConfirmed: true as const };

function query(data: unknown, error: unknown = null) {
  const result: any = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn(async () => ({ data, error })) };
  result.select.mockReturnValue(result); result.eq.mockReturnValue(result);
  return result;
}
function setup(input: { signedIn?: boolean; ownsProblem?: boolean; turn?: unknown; turnError?: unknown } = {}) {
  const problem = query(input.ownsProblem === false ? null : { id: problemId });
  const turn = query(input.turn === undefined ? { visual_aid: serializeTutorTurnDetails({ teachingBlocks: [block], inputMode: "voice", sentAt: 1_700_000_000_000 }), completion_state: "complete" } : input.turn, input.turnError);
  const supabase = { auth: { getUser: vi.fn(async () => ({ data: { user: input.signedIn === false ? null : { id: "student-1" } } })) }, from: vi.fn((table: string) => table === "assignment_problems" ? problem : turn) };
  mocks.createClient.mockResolvedValue(supabase);
  return { problem, turn, supabase };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.loadKernel.mockResolvedValue({ profile: { artifactType: "problem_set" } });
  mocks.saveArtifact.mockResolvedValue({ ok: true });
});

describe("student adoption of a saved tutor demonstration", () => {
  it("requires the student's explicit confirmation before any account or artifact access", async () => {
    expect(await saveTutorExampleToWork({ ...validInput, studentConfirmed: false } as never)).toEqual({ ok: false, error: "Choose the example you want to save." });
    expect(mocks.createClient).not.toHaveBeenCalled();
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
  });

  it("saves the exact owned assistant block with tutor attribution and stable identity", async () => {
    const { problem, turn } = setup();
    expect(await saveTutorExampleToWork(validInput)).toEqual({ ok: true });
    expect(problem.eq.mock.calls).toEqual([["id", problemId], ["assignment_id", assignmentId], ["owner_id", "student-1"]]);
    expect(turn.eq.mock.calls).toEqual([["owner_id", "student-1"], ["assignment_id", assignmentId], ["problem_id", problemId], ["role", "assistant"], ["client_turn_id", validInput.clientTurnId]]);
    const saved = mocks.saveArtifact.mock.calls[0][0];
    expect(saved).toMatchObject({ assignmentId, artifactType: "problem_set", block: { type: "graph", capability: "graphing", content: { tutorTeachingBlock: block, authoredBy: "Tutoring Academy", studentConfirmed: true, studentAdopted: true, originProblemId: problemId, originTurnId: validInput.clientTurnId } } });
    expect(saved.block.label).toBe("Tutor example: Two functions");
    expect(saved.block.plainText).toContain("selected by the student");
    await saveTutorExampleToWork(validInput);
    expect(mocks.saveArtifact.mock.calls[1][0].block.key).toBe(saved.block.key);
  });

  it.each([null, { completion_state: "streaming", visual_aid: serializeTutorTurnDetails({ teachingBlocks: [block] }) }, { completion_state: "interrupted", visual_aid: serializeTutorTurnDetails({ teachingBlocks: [block] }) }])("does not adopt an absent or unfinished assistant turn", async (turn) => {
    setup({ turn });
    expect((await saveTutorExampleToWork(validInput)).ok).toBe(false);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
    expect(mocks.loadKernel).not.toHaveBeenCalled();
  });

  it("does not accept a caller-supplied replacement for the saved block identity", async () => {
    setup();
    const result = await saveTutorExampleToWork({ ...validInput, blockId: "forged-block", block: { ...block, id: "forged-block" } } as never);
    expect(result.ok).toBe(false);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
  });

  it("blocks another account's problem before reading any assistant material", async () => {
    const { supabase } = setup({ ownsProblem: false });
    expect((await saveTutorExampleToWork(validInput)).ok).toBe(false);
    expect(supabase.from).toHaveBeenCalledTimes(1);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
  });

  it("requires authentication and a currently available assignment", async () => {
    setup({ signedIn: false });
    expect((await saveTutorExampleToWork(validInput)).ok).toBe(false);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
    setup(); mocks.loadKernel.mockResolvedValue(null);
    expect((await saveTutorExampleToWork(validInput)).ok).toBe(false);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
  });

  it("does not treat a storage error as an adoptable conversation turn", async () => {
    setup({ turnError: { code: "temporarily_unavailable" } });
    expect((await saveTutorExampleToWork(validInput)).ok).toBe(false);
    expect(mocks.saveArtifact).not.toHaveBeenCalled();
  });
});
