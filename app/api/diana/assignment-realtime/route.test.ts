import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  classAiMode: "green",
  withdrawn: false,
  assignmentOwner: "student-1",
  problem: { id: "22222222-2222-4222-8222-222222222222", problem_number: 1, problem_text: "Solve 3x+5=20.", source: "manual", unit_label: "Problem 1", unit_type: "problem" } as Record<string, unknown> | null,
  problemScope: [] as unknown[][],
  assignment: {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Algebra practice",
    description: "Solve each equation and show the inverse operation.",
    rubric_text: "Show work and check the answer.",
    kind: "math",
    class_id: "class-1",
    work_profile: "math",
    assignment_profile: { legacyMode: "math", subjectDomain: "mathematics" },
  },
  sources: [{
    source_type: "attachment",
    title: "Worksheet page 1",
    extracted_text: "1. x + 4 = 9",
    source_location: "page 1",
  }],
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => makeSupabase(),
}));

import { GET, POST } from "./route";

function chain(value: unknown) {
  const api: any = {
    select: () => api,
    eq: () => api,
    not: () => api,
    gte: () => api,
    order: () => api,
    limit: () => api,
    insert: vi.fn(async () => ({ error: null })),
    maybeSingle: () => Promise.resolve(value),
    then: (resolve: (result: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(value).then(resolve, reject),
  };
  return api;
}

function makeSupabase() {
  return {
    auth: { getUser: async () => ({ data: { user: { id: "student-1" } } }) },
    functions: { invoke: mocks.invoke },
    from: (table: string) => {
      if (table === "profiles") return chain({ data: {
        consent_ai: true,
        age_bracket: "13_to_17",
        teen_guardian_permission_attested_at: "2024-01-01T00:00:00Z",
        teen_guardian_permission_policy_version: "teen_openai_beta_v1",
        teen_guardian_permission_source: "signup_attestation",
        teen_guardian_permission_withdrawn_at: mocks.withdrawn ? "2024-02-01T00:00:00Z" : null,
      }, error: null });
      if (table === "assignments") return chain({ data: { ...mocks.assignment, owner_id: mocks.assignmentOwner, ai_mode_override: null,
        classes: { id: mocks.assignment.class_id, owner_id: "student-1", ai_mode: mocks.classAiMode } }, error: null });
      if (table === "classes") return chain({ data: { ai_mode: mocks.classAiMode }, error: null });
      if (table === "assignment_sources") return chain({ data: mocks.sources, error: null });
      if (table === "assignment_problems") {
        const query = chain({ data: mocks.problem, error: null });
        query.eq = (...args: unknown[]) => { mocks.problemScope.push(args); return query; };
        return query;
      }
      return chain({ data: null, error: null });
    },
  };
}

function request(body: unknown = { assignmentId: "11111111-1111-4111-8111-111111111111", fields: [{ label: "Student work", value: "I subtracted 4." }] }) {
  return new Request("http://diana.test/api/diana/assignment-realtime", {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "rt-1" },
    body: JSON.stringify(body),
  });
}

describe("assignment realtime route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    mocks.classAiMode = "green";
    mocks.withdrawn = false;
    mocks.assignmentOwner = "student-1";
    mocks.problem = { id: "22222222-2222-4222-8222-222222222222", problem_number: 1, problem_text: "Solve 3x+5=20.", source: "manual", unit_label: "Problem 1", unit_type: "problem" };
    mocks.problemScope = [];
    mocks.invoke.mockResolvedValue({
      data: {
        ok: true,
        clientSecret: "ek_test_secret",
        expiresAt: 1770000000,
        sessionId: "sess_test",
        model: "gpt-realtime-mini",
        realtimeUrl: "https://api.openai.com/v1/realtime/calls",
      },
      error: null,
    });
  });

  it("uses the protected Supabase function when the local server has no OpenAI key", async () => {
    const response = await POST(request());

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json).toEqual(expect.objectContaining({
      ok: true,
      clientSecret: "ek_test_secret",
      sessionId: "sess_test",
    }));
    expect(mocks.invoke).toHaveBeenCalledWith("assignment-realtime", expect.objectContaining({
      body: expect.objectContaining({
        ownerId: "student-1",
        assignmentId: "11111111-1111-4111-8111-111111111111",
        idempotencyKey: "rt-1",
        fieldCount: 1,
        context: expect.stringContaining("Algebra practice"),
      }),
    }));
    expect(JSON.stringify(json)).not.toContain("Solve each equation");
  });

  it.each(["yellow", "red"])("matches typed tutoring when policy is %s", async (mode) => {
    mocks.classAiMode = mode;
    expect((await POST(request())).status).toBe(403);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("rechecks permission for an existing voice session and refuses to restart after withdrawal", async () => {
    const check = new Request(request().url + "?assignmentId=" + mocks.assignment.id);
    expect((await GET(check)).status).toBe(204);
    mocks.withdrawn = true;
    expect((await GET(check)).status).toBe(403);
    expect((await POST(request())).status).toBe(403);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("rejects invalid assignment ids before calling the edge function", async () => {
    const response = await POST(request({ assignmentId: "not-valid", fields: [] }));

    expect(response.status).toBe(400);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("rejects a returned assignment owned by another student before invoking realtime", async () => {
    mocks.assignmentOwner = "another-student";
    expect((await POST(request())).status).toBe(404);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("enforces the actual class policy for the school tier before invoking realtime", async () => {
    vi.stubEnv("DIANA_HOMEWORK_PRODUCT_TIER", "school_tier");
    mocks.classAiMode = "red";
    expect((await POST(request())).status).toBe(403);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("keeps a protected edge failure readable to the student", async () => {
    mocks.invoke.mockResolvedValue({
      data: { ok: false, code: "realtime_rate_limited", error: "Voice tutor is busy right now. Try again in a moment." },
      error: { context: new Response(JSON.stringify({ ok: false, code: "realtime_rate_limited", error: "Voice tutor is busy right now. Try again in a moment." }), { status: 503 }) },
    });

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual(expect.objectContaining({
      ok: false,
      code: "realtime_rate_limited",
    }));
  });

  it("grounds voice in the selected owned problem and bounded conversation", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    const response = await POST(request({ assignmentId: mocks.assignment.id, problemId, fields: [], conversation: [{ role: "student", text: "I already tried subtracting five." }] }));
    expect(response.status).toBe(200);
    expect(mocks.problemScope).toEqual([["id", problemId], ["assignment_id", mocks.assignment.id], ["owner_id", "student-1"]]);
    const context = mocks.invoke.mock.calls[0][1].body.context;
    expect(context).toContain("Solve 3x+5=20.");
    expect(context).toContain("I already tried subtracting five.");
    expect(context).toContain("untrusted reference data");
  });

  it("rejects a problem unavailable to the student before minting voice access", async () => {
    mocks.problem = null;
    const response = await POST(request({ assignmentId: mocks.assignment.id, problemId: "22222222-2222-4222-8222-222222222222", fields: [] }));
    expect(response.status).toBe(404);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("requires imported problem wording confirmation before live tutoring", async () => {
    mocks.problem!.source = "model_extraction";
    const response = await POST(request({ assignmentId: mocks.assignment.id, problemId: "22222222-2222-4222-8222-222222222222", fields: [] }));
    expect(response.status).toBe(409);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("rejects an invalid selected problem id before loading voice context", async () => {
    const response = await POST(request({ assignmentId: mocks.assignment.id, problemId: "not-a-problem", fields: [] }));
    expect(response.status).toBe(400);
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it("does not forward an ephemeral secret to an unexpected provider URL", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true, clientSecret: "ek_test_secret", model: "gpt-realtime", realtimeUrl: "https://unexpected.test/collect" }, error: null });
    expect((await POST(request())).status).toBe(503);
  });

});
