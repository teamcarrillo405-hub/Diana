// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  getSession: vi.fn(),
  saveHandInPatch: vi.fn(),
  saveProblemWorkPatch: vi.fn(),
  saveAssignmentArtifactBlock: vi.fn(),
  prepareAssignmentReview: vi.fn(),
  startAssignmentWorkspace: vi.fn(),
  selectAssignmentWorkspaceMode: vi.fn(),
  startStudentStudy: vi.fn(),
  previewProblemsFromAssignmentSources: vi.fn(),
  confirmProblemQueueFromPreview: vi.fn(),
  confirmAssignmentProblemText: vi.fn(),
  markProblemReviewed: vi.fn(),
  markProblemDone: vi.fn(),
  reviewPanelProps: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={String(href)} {...props}>{children}</a> }));
vi.mock("@/app/(app)/study/actions", () => ({
  startStudentStudy: mocks.startStudentStudy,
}));
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({ auth: { getSession: mocks.getSession } }),
}));
vi.mock("@/app/(app)/assignments/[id]/hm-actions", () => ({
  addProblem: vi.fn(),
  confirmAssignmentProblemText: mocks.confirmAssignmentProblemText,
  confirmProblemQueueFromPreview: mocks.confirmProblemQueueFromPreview,
  previewProblemsFromAssignmentSources: mocks.previewProblemsFromAssignmentSources,
  prepareAssignmentReview: mocks.prepareAssignmentReview,
  saveHandInPatch: mocks.saveHandInPatch,
  saveProblemScaffold: vi.fn(),
  saveAssignmentArtifactBlock: mocks.saveAssignmentArtifactBlock,
  saveProblemWorkPatch: mocks.saveProblemWorkPatch,
  markProblemReviewed: mocks.markProblemReviewed,
  markProblemDone: mocks.markProblemDone,
  selectAssignmentWorkspaceMode: mocks.selectAssignmentWorkspaceMode,
  startAssignmentWorkspace: mocks.startAssignmentWorkspace,
}));
vi.mock("@/app/(app)/assignments/[id]/ai-tools-actions", () => ({ requestMathScaffold: vi.fn(), requestScienceScaffold: vi.fn() }));
vi.mock("@/app/(app)/assignments/[id]/workspace/source-actions", () => ({ addAssignmentSourceFile: vi.fn() }));
vi.mock("@/components/assignment-focus-clock", () => ({ AssignmentFocusClock: () => <section aria-label="Focus clock">Start focus 30-min</section> }));
vi.mock("@/components/assignment-source-importer", () => ({ AssignmentSourceImporter: () => null }));
vi.mock("@/components/assignment-plan-panel", () => ({ AssignmentPlanPanel: () => null }));
vi.mock("@/components/assignment-review-panel", () => ({
  AssignmentReviewPanel: (props: Record<string, unknown>) => {
    mocks.reviewPanelProps(props);
    return <aside aria-label="Ask your tutor" id="ask-diana" tabIndex={-1}><textarea id="assignment-diana-question" aria-label="Message your tutor" /></aside>;
  },
}));
vi.mock("@/components/screen-design/student-bottom-nav", () => ({ StudentBottomNav: () => null }));
vi.mock("@/components/screen-design/student-desktop-nav", () => ({ StudentDesktopNav: () => null }));

import { AssignmentWorkspace } from "./assignment-workspace";
import { resolveAssignmentProfile } from "@/lib/assignment-profile";
import type { AssignmentArtifactBlockInput } from "@/lib/assignment-artifact";
import { buildAssignmentUnderstanding } from "@/lib/assignment-help/methodology";

const assignmentId = "11111111-1111-4111-8111-111111111111";
const baseAssignmentProfile = resolveAssignmentProfile({
  kind: "essay",
  className: "English 9",
  title: "Rhetorical analysis",
});
const baseSourcePacket = { directions: "Write a rhetorical analysis.", rubric: "", materialText: "", citations: [] };
const baseProps = {
  assignmentId,
  title: "Rhetorical analysis",
  courseLabel: "English 9",
  kind: "essay" as const,
  status: "todo" as const,
  description: "Write a rhetorical analysis.",
  sourcePacket: baseSourcePacket,
  assignmentUnderstanding: buildAssignmentUnderstanding({
    profile: baseAssignmentProfile,
    sourcePacket: baseSourcePacket,
    importStatuses: [],
  }),
  sources: [],
  steps: [],
  aiMode: "green" as const,
  initialMode: "writing" as const,
  assignmentProfile: baseAssignmentProfile,
  practicalGate: {
    connected: false,
    acknowledged: false,
    teacherUnlocked: false,
    supervisionActive: false,
    ageEligible: false,
    protocol: null,
  },
  initialSavedWork: {},
  initialProblems: [],
  externalUrl: null,
  externalSource: null,
  estimatedMinutes: 40,
};

describe("AssignmentWorkspace reliability", () => {
  it.each([undefined, "/calendar?day=2026-11-17&view=week&item=assignment-one"])("flushes review work and preserves its return context %s", async calendarReturn => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    const classId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} calendarReturn={calendarReturn} classId={classId} status="checking" initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Draft the central claim.",
      scaffold: { unitLabel: "Claim", unitType: "section" },
      studentWork: { work: "Existing draft" },
      progressStatus: "in_progress",
    }]} />);

    expect(screen.getByText("Review your work")).toBeVisible();
    expect(screen.getByRole("link", { name: calendarReturn ? "Back to Calendar" : "Back to Work" })).toHaveAttribute("href", calendarReturn ?? "/assignments?return=1");
    expect(screen.getByRole("link", { name: "Class materials" })).toHaveAttribute("href", `/classes/${classId}?materials=1&work=${assignmentId}`);
    const paper = screen.getByRole("textbox", { name: "Your draft" });
    expect(paper).toHaveValue("Existing draft");
    const diana = screen.getByRole("complementary", { name: "Ask your tutor" });
    expect(screen.getByRole("region", { name: "Current section" }).compareDocumentPosition(diana) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(diana.compareDocumentPosition(paper) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.change(paper, { target: { value: "Updated draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Review submission" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalled());
    const destination = new URL(mocks.push.mock.calls.at(-1)![0], "https://diana.test");
    expect(destination.pathname).toBe(`/assignments/${assignmentId}/submit`);
    expect(destination.searchParams.get("calendarReturn")).toBe(calendarReturn ?? null);
    expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId, patch: { work: "Updated draft" } });
    expect(mocks.prepareAssignmentReview).toHaveBeenCalledWith({ assignmentId });
    expect(mocks.saveProblemWorkPatch.mock.invocationCallOrder[0]).toBeLessThan(mocks.prepareAssignmentReview.mock.invocationCallOrder[0]);
    expect(mocks.reviewPanelProps.mock.calls.at(-1)?.[0]).toMatchObject({ mathReviewSignal: 0 });
  });

  it("opens the tutor composer before any work is entered and removes the primary equation editor", () => {
    const profile = resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" });
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={profile} initialProblems={[{
      id: "22222222-2222-4222-8222-222222222222", problemNumber: 1, problemText: "Solve 3x + 5 = 20.", studentWork: {},
    }]} />);
    expect(screen.getByLabelText("Show your work")).toHaveValue("");
    expect(screen.queryByRole("region", { name: "Primary problem tool" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Ask your tutor for help" }));
    expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Message your tutor" }));
    expect(mocks.reviewPanelProps.mock.calls.at(-1)?.[0]).toMatchObject({ mathReviewSignal: 0 });
  });

  it("saves the latest graph before submission review even when the autosave timer is still pending", async () => {
    const profile = resolveAssignmentProfile({ kind: "other", className: "Economics", title: "Demand model" });
    let finishFirstSave!: (result: { ok: true }) => void;
    let finishLatestSave!: (result: { ok: true }) => void;
    mocks.saveAssignmentArtifactBlock
      .mockImplementationOnce(() => new Promise((resolve) => { finishFirstSave = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishLatestSave = resolve; }));
    render(<AssignmentWorkspace {...baseProps} status="checking" assignmentProfile={profile} initialMode="research" initialProblems={[{
      id: "22222222-2222-4222-8222-222222222222", problemNumber: 1, problemText: "Explain the graph.", studentWork: { work: "Existing draft" },
    }]} />);
    const curve = await screen.findByRole("textbox", { name: "Curve 1" });
    fireEvent.change(curve, { target: { value: "2x" } });
    expect(mocks.saveAssignmentArtifactBlock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Review submission" }));
    await waitFor(() => expect(mocks.saveAssignmentArtifactBlock).toHaveBeenCalledTimes(1));
    expect(mocks.saveAssignmentArtifactBlock.mock.calls[0][0]).toMatchObject({ block: { key: "graph", content: { expression: "2x" } } });
    expect(mocks.prepareAssignmentReview).not.toHaveBeenCalled();

    fireEvent.change(curve, { target: { value: "3x" } });
    await act(async () => finishFirstSave({ ok: true }));
    expect(mocks.saveAssignmentArtifactBlock).toHaveBeenCalledTimes(2);
    expect(mocks.saveAssignmentArtifactBlock.mock.calls[1][0]).toMatchObject({ block: { key: "graph", content: { expression: "3x" } } });
    expect(mocks.prepareAssignmentReview).not.toHaveBeenCalled();

    await act(async () => finishLatestSave({ ok: true }));
    expect(mocks.push).toHaveBeenCalledWith(`/assignments/${assignmentId}/submit`);
  });

  it("keeps the current graph visible and blocks submission review when its save pauses", async () => {
    const profile = resolveAssignmentProfile({ kind: "other", className: "Economics", title: "Demand model" });
    mocks.saveAssignmentArtifactBlock.mockResolvedValueOnce({ ok: false, error: "Graph save paused." });
    render(<AssignmentWorkspace {...baseProps} status="checking" assignmentProfile={profile} initialMode="research" initialProblems={[{
      id: "22222222-2222-4222-8222-222222222222", problemNumber: 1, problemText: "Explain the graph.", studentWork: { work: "Existing draft" },
    }]} />);
    const curve = await screen.findByRole("textbox", { name: "Curve 1" });
    fireEvent.change(curve, { target: { value: "2x" } });
    fireEvent.click(screen.getByRole("button", { name: "Review submission" }));
    expect(await screen.findByText("A work tool could not save. Your changes are still here. Try again.")).toBeVisible();
    expect(curve).toHaveValue("2x");
    expect(mocks.prepareAssignmentReview).not.toHaveBeenCalled();
  });

  it("uses the Algebra shell and the persistent Tutoring Academy thread for a writing unit", () => {
    render(<AssignmentWorkspace {...baseProps} initialProblems={[{
      id: "99999999-9999-4999-8999-999999999999",
      problemNumber: 1,
      problemText: "State the main idea you will support.",
      scaffold: { unitLabel: "Claim", unitType: "section" },
      studentWork: {},
    }]} />);

    expect(screen.getByText("Claim", { selector: ".sd-assignment-problem-card .sd-assignment-mode-title" })).toHaveTextContent("Claim 1 of 1");
    expect(screen.queryByText("Writing document")).toBeNull();
    expect(mocks.reviewPanelProps).toHaveBeenCalledWith(expect.objectContaining({
      template: "writing",
      problemId: "99999999-9999-4999-8999-999999999999",
    }));
  });

  it("offers the first problem action directly in the empty math workspace", () => {
    const profile = resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" });
    render(<AssignmentWorkspace
      {...baseProps}
      kind="problem_set"
      sourcePacket={{ ...baseSourcePacket, directions: "Solve the equations from the worksheet." }}
      initialMode="math"
      assignmentProfile={profile}
      initialProblems={[]}
    />);

    expect(screen.getByRole("region", { name: "Assignment prompt" })).toHaveTextContent("Solve the equations from the worksheet.");
    expect(screen.getByRole("button", { name: "Add or import problem" })).toBeTruthy();
  });

  it("keeps method, optional plan, and study controls out from below work", () => {
    render(<AssignmentWorkspace {...baseProps} />);

    expect(screen.queryByText("Tutoring Academy picked this format")).toBeNull();
    expect(screen.queryByText("Optional plan")).toBeNull();
    expect(screen.queryByText("Study this assignment")).toBeNull();
    expect(screen.queryByText("Change work format")).toBeNull();
  });

  it("keeps assignment details and tool choices in the shared left workspace panel", () => {
    const profile = resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" });
    const sourcePacket = {
      directions: "Complete problems 1 through 3.",
      rubric: "Show each operation on both sides.",
      materialText: "1. Solve 2x = 10",
      citations: [],
    };

    render(<AssignmentWorkspace
      {...baseProps}
      kind="problem_set"
      initialMode="math"
      assignmentProfile={profile}
      sourcePacket={sourcePacket}
      assignmentUnderstanding={buildAssignmentUnderstanding({
        profile,
        sourcePacket,
        importStatuses: ["imported"],
      })}
      sources={[{
        id: "66666666-6666-4666-8666-666666666666",
        source_type: "upload",
        title: "Algebra worksheet",
        url: null,
        originalHref: `/api/materials/source?assignmentId=${assignmentId}&sourceId=66666666-6666-4666-8666-666666666666`,
        extracted_text: sourcePacket.materialText,
        source_location: "page 1",
        import_status: "imported",
      }]}
      initialProblems={[{
        id: "22222222-2222-4222-8222-222222222222",
        problemNumber: 1,
        problemText: "Solve 2x = 10",
        studentWork: {},
      }, {
        id: "33333333-3333-4333-8333-333333333333",
        problemNumber: 2,
        problemText: "Solve 4x = 16",
        studentWork: {},
      }]}
    />);

    const actions = screen.getByRole("region", { name: "Assignment controls" });
    const problemsPanel = screen.getByRole("complementary", { name: "Workspace menu" });
    expect(screen.getByLabelText("Focus clock")).toBeTruthy();
    expect(actions.textContent).not.toContain("Start focus");
    expect(actions.textContent).toContain("Assignment details");
    expect(problemsPanel).toContainElement(actions);
    expect(actions.textContent).toContain("Tools");
    expect(document.querySelector(".sd-assignment-math-right")).toBeNull();
    expect(actions.textContent).not.toContain("Previous");
    expect(actions.textContent).not.toContain("Next");
    expect(problemsPanel.textContent).toContain("Problem 1");
    expect(problemsPanel.textContent).toContain("Problem 2");
    expect(problemsPanel.textContent).not.toContain("Previous");
    expect(problemsPanel.textContent).not.toContain("Next");
    expect(actions.textContent).toContain("Complete problems 1 through 3.");
    const prompt = screen.getByRole("region", { name: "Current problem" });
    expect(prompt.textContent).toContain("Show each operation on both sides.");
    expect(prompt.textContent).toContain("Algebra worksheet");
    const details = screen.getByText("Sources & rubric").closest("details");
    expect(details).toBeTruthy();
    expect(details?.hasAttribute("open")).toBe(false);
    details?.setAttribute("open", "");
    expect(screen.getByRole("link", { name: "Open source: Algebra worksheet" })).toHaveAttribute("href", `/api/materials/source?assignmentId=${assignmentId}&sourceId=66666666-6666-4666-8666-666666666666`);
    expect(screen.queryByText("Tutoring Academy picked this format")).toBeNull();
    expect(screen.queryByText("Study this assignment")).toBeNull();
  });

  it("keeps the current problem at the start of the main workspace", () => {
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: "22222222-2222-4222-8222-222222222222",
      problemNumber: 1,
      problemText: "Solve 2x = 10",
      studentWork: {},
    }]} />);

    const problem = screen.getByText("Solve 2x = 10", { selector: ".sd-assignment-problem-text" });
    const workspace = screen.getByRole("region", { name: "Homework workspace" });

    expect(workspace.firstElementChild).toContainElement(problem);
    expect(screen.getByRole("complementary", { name: "Workspace menu" })).not.toContainElement(problem);
    expect(screen.getByText("Problem 1", { selector: ".sd-assignment-problem-card .sd-assignment-mode-title" })).toHaveTextContent("Problem 1 1 of 1");
  });
  it("reviews imported math problems before creating the problem queue", async () => {
    render(<AssignmentWorkspace
      {...baseProps}
      kind="problem_set"
      initialMode="math"
      assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })}
      initialProblems={[]}
    />);

    fireEvent.click(screen.getByRole("button", { name: /review source problems/i }));

    await screen.findByText("Confirm problems");
    expect(screen.getByText(/needs check/i)).toBeTruthy();
    const preview = screen.getByDisplayValue("1. Solve 3x + 5 = 20");
    fireEvent.change(preview, { target: { value: "1. Solve 3x + 5 = 20. Find x." } });
    fireEvent.click(screen.getByRole("button", { name: /add confirmed problems/i }));

    await waitFor(() => expect(mocks.confirmProblemQueueFromPreview).toHaveBeenCalledWith({
      assignmentId,
      problems: [{ text: "1. Solve 3x + 5 = 20. Find x." }],
    }));
    expect(await screen.findByText("1. Solve 3x + 5 = 20", { selector: ".sd-assignment-problem-text" })).toBeTruthy();
  });
  it("shows a confirmation cue for partial math source material", () => {
    render(<AssignmentWorkspace
      {...baseProps}
      kind="problem_set"
      initialMode="math"
      assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })}
      sources={[{
        id: "44444444-4444-4444-8444-444444444444",
        source_type: "upload",
        title: "worksheet.pdf",
        url: null,
        extracted_text: "1. Solve 2x = 10",
        source_location: null,
        import_status: "partial",
      }]}
      initialProblems={[]}
    />);

    expect(screen.getByText("Confirm source")).toBeTruthy();
    expect(screen.getByText(/needs a quick check/i)).toBeTruthy();
    expect(screen.getByText("Needs a check")).toBeTruthy();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mocks.getSession.mockResolvedValue({
      data: { session: { expires_at: Math.floor(Date.now() / 1_000) + 3_600 } },
      error: null,
    });
    mocks.saveHandInPatch.mockResolvedValue({ ok: true });
    mocks.saveProblemWorkPatch.mockResolvedValue({ ok: true });
    mocks.saveAssignmentArtifactBlock.mockResolvedValue({ ok: true });
    mocks.markProblemReviewed.mockResolvedValue({
      ok: true,
      progressStatus: "in_progress",
      reviewedAt: "2026-08-11T12:00:00.000Z",
      completedAt: null,
    });
    mocks.markProblemDone.mockResolvedValue({
      ok: true,
      progressStatus: "done",
      reviewedAt: "2026-08-11T12:00:00.000Z",
      completedAt: "2026-08-11T12:05:00.000Z",
    });
    mocks.prepareAssignmentReview.mockResolvedValue({ ok: true });
    mocks.startAssignmentWorkspace.mockResolvedValue({ ok: true });
    mocks.selectAssignmentWorkspaceMode.mockResolvedValue({ ok: true });
    mocks.previewProblemsFromAssignmentSources.mockResolvedValue({
      ok: true,
      requiresConfirmation: true,
      problems: [{ draftId: "problem-1", problemNumber: 1, text: "1. Solve 3x + 5 = 20", sourceStatus: "partial" }],
    });
    mocks.confirmProblemQueueFromPreview.mockResolvedValue({
      ok: true,
      problems: [{ id: "55555555-5555-4555-8555-555555555555", problemNumber: 1, problemText: "1. Solve 3x + 5 = 20" }],
    });
    mocks.confirmAssignmentProblemText.mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("confirms an imported problem and prepares its search index", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
    render(<AssignmentWorkspace {...baseProps} initialProblems={[{
      id: problemId, problemNumber: 1, problemText: "Solve 2x = 10", source: "assignment_source", unitType: "problem", studentWork: {},
    }]} />);
    fireEvent.click(screen.getByRole("button", { name: "I checked the wording" }));
    await waitFor(() => expect(mocks.confirmAssignmentProblemText).toHaveBeenCalledWith({
      assignmentId, problemId, expectedText: "Solve 2x = 10",
    }));
    await waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/learning/ingest", expect.objectContaining({ method: "POST" })));
    const body = JSON.parse((fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1].body);
    expect(body).toEqual({ assignmentId, sourceId: "assignment-problems", subject: "english" });
    expect(screen.queryByRole("button", { name: "I checked the wording" })).toBeNull();
  });

  it("does not present source confirmation for a generated work step", () => {
    render(<AssignmentWorkspace {...baseProps} initialProblems={[{
      id: "22222222-2222-4222-8222-222222222222", problemNumber: 1,
      problemText: "Identify what each source says and why it matters.",
      source: "assignment_source", unitType: "source", studentWork: {},
    }]} />);
    expect(screen.queryByRole("button", { name: "I checked the wording" })).toBeNull();
  });

  it("flushes the latest unit edit before opening submission review", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentWorkspace {...baseProps} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Draft the central claim.",
      scaffold: { unitLabel: "Claim", unitType: "section" },
      studentWork: {},
    }]} />);
    fireEvent.change(screen.getByLabelText("Your draft"), { target: { value: "My current draft" } });
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { onMarkDone(): void };
    await act(async () => reviewProps.onMarkDone());
    fireEvent.click(screen.getByRole("button", { name: /review submission/i }));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: { work: "My current draft" },
    }));
    await waitFor(() => expect(mocks.prepareAssignmentReview).toHaveBeenCalledWith({ assignmentId }));
    expect(mocks.saveProblemWorkPatch.mock.invocationCallOrder[0]).toBeLessThan(mocks.prepareAssignmentReview.mock.invocationCallOrder[0]);
    expect(mocks.push).toHaveBeenCalledWith(`/assignments/${assignmentId}/submit`);
  });

  it("recovers a pending unit patch and saves it", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    window.localStorage.setItem(`diana:assignment:${assignmentId}:problem:${problemId}`, JSON.stringify({ work: "Recovered draft" }));
    render(<AssignmentWorkspace {...baseProps} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Draft the central claim.",
      scaffold: { unitLabel: "Claim", unitType: "section" },
      studentWork: {},
    }]} />);

    expect((screen.getByLabelText("Your draft") as HTMLTextAreaElement).value).toBe("Recovered draft");
    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: { work: "Recovered draft" },
    }));
  });

  it("saves edits across multiple sections of the full draft", async () => {
    const first = "22222222-2222-4222-8222-222222222222";
    const second = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps}
      assignmentProfile={resolveAssignmentProfile({ kind: "essay", className: "English 9", title: "Research report" })}
      initialProblems={[
        { id: first, problemNumber: 1, problemText: "State the question.", scaffold: { unitLabel: "Research question" }, studentWork: { work: "Initial question" } },
        { id: second, problemNumber: 2, problemText: "Cite your sources.", scaffold: { unitLabel: "Sources" }, studentWork: {} },
      ]}
    />);

    fireEvent.click(screen.getByRole("button", { name: "Full draft" }));
    fireEvent.change(screen.getByLabelText("Research question"), { target: { value: "How does shade change temperatures?" } });
    fireEvent.change(screen.getByLabelText("Sources"), { target: { value: "Schoolyard temperature measurements" } });

    await waitFor(() => {
      expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId: first, patch: { work: "How does shade change temperatures?" } });
      expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId: second, patch: { work: "Schoolyard temperature measurements" } });
    });
    fireEvent.click(screen.getByRole("button", { name: "Full draft" }));
    expect(screen.getByLabelText("Your draft")).toHaveValue("How does shade change temperatures?");
  });

  it("keeps a recorded review when a stale workspace refresh arrives", async () => {
    const problem = {
      id: "22222222-2222-4222-8222-222222222222",
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: { work: "Subtract 4 from both sides." },
    };
    const { rerender } = render(<AssignmentWorkspace {...baseProps} initialProblems={[problem]} />);
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as {
      onReviewed(snapshot: Record<string, unknown>): Promise<boolean>;
    };

    await act(async () => reviewProps.onReviewed(problem.studentWork));
    expect(mocks.reviewPanelProps.mock.calls.at(-1)?.[0]).toMatchObject({ reviewed: true });

    rerender(<AssignmentWorkspace {...baseProps} initialProblems={[{ ...problem }]} />);

    expect(mocks.reviewPanelProps.mock.calls.at(-1)?.[0]).toMatchObject({ reviewed: true });
    expect(screen.getByLabelText("Your draft")).toHaveValue(problem.studentWork.work);
  });
  it("flushes recoverable math work before submission review", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve 2x = 10",
      studentWork: {},
    }]} />);

    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Divide both sides by 2.\nx = 5" } });
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { onMarkDone(): void };
    await act(async () => reviewProps.onMarkDone());
    fireEvent.click(screen.getByRole("button", { name: /review submission/i }));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: { work: "Divide both sides by 2.\nx = 5" },
    }));
    await waitFor(() => expect(mocks.prepareAssignmentReview).toHaveBeenCalledWith({ assignmentId }));
    expect(mocks.saveProblemWorkPatch.mock.invocationCallOrder[0]).toBeLessThan(mocks.prepareAssignmentReview.mock.invocationCallOrder[0]);
    expect(window.localStorage.getItem(`diana:assignment:${assignmentId}:problem:${problemId}`)).toBeNull();
  });
  it("lets the student mark a worked problem done", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve 2x = 10",
      studentWork: { work: "Divide both sides by 2.\nx = 5" },
      progressStatus: "in_progress",
      reviewedAt: "2026-08-11T12:00:00.000Z",
    }]} />);

    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { onMarkDone(): void };
    await act(async () => reviewProps.onMarkDone());

    await waitFor(() => expect(mocks.markProblemDone).toHaveBeenCalledWith({ problemId }));
    expect(screen.getByLabelText("Workspace menu").textContent).toContain("Done");
    expect(screen.getByRole("button", { name: "Review submission" })).toHaveAttribute("data-primary", "true");
  });

  it("carries the reviewed work snapshot through the save and review marker", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: { work: "Subtract 4." },
      progressStatus: "in_progress",
    }]} />);

    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as {
      reviewSnapshot: Record<string, unknown>;
      onReviewed(snapshot: Record<string, unknown>): Promise<boolean | undefined>;
    };
    const reviewedSnapshot = reviewProps.reviewSnapshot;
    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Subtract 4 from both sides." } });

    await act(async () => {
      await reviewProps.onReviewed(reviewedSnapshot);
    });

    expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: { work: "Subtract 4 from both sides." },
    });
    expect(mocks.markProblemReviewed).toHaveBeenCalledWith({ problemId, reviewedSnapshot });
    expect(mocks.saveProblemWorkPatch.mock.invocationCallOrder[0]).toBeLessThan(mocks.markProblemReviewed.mock.invocationCallOrder[0]);
  });

  it("saves touch-written math work with the problem", async () => {
    const problemId = "22222222-2222-4222-8222-222222222222";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve 2x = 10",
      studentWork: {},
    }]} />);
    const pad = screen.getByLabelText("Handwriting work pad");
    fireEvent.pointerDown(pad, { clientX: 10, clientY: 12, pointerId: 1, pointerType: "pen" });
    fireEvent.pointerMove(pad, { clientX: 72, clientY: 66, pointerId: 1, pointerType: "pen" });
    fireEvent.pointerUp(pad, { clientX: 72, clientY: 66, pointerId: 1, pointerType: "pen" });
    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Divide both sides by 2.\nx = 5" } });
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { reviewSnapshot: Record<string, unknown>; onReviewed(snapshot: Record<string, unknown>): Promise<boolean | undefined> };
    await act(async () => reviewProps.onReviewed(reviewProps.reviewSnapshot));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: expect.objectContaining({
        work: "Divide both sides by 2.\nx = 5",
        workInk: expect.stringContaining("x"),
      }),
    }));
  });
  it("clears typed and handwritten math work from the same box", async () => {
    const problemId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: {},
    }]} />);

    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Subtract 4 from both sides." } });
    const pad = screen.getByLabelText("Handwriting work pad");
    fireEvent.pointerDown(pad, { clientX: 12, clientY: 14, pointerId: 1, pointerType: "pen" });
    fireEvent.pointerMove(pad, { clientX: 80, clientY: 70, pointerId: 1, pointerType: "pen" });
    fireEvent.pointerUp(pad, { clientX: 80, clientY: 70, pointerId: 1, pointerType: "pen" });

    fireEvent.click(screen.getByRole("button", { name: "Clear work" }));
    expect(screen.getByLabelText("Show your work")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Undo clear" })).toBeTruthy();
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { reviewSnapshot: Record<string, unknown>; onReviewed(snapshot: Record<string, unknown>): Promise<boolean | undefined> };
    await act(async () => reviewProps.onReviewed(reviewProps.reviewSnapshot));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: expect.objectContaining({
        work: "",
        workInk: "",
      }),
    }));
  });

  it("restores typed and handwritten work after clear", async () => {
    const problemId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: { work: "Subtract 4.", workInk: JSON.stringify({ version: 2, strokes: [{ id: "stroke-1", points: [{ x: 10, y: 10 }, { x: 20, y: 20 }] }] }) },
    }]} />);

    fireEvent.click(screen.getByRole("button", { name: "Clear work" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo clear" }));

    expect(screen.getByLabelText("Show your work")).toHaveValue("Subtract 4.");
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { reviewSnapshot: Record<string, unknown>; onReviewed(snapshot: Record<string, unknown>): Promise<boolean | undefined> };
    await act(async () => reviewProps.onReviewed(reviewProps.reviewSnapshot));
    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({
      problemId,
      patch: expect.objectContaining({
        work: "Subtract 4.",
        workInk: expect.stringContaining("stroke-1"),
      }),
    }));
  });

  it("returns a completed problem to working when the student edits it", () => {
    const problemId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: { work: "x = 5" },
      progressStatus: "done",
      reviewedAt: "2026-08-11T12:00:00.000Z",
      completedAt: "2026-08-11T12:05:00.000Z",
    }]} />);

    expect(screen.getByLabelText("Workspace menu").textContent).toContain("Done");
    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "x = 5, checked" } });
    expect(screen.getByLabelText("Workspace menu").textContent).toContain("Current");
    expect(screen.getByRole("button", { name: "Review with your tutor" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  });

  it("shows autosave progress, success, and local recovery states", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    let resolveSave!: (value: { ok: true }) => void;
    mocks.saveProblemWorkPatch.mockImplementationOnce(() => new Promise((resolve) => { resolveSave = resolve; }));
    const problemId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: {},
    }]} />);

    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Subtract 4." } });
    expect(screen.getByText("Saving")).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId, patch: { work: "Subtract 4." } });
    await act(async () => resolveSave({ ok: true }));
    expect(screen.getByText("Saved")).toBeTruthy();

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Subtract 4 from both sides." } });
    expect(screen.getByText("Saved on this device")).toBeTruthy();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
  });

  it("keeps recoverable work and shows a calm retry state when autosave pauses", async () => {
    vi.useFakeTimers();
    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    mocks.saveProblemWorkPatch.mockResolvedValueOnce({ ok: false, error: "The save paused. Try again." });
    const problemId = "33333333-3333-4333-8333-333333333333";
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: {},
    }]} />);

    fireEvent.change(screen.getByLabelText("Show your work"), { target: { value: "Subtract 4." } });
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    expect(screen.getByText("Save needs attention")).toHaveAttribute("title", "The save paused. Try again.");
    expect(window.localStorage.getItem(`diana:assignment:${assignmentId}:problem:${problemId}`)).toContain("Subtract 4.");
  });

  it("stops multi-problem recovery on the first save pause and retries every pending draft", async () => {
    const firstProblemId = "33333333-3333-4333-8333-333333333333";
    const secondProblemId = "44444444-4444-4444-8444-444444444444";
    window.localStorage.setItem(`diana:assignment:${assignmentId}:problem:${firstProblemId}`, JSON.stringify({ work: "First recovered step" }));
    window.localStorage.setItem(`diana:assignment:${assignmentId}:problem:${secondProblemId}`, JSON.stringify({ work: "Second recovered step" }));
    mocks.saveProblemWorkPatch.mockImplementation(async ({ problemId }: { problemId: string }) => problemId === firstProblemId
      ? { ok: false, error: "The save paused. Try again." }
      : { ok: true });

    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: firstProblemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: {},
    }, {
      id: secondProblemId,
      problemNumber: 2,
      problemText: "Solve 2x = 12",
      studentWork: {},
    }]} />);

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId: firstProblemId, patch: { work: "First recovered step" } }));
    expect(mocks.saveProblemWorkPatch).not.toHaveBeenCalledWith({ problemId: secondProblemId, patch: expect.anything() });
    expect(screen.getByText("Save needs attention")).toHaveAttribute("title", "The save paused. Try again.");

    mocks.saveProblemWorkPatch.mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: "Retry save" }));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalledWith({ problemId: secondProblemId, patch: { work: "Second recovered step" } }));
    expect(window.localStorage.getItem(`diana:assignment:${assignmentId}:problem:${firstProblemId}`)).toBeNull();
    expect(window.localStorage.getItem(`diana:assignment:${assignmentId}:problem:${secondProblemId}`)).toBeNull();
  });

  it("opens one accessible workspace drawer and returns keyboard focus on Escape", () => {
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: "33333333-3333-4333-8333-333333333333",
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: {},
    }]} />);

    const menu = screen.getByRole("button", { name: "Open workspace menu" });
    fireEvent.click(menu);
    const drawer = screen.getByRole("dialog", { name: "Workspace menu" });
    const close = within(drawer).getByRole("button", { name: "Close workspace menu" });
    expect(close).toHaveFocus();
    expect(drawer).toContainElement(screen.getByRole("region", { name: "Assignment controls" }));
    expect(drawer.textContent).toContain("Assignment details");
    expect(drawer.textContent).toContain("Tools");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(menu).toHaveFocus();
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("erases only intersected ink and supports undo and redo without changing typed work", async () => {
    const problemId = "33333333-3333-4333-8333-333333333333";
    const originalInk = JSON.stringify({
      version: 2,
      strokes: [
        { id: "stroke-a", points: [{ x: 10, y: 10 }, { x: 40, y: 40 }] },
        { id: "stroke-b", points: [{ x: 300, y: 200 }, { x: 340, y: 240 }] },
      ],
    });
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={resolveAssignmentProfile({ kind: "problem_set", className: "Algebra I", title: "Equations" })} initialProblems={[{
      id: problemId,
      problemNumber: 1,
      problemText: "Solve x + 4 = 9",
      studentWork: { work: "Subtract 4 from both sides.", workInk: originalInk },
    }]} />);
    const pad = screen.getByLabelText("Handwriting work pad");
    const workBox = pad.closest(".sd-assignment-work-box") as HTMLElement;
    vi.spyOn(workBox, "getBoundingClientRect").mockReturnValue({ x: 0, y: 0, left: 0, top: 0, right: 640, bottom: 300, width: 640, height: 300, toJSON: () => ({}) });

    fireEvent.click(screen.getByRole("button", { name: "Eraser" }));
    fireEvent.pointerDown(pad, { clientX: 20, clientY: 20, pointerId: 1, pointerType: "pen", buttons: 1 });
    fireEvent.pointerUp(pad, { clientX: 20, clientY: 20, pointerId: 1, pointerType: "pen" });
    fireEvent.click(screen.getByRole("button", { name: "Undo handwriting" }));
    fireEvent.click(screen.getByRole("button", { name: "Redo handwriting" }));
    const reviewProps = mocks.reviewPanelProps.mock.calls.at(-1)?.[0] as { reviewSnapshot: Record<string, unknown>; onReviewed(snapshot: Record<string, unknown>): Promise<boolean | undefined> };
    await act(async () => reviewProps.onReviewed(reviewProps.reviewSnapshot));

    await waitFor(() => expect(mocks.saveProblemWorkPatch).toHaveBeenCalled());
    const inkCall = mocks.saveProblemWorkPatch.mock.calls.find((call) => typeof call[0]?.patch?.workInk === "string");
    expect(inkCall?.[0].patch.workInk).not.toContain("stroke-a");
    expect(inkCall?.[0].patch.workInk).toContain("stroke-b");
    expect(screen.getByLabelText("Show your work")).toHaveValue("Subtract 4 from both sides.");
  });
  it("shows refreshed saved tutor examples only for the active problem and keeps the student's draft", async () => {
    const firstId="22222222-2222-4222-8222-222222222222";
    const secondId="33333333-3333-4333-8333-333333333333";
    const profile=resolveAssignmentProfile({kind:"problem_set",className:"Algebra I",title:"Equations"});
    const problems=[{id:firstId,problemNumber:1,problemText:"Solve x + 4 = 9",studentWork:{work:"Keep my own working."}},{id:secondId,problemNumber:2,problemText:"Solve 2x = 12",studentWork:{}}];
    const savedBlock=(problemId:string,title:string):AssignmentArtifactBlockInput=>({key:`diana-example-${problemId}`,type:"data_table",capability:"data_lab",label:`Tutor example: ${title}`,content:{originProblemId:problemId,studentConfirmed:true,tutorExample:true,authoredBy:"Diana",tutorTeachingBlock:{schemaVersion:1,id:`table-${problemId}`,kind:"table",title,description:"Given values for this problem.",columns:["x","y"],rows:[["1","2"]]}}});
    const first=savedBlock(firstId,"First problem values"), second=savedBlock(secondId,"Second problem values");
    const malformed={...savedBlock(firstId,"Malformed example"),key:"malformed",content:{...first.content,tutorTeachingBlock:{kind:"table",rows:"malformed"}}};
    const props={...baseProps,kind:"problem_set" as const,initialMode:"math" as const,assignmentProfile:profile,initialProblems:problems};
    const {rerender}=render(<AssignmentWorkspace {...props} initialArtifactBlocks={[second,malformed]}/>);
    expect(screen.queryByRole("region",{name:"Saved tutor examples"})).toBeNull();
    const callback=mocks.reviewPanelProps.mock.calls.at(-1)?.[0].onExampleSaved as ()=>void;
    act(()=>callback());
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    rerender(<AssignmentWorkspace {...props} initialArtifactBlocks={[first,second,malformed]}/>);
    const saved=screen.getByRole("region",{name:"Saved tutor examples"});
    expect(saved.textContent).toContain("First problem values");
    expect(saved.textContent).not.toContain("Second problem values");
    expect(saved.textContent).not.toContain("Malformed example");
    expect(screen.getByLabelText("Show your work")).toHaveValue("Keep my own working.");
    fireEvent.click(screen.getByRole("button",{name:/^Problem 2/}));
    await waitFor(()=>expect(screen.getByRole("region",{name:"Saved tutor examples"}).textContent).toContain("Second problem values"));
    expect(screen.getByRole("region",{name:"Saved tutor examples"}).textContent).not.toContain("First problem values");
  });

  it("opens selected tools in the main area and retains editor work when switching or closing",async()=>{
    const original=resolveAssignmentProfile({kind:"problem_set",className:"Algebra I",title:"Equations"});
    const profile={...original,capabilities:["equation_editor","graphing","spreadsheet","rich_text"] as typeof original.capabilities};
    render(<AssignmentWorkspace {...baseProps} kind="problem_set" initialMode="math" assignmentProfile={profile} initialProblems={[{id:"22222222-2222-4222-8222-222222222222",problemNumber:1,problemText:"Compare two functions.",studentWork:{work:"Keep my written explanation."}}]}/>);
    const rail=screen.getByRole("complementary",{name:"Workspace menu"});
    const tools=within(rail).getByText("Tools",{selector:"summary span"}).closest("details")!;
    tools.open=true;
    const graphs=within(rail).getByRole("button",{name:"Graphs"});
    fireEvent.click(graphs);
    const editor=screen.getByRole("region",{name:"Tool workspace"});
    expect(screen.getByRole("region",{name:"Homework workspace"})).toContainElement(editor);
    expect(rail).not.toContainElement(editor);
    expect(editor).toHaveFocus();
    const expression=await screen.findByLabelText("Curve 1");
    fireEvent.change(expression,{target:{value:"2*x+1"}});
    fireEvent.click(within(rail).getByRole("button",{name:"Spreadsheet"}));
    expect(expression.closest("[data-workspace-tool]")).toHaveAttribute("hidden");
    fireEvent.click(graphs);
    expect(expression).toHaveValue("2*x+1");
    fireEvent.click(screen.getByRole("button",{name:"Close tool workspace"}));
    expect(editor).toHaveAttribute("hidden");
    fireEvent.click(graphs);
    expect(expression).toHaveValue("2*x+1");
    expect(screen.getByRole("textbox",{name:"Show your work"})).toHaveValue("Keep my written explanation.");
  });

});
