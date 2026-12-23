import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  eligibility: vi.fn(),
  loadKernel: vi.fn(),
  formatKernel: vi.fn(),
  modelRouting: vi.fn(),
  authorshipMetadata: vi.fn(),
  assertAllowed: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/assignment-help/study-buddy-eligibility", () => ({ studyBuddyEligibility: mocks.eligibility }));
vi.mock("@/lib/assignment-help/server-understanding", () => ({
  loadAssignmentHomeworkKernel: mocks.loadKernel,
  formatHomeworkKernelForTutor: mocks.formatKernel,
  homeworkModelRouting: mocks.modelRouting,
  homeworkAuthorshipMetadata: mocks.authorshipMetadata,
}));
vi.mock("@/lib/ai/diana-trust-rules", () => ({ assertDianaHomeworkAllowed: mocks.assertAllowed }));

import { POST } from "./route";

const assignmentId = "11111111-1111-4111-8111-111111111111";

function request(body: unknown = {
  assignmentId,
  question: "Why does subtracting five preserve equality?",
  reason: "The student needs a conceptual explanation.",
  fields: [{ label: "Student work", value: "3x + 5 = 20" }],
}) {
  return new Request("http://diana.test/api/diana/assignment-realtime/reason", {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "call-1" },
    body: JSON.stringify(body),
  });
}

describe("assignment realtime reasoning route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eligibility.mockResolvedValue({ ok: true });
    mocks.createClient.mockResolvedValue({
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: "student-1" } } })) },
      functions: { invoke: mocks.invoke },
    });
    mocks.loadKernel.mockResolvedValue({
      assignment: { id: assignmentId },
      trustDecision: { allowed: true },
    });
    mocks.assertAllowed.mockReturnValue({ ok: true });
    mocks.formatKernel.mockReturnValue("Grounded assignment context");
    mocks.modelRouting.mockReturnValue({ subjectDomain: "mathematics", sourceChars: 40 });
    mocks.authorshipMetadata.mockReturnValue({ subjectDomain: "mathematics" });
    mocks.invoke.mockResolvedValue({
      data: {
        ok: true,
        answer: "Subtracting the same amount from both sides keeps the scale balanced.",
        model: "gpt-5.6-sol",
      },
      error: null,
    });
  });

  it("uses the protected edge reasoning path with grounded assignment context", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({
      ok: true,
      model: "gpt-5.6-sol",
    }));
    expect(mocks.loadKernel).toHaveBeenCalledWith(expect.objectContaining({
      ownerId: "student-1",
      assignmentId,
    }));
    expect(mocks.invoke).toHaveBeenCalledWith("assignment-realtime-reason", expect.objectContaining({
      body: expect.objectContaining({
        ownerId: "student-1",
        assignmentId,
        question: "Why does subtracting five preserve equality?",
        context: expect.stringContaining("Grounded assignment context"),
        idempotencyKey: "call-1",
      }),
    }));
  });

  it("stops a stale voice turn before loading student work when permission is withdrawn", async () => {
    mocks.eligibility.mockResolvedValue({ ok: false, status: 403, error: "Permission required" });
    expect((await POST(request())).status).toBe(403);
    expect(mocks.loadKernel).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("rejects an invalid assignment or empty question before edge reasoning", async () => {
    const response = await POST(request({ assignmentId: "not-valid", question: "", fields: [] }));

    expect(response.status).toBe(400);
    expect(mocks.loadKernel).not.toHaveBeenCalled();
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("does not run reasoning when Tutoring Academy trust rules deny the request", async () => {
    mocks.assertAllowed.mockReturnValue({ ok: false, error: "Tutoring Academy cannot help with that request." });

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });
});
