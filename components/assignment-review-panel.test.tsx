// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestAssignmentReview: vi.fn(),
  addAssignmentSourceFile: vi.fn(),
  removeAssignmentSourceFile: vi.fn(),
  retryAssignmentSourceExtraction: vi.fn(),
  upsertAssignmentProblemMessage: vi.fn(),
  loadAssignmentProblemMessages: vi.fn(),
  saveTutorExampleToWork: vi.fn(),
  voiceProps: vi.fn(),
}));

vi.mock("@/app/(app)/assignments/[id]/ai-tools-actions", () => ({
  requestAssignmentReview: mocks.requestAssignmentReview,
}));
vi.mock("@/app/(app)/assignments/[id]/workspace/source-actions", () => ({
  addAssignmentSourceFile: mocks.addAssignmentSourceFile,
  removeAssignmentSourceFile: mocks.removeAssignmentSourceFile,
  retryAssignmentSourceExtraction: mocks.retryAssignmentSourceExtraction,
}));
vi.mock("@/app/(app)/assignments/[id]/workspace-state-actions", () => ({
  upsertAssignmentProblemMessage: mocks.upsertAssignmentProblemMessage,
  loadAssignmentProblemMessages: mocks.loadAssignmentProblemMessages,
}));
vi.mock("@/app/(app)/assignments/[id]/workspace-teaching-actions", () => ({ saveTutorExampleToWork: mocks.saveTutorExampleToWork }));
vi.mock("@/components/assignment-realtime-tutor", () => ({
  AssignmentRealtimeTutor: (props:unknown) => { mocks.voiceProps(props); return <button type="button" aria-label="Live voice">Live voice</button>; },
}));

import { AssignmentReviewPanel } from "./assignment-review-panel";

const fields = [
  { label: "Problem", value: "Solve x + 4 = 9" },
  { label: "Student answer", value: "" },
  { label: "Student work", value: "I think I subtract 4." },
];

const tutorEvidence = {
  verificationLevel: "source_checked",
  confidence: 0.9,
  validatedAnchors: [{
    sourceId: "assignment-directions",
    pageLabel: "Assignment directions",
    startOffset: 0,
    endOffset: "Solve x + 4 = 9.".length,
    exactText: "Solve x + 4 = 9.",
  }],
  verifierResult: null,
  limitations: [],
  escalationReason: null,
};

const availableProviderState = {
  availability: "available",
  visible: false,
  title: null,
  message: null,
  reasonCode: null,
  retryable: false,
  retryAfterSeconds: null,
  verificationLevelCap: "tool_checked",
  confidenceCap: 1,
  escalationReason: null,
};

function sseResponse(events: unknown[]) {
  return new Response(events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(""), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AssignmentReviewPanel math chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    mocks.addAssignmentSourceFile.mockResolvedValue({ ok: true, source: { id: "source-1", title: "work.png", mimeType: "image/png" } });
    mocks.removeAssignmentSourceFile.mockResolvedValue({ ok: true });
    mocks.retryAssignmentSourceExtraction.mockResolvedValue({ ok: true, source: { id: "source-1", title: "work.png", mimeType: "image/png" }, extractionStatus: "imported" });
    mocks.upsertAssignmentProblemMessage.mockResolvedValue({ ok: true, value: {} });
    mocks.loadAssignmentProblemMessages.mockResolvedValue({ok:true,value:{messages:[],hasMore:false}});
    mocks.saveTutorExampleToWork.mockResolvedValue({ok:true});
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/diana/openai-status") {
        return new Response(JSON.stringify({
          ok: true,
          visible: true,
          connected: true,
          homeworkModel: "gpt-5-mini",
          fallback: "off",
          budgetGuard: "local daily limits active",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return sseResponse([
        { type: "thinking" },
        { type: "streaming", delta: "What should happen to the +4 " },
        { type: "streaming", delta: "before x can be alone?" },
        { type: "complete", response: {
          title: "Guided step",
          main: "What should happen to the +4 before x can be alone?",
          reason: "Looking at the operation keeps the work in your hands.",
          steps: ["Write the inverse operation under both sides."],
          anchor: "Student work",
          visualAid: {
            kind: "equation_steps",
            title: "Line up both sides",
            description: "Put the same operation under each side.",
            steps: ["3x + 5 = 20", "-5      -5", "3x = 15", "Your turn: divide both sides by 3"],
            equationRows: [
              { kind: "equation", cells: [{ column: "left_term", value: "3x" }, { column: "left_constant", value: "+ 5" }, { column: "relation", value: "=" }, { column: "right_term", value: "20" }] },
              { kind: "operation", cells: [{ column: "left_constant", value: "-5" }, { column: "right_term", value: "-5" }] },
              { kind: "equation", cells: [{ column: "left_term", value: "3x" }, { column: "relation", value: "=" }, { column: "right_term", value: "15" }] },
            ],
          },
        }, evidence: tutorEvidence, providerState: availableProviderState },
      ]);
    }));
    mocks.requestAssignmentReview.mockResolvedValue({
      ok: true,
      sourceAnchors: [],
      result: {
        title: "Tutor review",
        strength: "You identified the equation.",
        improvement: "Choose one operation and show it on both sides.",
        nextMove: "Try subtracting the same value from both sides.",
        question: "What operation keeps the equation balanced?",
        evidenceAnchor: "Student work",
        visualAid: {
          kind: "balance",
          title: "Equation balance",
          description: "Both sides must stay equal when you choose the next operation.",
          steps: ["Identify the operation attached to x.", "Use the inverse operation on both sides."],
        },
      },
    });
  });

  it("uses the same persistent chat composer for a non-math work unit", () => {
    render(
      <AssignmentReviewPanel
        assignmentId="11111111-1111-4111-8111-111111111111"
        problemId="22222222-2222-4222-8222-222222222222"
        template="writing"
        aiMode="green"
        fields={[{ label: "Work unit", value: "State a claim." }, { label: "Student work", value: "My claim is clear." }]}
      />,
    );

    expect(screen.getByLabelText("Message your tutor")).toBeTruthy();
    expect(screen.getByLabelText("Upload images or PDFs")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Live voice" })).toBeTruthy();
  });

  it("sends math questions through the assignment-aware study buddy", async () => {
    render(
      <AssignmentReviewPanel
        assignmentId="11111111-1111-4111-8111-111111111111"
        template="math"
        aiMode="green"
        fields={fields}
      />,
    );

    expect(screen.getByLabelText("Ask your tutor")).toBeTruthy();
    expect(screen.queryByText("I can work this with you. Try a step in the work box, then ask me to check it or tell me where you are stuck.")).toBeNull();
    expect(screen.getByLabelText("Upload images or PDFs")).toBeTruthy();
    expect(screen.getByLabelText("Live voice")).toBeTruthy();

    const composer = screen.getByRole("textbox", { name: "Message your tutor" });
    fireEvent.change(composer, { target: { value: "Am I doing this right?" } });
    fireEvent.keyDown(composer, { key: "Enter" });

    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/diana/study-buddy/stream", expect.objectContaining({ method: "POST" })));
    expect(screen.queryByText("OpenAI connected")).toBeNull();
    const studyBuddyCall = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find((call) => call[0] === "/api/diana/study-buddy/stream");
    expect(studyBuddyCall).toBeTruthy();
    const body = JSON.parse(studyBuddyCall?.[1].body);
    expect(body).toEqual(expect.objectContaining({
      assignmentId: "11111111-1111-4111-8111-111111111111",
      mode: "guide",
      question: "Am I doing this right?",
    }));
    expect(body.source).toContain("Problem: Solve x + 4 = 9");
    expect(body.conversation).toEqual([
      expect.objectContaining({ role: "student", text: "Am I doing this right?" }),
    ]);
    expect(await screen.findByText(/What should happen to the \+4/)).toBeTruthy();
    expect(screen.getByLabelText("Tutor math steps")).toBeTruthy();
    expect(screen.getAllByText("3x").length).toBeGreaterThan(0);
    expect(screen.getByText("+ 5")).toBeTruthy();
    expect(screen.getAllByText("-5")).toHaveLength(2);
    expect(screen.getByText("Source checked: Assignment directions")).toBeTruthy();
    expect(screen.queryByText(/Why this helps/)).toBeNull();
  });

  it("sends the selected problem to Ask your tutor", async () => {
    render(<AssignmentReviewPanel
      assignmentId="11111111-1111-4111-8111-111111111111"
      problemId="22222222-2222-4222-8222-222222222222"
      template="math"
      aiMode="green"
      fields={fields}
    />);
    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Check this step" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/diana/study-buddy/stream", expect.objectContaining({ method: "POST" })));
    const call = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls.find((entry) => entry[0] === "/api/diana/study-buddy/stream");
    expect(JSON.parse(call?.[1].body)).toEqual(expect.objectContaining({
      assignmentId: "11111111-1111-4111-8111-111111111111",
      problemId: "22222222-2222-4222-8222-222222222222",
      question: "Check this step",
    }));
  });

  it("visibly labels a successful response when the provider is degraded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => sseResponse([
      { type: "thinking" },
      {
        type: "complete",
        response: {
          title: "Source-grounded step",
          main: "Use the assignment sentence before choosing the next operation.",
          reason: "",
          steps: [],
          anchor: "Assignment directions",
          visualAid: { kind: "none", title: "", description: "", steps: [] },
        },
        evidence: tutorEvidence,
        providerState: {
          ...availableProviderState,
          availability: "degraded",
          visible: true,
          title: "Verification is limited right now",
          message: "Tutoring Academy can still use exact source passages or offer clearly labeled guidance, but tool checking is temporarily unavailable.",
          reasonCode: "timeout",
          retryable: true,
          verificationLevelCap: "source_checked",
          confidenceCap: 0.7,
          escalationReason: "The verification provider is degraded, so this response cannot rely on a new tool-checked result.",
        },
      },
    ])));
    render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Can you check this?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Use the assignment sentence before choosing the next operation.")).toBeTruthy();
    expect(screen.getByText("Verification is limited right now")).toBeTruthy();
    expect(screen.getByText(/tool checking is temporarily unavailable/u)).toBeTruthy();
    expect(screen.getByText("Source checked: Assignment directions")).toBeTruthy();
  });

  it("adds work-section review feedback to the chat transcript", async () => {
    const { rerender } = render(
      <AssignmentReviewPanel
        assignmentId="11111111-1111-4111-8111-111111111111"
        template="math"
        aiMode="green"
        fields={fields}
        mathReviewSignal={0}
      />,
    );

    expect(screen.queryByText("Review")).toBeNull();
    rerender(
      <AssignmentReviewPanel
        assignmentId="11111111-1111-4111-8111-111111111111"
        template="math"
        aiMode="green"
        fields={fields}
        mathReviewSignal={1}
      />,
    );

    await waitFor(() => expect(mocks.requestAssignmentReview).toHaveBeenCalledWith(expect.objectContaining({
      template: "math",
      question: "",
    })));
    expect(await screen.findByText(/Try subtracting the same value/)).toBeTruthy();
    expect(screen.getByRole("img", { name: "Equation balance" })).toHaveAttribute("fill", "none");
  });

  it("shows the actual chemistry review steps in reading order without empty diagram boxes", async () => {
    const steps = ["Convert the solution volume to liters.", "Divide the moles of solute by the volume in liters.", "Check the concentration unit and significant figures."];
    mocks.requestAssignmentReview.mockResolvedValueOnce({
      ok: true,
      sourceAnchors: [],
      result: {
        title: "Chemistry review",
        strength: "The conversion is present.",
        improvement: "Show the units in each line.",
        nextMove: "Check that the units cancel correctly.",
        question: "What unit should remain?",
        evidenceAnchor: "Student work",
        visualAid: { kind: "process", title: "Molarity setup", description: "Keep the units visible.", steps },
      },
    });
    const props = {
      assignmentId: "11111111-1111-4111-8111-111111111111", problemId: "22222222-2222-4222-8222-222222222222",
      template: "lab", aiMode: "green",
      fields: [{ label: "Student work", value: "I used 0.250 mol and converted the volume to liters." }],
    } as const;
    const fields = [...props.fields];
    const { rerender } = render(<AssignmentReviewPanel {...props} fields={fields} />);
    rerender(<AssignmentReviewPanel {...props} fields={fields} mathReviewSignal={1} />);

    const sequence = await screen.findByRole("list", { name: "Process steps" });
    expect(within(sequence).getAllByRole("listitem").map((step) => step.textContent)).toEqual(steps);
    expect(sequence.closest("figure")).toHaveTextContent("Molarity setup");
    expect(screen.queryByRole("img", { name: "Molarity setup" })).not.toBeInTheDocument();
  });

  it("keeps each problem conversation separate", async () => {
    const { rerender } = render(
      <AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />,
    );
    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Help with problem one" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Help with problem one")).toBeTruthy();

    rerender(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-2" template="math" aiMode="green" fields={[{ label: "Problem", value: "Solve 2x = 12" }, { label: "Student work", value: "" }]} />);
    expect(screen.queryByText("Help with problem one")).toBeNull();
    expect(screen.queryByText(/I can work this with you/)).toBeNull();

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Help with problem two" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Help with problem two")).toBeTruthy();

    rerender(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);
    expect(screen.getByText("Help with problem one")).toBeTruthy();
    expect(screen.queryByText("Help with problem two")).toBeNull();
  });

  it("retries an interrupted assistant turn without duplicating the student message", async () => {
    let attempt = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      attempt += 1;
      return attempt === 1
        ? sseResponse([{ type: "thinking" }, { type: "interrupted", error: "The reply paused. Your message is still here." }])
        : sseResponse([{ type: "thinking" }, { type: "complete", response: { title: "Guided step", main: "Try subtracting 4 from both sides.", reason: "", steps: [], anchor: "Student work", visualAid: { kind: "none", title: "", description: "", steps: [] } }, evidence: tutorEvidence, providerState: availableProviderState }]);
    }));
    render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "I am confused" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry reply" }));

    expect(await screen.findByText("Try subtracting 4 from both sides.")).toBeTruthy();
    expect(screen.getAllByText("I am confused")).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("shows an attachment immediately and keeps it with the sent message", async () => {
    const { container } = render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);
    const createObjectUrl = vi.fn(() => "blob:work-photo");
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectUrl });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["image"], "work.png", { type: "image/png" });

    fireEvent.change(input, { target: { files: [file] } });
    expect(screen.getByText("Uploading")).toBeTruthy();
    expect(await screen.findByText("Ready")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Can you check this photo?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Can you check this photo?")).toBeTruthy();
    expect(screen.getByText("work.png")).toBeTruthy();
    expect(mocks.addAssignmentSourceFile).toHaveBeenCalled();
  });

  it("keeps a selected attachment visible when upload pauses and retries it", async () => {
    mocks.addAssignmentSourceFile.mockResolvedValueOnce({
      ok: false,
      error: "Upload paused. Try again.",
      source: { id: "source-2", title: "worksheet.pdf", mimeType: "application/pdf" },
      extractionStatus: "failed",
    });
    mocks.retryAssignmentSourceExtraction.mockResolvedValueOnce({
      ok: true,
      source: { id: "source-2", title: "worksheet.pdf", mimeType: "application/pdf" },
      extractionStatus: "imported",
    });
    const { container } = render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:worksheet") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["pdf"], "worksheet.pdf", { type: "application/pdf" })] } });

    expect(await screen.findByText("Upload paused. Try again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry worksheet.pdf" }));
    expect(await screen.findByText("Ready")).toBeTruthy();
    expect(mocks.addAssignmentSourceFile).toHaveBeenCalledTimes(1);
    expect(mocks.retryAssignmentSourceExtraction).toHaveBeenCalledWith({
      assignmentId: "11111111-1111-4111-8111-111111111111",
      sourceId: "source-2",
    });
  });

  it("keeps partial extraction in needs-attention until the student confirms it", async () => {
    mocks.addAssignmentSourceFile.mockResolvedValueOnce({
      ok: true,
      source: { id: "source-3", title: "worksheet.pdf", mimeType: "application/pdf" },
      extractionStatus: "partial",
    });
    const { container } = render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="22222222-2222-4222-8222-222222222222" template="math" aiMode="green" fields={fields} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["pdf"], "worksheet.pdf", { type: "application/pdf" })] } });

    expect(await screen.findByText(/found part of this file/i)).toBeTruthy();
    expect(screen.queryByText("Ready")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Confirm worksheet.pdf" }));
    expect(screen.getByText("Ready")).toBeTruthy();
  });

  it("keeps the student turn and offers retry for a malformed stream event", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url === "/api/diana/openai-status") {
        return new Response(JSON.stringify({ ok: true, visible: true, connected: true }), { headers: { "Content-Type": "application/json" } });
      }
      return new Response("data: {unreadable}\n\n", { status: 200, headers: { "Content-Type": "text/event-stream" } });
    }));
    render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="problem-1" template="math" aiMode="green" fields={fields} />);

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Can you check this?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Tutoring Academy received an unreadable reply. Your message is still here.")).toBeTruthy();
    expect(screen.getByText("Can you check this?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry reply" })).toBeTruthy();
  });

  it("processes the trailing SSE buffer and makes EOF without a terminal event retryable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(
      `data: ${JSON.stringify({ type: "thinking" })}\n\ndata: ${JSON.stringify({ type: "streaming", delta: "Try the inverse operation first." })}`,
      { status: 200, headers: { "Content-Type": "text/event-stream" } },
    )));
    render(<AssignmentReviewPanel assignmentId="11111111-1111-4111-8111-111111111111" problemId="22222222-2222-4222-8222-222222222222" template="math" aiMode="green" fields={fields} />);

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "What comes next?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Try the inverse operation first.")).toBeTruthy();
    expect(screen.getByText("Tutoring Academy was interrupted before the reply finished. Your message is still here.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry reply" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Try once more" } });
    expect((screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("restores retry UI for a hydrated interrupted assistant reply", () => {
    render(<AssignmentReviewPanel
      assignmentId="11111111-1111-4111-8111-111111111111"
      problemId="22222222-2222-4222-8222-222222222222"
      template="math"
      aiMode="green"
      fields={fields}
      initialMessages={[
        {
          id: "student-message",
          problemId: "22222222-2222-4222-8222-222222222222",
          role: "student",
          content: "Can you check this?",
          attachments: [],
          visualAid: null,
          completionState: "complete",
          clientTurnId: "turn-1",
          createdAt: "2026-08-12T10:00:00.000Z",
        },
        {
          id: "assistant-message",
          problemId: "22222222-2222-4222-8222-222222222222",
          role: "assistant",
          content: "Start by isolating the x term.",
          attachments: [],
          visualAid: null,
          completionState: "interrupted",
          clientTurnId: "turn-1",
          createdAt: "2026-08-12T10:00:01.000Z",
        },
      ]}
    />);

    expect(screen.getByText("Start by isolating the x term.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry reply" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Continue" } });
    expect((screen.getByRole("button", { name: "Send message" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("recovers queued chat writes after reload and flushes them when the browser comes online", async () => {
    const assignmentId = "11111111-1111-4111-8111-111111111111";
    const problemId = "22222222-2222-4222-8222-222222222222";
    const queueKey = `diana:assignment:${assignmentId}:problem-chat-queue:v1`;
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
    render(<AssignmentReviewPanel assignmentId={assignmentId} problemId={problemId} template="math" aiMode="green" fields={fields} />);

    fireEvent.change(screen.getByLabelText("Message your tutor"), { target: { value: "Keep this message" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await screen.findByText(/What should happen to the \+4/);

    const queued = JSON.parse(window.localStorage.getItem(queueKey) ?? "[]") as Array<{ queueId: string }>;
    expect(queued).toHaveLength(2);
    expect(new Set(queued.map((item) => item.queueId)).size).toBe(2);
    expect(mocks.upsertAssignmentProblemMessage).not.toHaveBeenCalled();

    cleanup();
    render(<AssignmentReviewPanel assignmentId={assignmentId} problemId={problemId} template="math" aiMode="green" fields={fields} />);
    expect(await screen.findByText("Keep this message")).toBeTruthy();

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    window.dispatchEvent(new Event("online"));

    await waitFor(() => expect(mocks.upsertAssignmentProblemMessage).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(window.localStorage.getItem(queueKey)).toBeNull());
  });

  it("moves from reviewed work to student completion and the next clear action", () => {
    const onMarkDone = vi.fn();
    const onNextProblem = vi.fn();
    const onReviewSubmission = vi.fn();
    const common = {
      assignmentId: "11111111-1111-4111-8111-111111111111",
      problemId: "problem-1",
      template: "math" as const,
      aiMode: "green" as const,
      fields,
      onMarkDone,
      onNextProblem,
      onReviewSubmission,
    };
    const { rerender } = render(<AssignmentReviewPanel {...common} reviewed />);

    fireEvent.click(screen.getByRole("button", { name: "Mark problem done" }));
    expect(onMarkDone).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Keep working" })).toBeTruthy();

    rerender(<AssignmentReviewPanel {...common} reviewed done hasNextProblem />);
    expect(screen.queryByRole("button", { name: "Mark problem done" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Next problem" }));
    expect(onNextProblem).toHaveBeenCalledOnce();

    rerender(<AssignmentReviewPanel {...common} reviewed done hasNextProblem={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Review submission" }));
    expect(onReviewSubmission).toHaveBeenCalledOnce();
  });
});

describe("unified tutoring conversation behavior",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();window.localStorage.clear();
    mocks.upsertAssignmentProblemMessage.mockResolvedValue({ok:true,value:{}});
    mocks.loadAssignmentProblemMessages.mockResolvedValue({ok:true,value:{messages:[],hasMore:false}});
    mocks.saveTutorExampleToWork.mockResolvedValue({ok:true});
  });
  const props={assignmentId:"11111111-1111-4111-8111-111111111111",problemId:"22222222-2222-4222-8222-222222222222",template:"math" as const,fields};
  it("blocks repeated Enter while a response is in flight and exposes Stop",async()=>{
    vi.stubGlobal("fetch",vi.fn(()=>new Promise(()=>{})));
    render(<AssignmentReviewPanel {...props}/>);
    const composer=screen.getByLabelText("Message your tutor");
    fireEvent.change(composer,{target:{value:"Please explain"}});fireEvent.keyDown(composer,{key:"Enter"});
    await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));
    fireEvent.change(composer,{target:{value:"Another question"}});fireEvent.keyDown(composer,{key:"Enter"});
    expect(fetch).toHaveBeenCalledTimes(1);expect(screen.getByRole("button",{name:"Stop response"})).toBeTruthy();
  });
  it("restores saved teaching blocks and verification after reload",()=>{
    render(<AssignmentReviewPanel {...props} initialMessages={[{id:"33333333-3333-4333-8333-333333333333",problemId:props.problemId,role:"assistant",content:"Here are the supplied values.",attachments:[],visualAid:{schemaVersion:1,kind:"tutor_turn",inputMode:"voice",evidence:tutorEvidence,providerState:availableProviderState,teachingBlocks:[{schemaVersion:1,id:"values",kind:"table",title:"Measured values",description:"Supplied data",columns:["Time","Distance"],rows:[["1","2"]]}]},completionState:"complete",clientTurnId:"saved-teaching",createdAt:"2026-11-19T12:00:00.000Z"}]}/>);
    expect(screen.getByRole("table",{name:"Measured values"})).toBeTruthy();
    expect(screen.getByText("Source checked: Assignment directions")).toBeTruthy();
    expect(screen.getByText("Voice conversation")).toBeTruthy();
  });
  it("persists voice turns in the same conversation and respects voice activity",async()=>{
    render(<AssignmentReviewPanel {...props}/>);
    const voice=mocks.voiceProps.mock.calls.at(-1)?.[0];
    act(()=>voice.onActiveChange(true));
    fireEvent.change(screen.getByLabelText("Message your tutor"),{target:{value:"Typed while speaking"}});
    expect((screen.getByRole("button",{name:"Send message"}) as HTMLButtonElement).disabled).toBe(true);
    act(()=>voice.onTranscript({id:"voice-item-1",role:"student",text:"Can you show me the graph?",completionState:"complete",inputMode:"voice",sequence:0,sessionId:"session-1",sessionStartedAt:1000}));
    expect(screen.getByText("Can you show me the graph?")).toBeTruthy();
    await waitFor(()=>expect(mocks.upsertAssignmentProblemMessage).toHaveBeenCalledWith(expect.objectContaining({content:"Can you show me the graph?",visualAid:expect.objectContaining({schemaVersion:1,inputMode:"voice",sentAt:1000})})));
  });
  it("does not pull a reader away from earlier messages",()=>{
    render(<AssignmentReviewPanel {...props}/>);
    const feed=screen.getByRole("log",{name:"Tutor conversation"});
    Object.defineProperties(feed,{scrollHeight:{configurable:true,value:1000},clientHeight:{configurable:true,value:200},scrollTop:{configurable:true,writable:true,value:100}});
    fireEvent.scroll(feed);
    const voice=mocks.voiceProps.mock.calls.at(-1)?.[0];
    act(()=>voice.onTranscript({id:"voice-reply",role:"assistant",text:"The axes describe the measured quantities.",completionState:"complete",inputMode:"voice",sequence:1,sessionId:"session-1",sessionStartedAt:1000}));
    expect(feed.scrollTop).toBe(100);
    fireEvent.click(screen.getByRole("button",{name:"New reply ↓"}));expect(feed.scrollTop).toBe(1000);
  });
  it("recovers the history control after a network rejection",async()=>{
    mocks.loadAssignmentProblemMessages.mockRejectedValueOnce(new Error("network"));
    render(<AssignmentReviewPanel {...props}/>);
    fireEvent.click(screen.getByRole("button",{name:"Earlier messages"}));
    expect(await screen.findByText("Earlier messages could not be loaded. Your current conversation is still here.")).toBeTruthy();
    expect((screen.getByRole("button",{name:"Earlier messages"}) as HTMLButtonElement).disabled).toBe(false);
  });
  it("keeps canonical pagination ids when a saved row matches a local voice turn",async()=>{
    const canonical={id:"44444444-4444-4444-8444-444444444444",problemId:props.problemId,role:"student" as const,content:"Show me the relationship.",attachments:[],visualAid:null,completionState:"complete" as const,clientTurnId:"voice-local",createdAt:"2026-11-19T12:00:00.000Z"};
    mocks.loadAssignmentProblemMessages.mockResolvedValue({ok:true,value:{messages:[canonical],hasMore:true}});
    render(<AssignmentReviewPanel {...props}/>);
    const voice=mocks.voiceProps.mock.calls.at(-1)?.[0];
    act(()=>voice.onTranscript({id:"voice-local",role:"student",text:canonical.content,completionState:"complete",inputMode:"voice",sequence:0,sessionId:"session-1",sessionStartedAt:1000}));
    fireEvent.click(screen.getByRole("button",{name:"Earlier messages"}));
    await waitFor(()=>expect(mocks.loadAssignmentProblemMessages).toHaveBeenCalledTimes(1));
    await waitFor(()=>expect((screen.getByRole("button",{name:"Earlier messages"}) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button",{name:"Earlier messages"}));
    await waitFor(()=>expect(mocks.loadAssignmentProblemMessages).toHaveBeenLastCalledWith(expect.objectContaining({before:{createdAt:canonical.createdAt,id:canonical.id}})));
  });
  it("adopts only an intentionally selected saved tutor example",async()=>{
    const initial={id:"33333333-3333-4333-8333-333333333333",problemId:props.problemId,role:"assistant" as const,content:"Look at these values.",attachments:[],visualAid:{schemaVersion:1,kind:"tutor_turn",teachingBlocks:[{schemaVersion:1,id:"table-example",kind:"table",title:"Values",description:"The data",columns:["x","y"],rows:[["1","2"]]}]},completionState:"complete" as const,clientTurnId:"example-turn",createdAt:"2026-11-19T12:00:00.000Z"};
    const onExampleSaved=vi.fn();
    render(<AssignmentReviewPanel {...props} initialMessages={[initial]} onExampleSaved={onExampleSaved}/>);
    expect(mocks.saveTutorExampleToWork).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Save example to my work"}));
    await waitFor(()=>expect(mocks.saveTutorExampleToWork).toHaveBeenCalledWith({assignmentId:props.assignmentId,problemId:props.problemId,clientTurnId:"example-turn",blockId:"table-example",studentConfirmed:true}));
    await waitFor(()=>expect(onExampleSaved).toHaveBeenCalledTimes(1));
  });
  it("separates the current explanation, demonstration and explicit student question after reload",()=>{
    const prompt="Which expression is greater at x = 1?";
    const turn={id:"33333333-3333-4333-8333-333333333333",problemId:props.problemId,role:"assistant" as const,content:"The values agree at two.\n\n"+prompt,attachments:[],visualAid:{schemaVersion:1,kind:"tutor_turn",teachingTitle:"Compare the expressions",nextStudentPrompt:prompt,teachingBlocks:[{schemaVersion:1,id:"given-values",kind:"table",title:"Given values",description:"Compare these inputs",columns:["x","y"],rows:[["1","3"]]}]},completionState:"complete" as const,clientTurnId:"focus-turn",createdAt:"2026-11-19T12:00:00.000Z"};
    const {rerender}=render(<AssignmentReviewPanel {...props} initialMessages={[turn]}/>);
    const explanation=screen.getByRole("region",{name:"Current teaching step"});
    expect(within(explanation).getByRole("heading",{name:"Compare the expressions"})).toBeTruthy();
    const history=screen.getByRole("log",{name:"Tutor conversation"});
    expect(within(history).getByText("The values agree at two.")).toBeTruthy();
    expect(within(history).queryByText(prompt)).toBeNull();
    expect(within(history).queryByRole("table")).toBeNull();
    expect(within(screen.getByRole("region",{name:"Current demonstration"})).getByRole("table",{name:"Given values"})).toBeTruthy();
    const response=screen.getByRole("form",{name:"Your turn"});
    expect(within(response).getByText(prompt)).toBeTruthy();
    expect(screen.getByRole("textbox",{name:"Message your tutor"}).getAttribute("aria-describedby")).toBe("diana-next-student-prompt");
    rerender(<AssignmentReviewPanel {...props} problemId="55555555-5555-4555-8555-555555555555" initialMessages={[turn]}/>);
    expect(screen.queryByText(prompt)).toBeNull();
    expect(screen.queryByRole("table",{name:"Given values"})).toBeNull();
  });
  it("uses and persists the same focused teaching fields for voice demonstrations",async()=>{
    render(<AssignmentReviewPanel {...props}/>);
    const voice=mocks.voiceProps.mock.calls.at(-1)?.[0];
    const question="What changes when the input doubles?";
    act(()=>voice.onTeachingResponse({ok:true,turnId:"voice-focus",sessionId:"session-1",sessionStartedAt:1000,sequence:2,response:{title:"Compare the inputs",main:"Look at the paired values.",reason:"Compare the changes.",steps:[],anchor:"Given data",nextStudentPrompt:question,teachingBlocks:[]},evidence:tutorEvidence,providerState:availableProviderState}));
    expect(within(screen.getByRole("region",{name:"Current teaching step"})).getByRole("heading",{name:"Compare the inputs"})).toBeTruthy();
    expect(within(screen.getByRole("form",{name:"Your turn"})).getByText(question)).toBeTruthy();
    await waitFor(()=>expect(mocks.upsertAssignmentProblemMessage).toHaveBeenCalledWith(expect.objectContaining({clientTurnId:"voice-focus",visualAid:expect.objectContaining({teachingTitle:"Compare the inputs",nextStudentPrompt:question})})));
  });

});
