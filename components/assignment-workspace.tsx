"use client";

import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Clock3,
  Eye,
  MessageCircle,
  Maximize2,
  PanelLeft,
  PenLine,
  Plus,
  Settings2,
  X,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";

import {
  addProblem,
  confirmAssignmentProblemText,
  confirmProblemQueueFromPreview,
  markProblemDone,
  markProblemReviewed,
  prepareAssignmentReview,
  previewProblemsFromAssignmentSources,
  saveProblemWorkPatch,
  startAssignmentWorkspace,
} from "@/app/(app)/assignments/[id]/hm-actions";
import { saveHomeworkSetup } from "@/app/(app)/assignments/[id]/workspace/setup-actions";
import { AssignmentArtifactSavesContext, createAssignmentArtifactSaves } from "@/components/assignment-artifact-saves";
import { AssignmentFocusClock } from "@/components/assignment-focus-clock";
import { MathWorkSurface } from "@/components/assignment-math-work-surface";
import { AssignmentSourceImporter } from "@/components/assignment-source-importer";
import { AssignmentReviewPanel } from "@/components/assignment-review-panel";
import { TutorTeachingBlocks } from "@/components/tutor-teaching-blocks";
import { parseTutorTeachingBlocks } from "@/lib/tutor-teaching-blocks";
import { StudentShell } from "@/components/student-shell/student-shell";
import type { StudentNavigationProfile } from "@/components/screen-design/student-desktop-nav";
import styles from "@/components/student-shell/workspace.module.css";
import { WORK_RETURN_PATH } from "@/lib/assignment-navigation";
import { safeCalendarReturnHref, withCalendarReturn } from "@/lib/calendar-return";
import {
  displayAssignmentWorkspaceTitle,
  type AssignmentWorkspaceMode,
} from "@/lib/assignment-workspace";
import type { AssignmentUnderstanding } from "@/lib/assignment-help/methodology";
import type { AssignmentSourcePacket } from "@/lib/assignment-sources";
import {
  type AssignmentArtifactBlockInput,
} from "@/lib/assignment-artifact";
import { ASSIGNMENT_DELIVERABLES, ASSIGNMENT_DELIVERABLE_LABELS, ASSIGNMENT_SETUP_SUBJECTS, ASSIGNMENT_SUBJECT_LABELS, setupSubjectForAssignmentProfile, type AssignmentWorkProfile } from "@/lib/assignment-profile";
import { subjectPresentationFor } from "@/lib/assignment-subject-presentation";
import type { AssignmentCapability } from "@/lib/assignment-capabilities";
import type { AssignmentPracticalGateView } from "@/lib/course-mode/practical-gate";
import {
  AssignmentDraftCoordinator,
  assignmentDraftLabel,
  type AssignmentProblemDraftPatch,
} from "@/lib/assignment-draft-coordinator";
import type {
  AssignmentDraftState,
  AssignmentProblemMessage,
  AssignmentWorkspacePreference,
} from "@/lib/assignment-workspace-contracts";
import type { BreakdownStep } from "@/lib/task-breakdown/types";
import type { AssignmentKind, AssignmentStatus } from "@/lib/supabase/types";
import type { LearningDomain } from "@/lib/learning-engine/course-domains";

const AssignmentNativeTools = dynamic(
  () => import("@/components/assignment-native-tools").then((module) => module.AssignmentNativeTools),
  { ssr: false },
);
const HomeworkStemChecks = dynamic(
  () => import("@/components/homework-stem-checks").then((module) => module.HomeworkStemChecks),
  { ssr: false },
);
const AssignmentCreativeTools = dynamic(
  () => import("@/components/assignment-creative-tools").then((module) => module.AssignmentCreativeTools),
  { ssr: false },
);
const AssignmentTechnicalTools = dynamic(
  () => import("@/components/assignment-technical-tools").then((module) => module.AssignmentTechnicalTools),
  { ssr: false },
);

type Problem = {
  id: string;
  problemNumber: number;
  problemText: string;
  source?: string;
  unitType?: string;
  studentWork: Record<string, unknown>;
  scaffold?: Record<string, unknown> | null;
  progressStatus?: "not_started" | "in_progress" | "done";
  reviewedAt?: string | null;
  completedAt?: string | null;
};

type ProblemPreviewDraft = {
  draftId: string;
  problemNumber: number;
  text: string;
  sourceStatus: "description" | "imported" | "partial";
};
type AssignmentWorkspaceProps = {
  assignmentId: string;
  calendarReturn?: string | null;
  classId?: string;
  navigationProfile?: StudentNavigationProfile;
  title: string;
  courseLabel: string;
  kind: AssignmentKind;
  status: AssignmentStatus;
  description: string;
  sourcePacket: AssignmentSourcePacket;
  assignmentUnderstanding: AssignmentUnderstanding;
  sources: Array<{ id: string; source_type: string; title: string; url: string | null; originalHref?: string | null; extracted_text: string | null; source_location: string | null; import_status: string }>;
  steps: BreakdownStep[];
  aiMode: "red" | "yellow" | "green";
  initialMode: AssignmentWorkspaceMode;
  assignmentProfile: AssignmentWorkProfile;
  initialArtifactBlocks?: AssignmentArtifactBlockInput[];
  practicalGate: AssignmentPracticalGateView;
  initialSavedWork: Record<string, unknown>;
  initialProblems: Problem[];
  initialProblemMessages?: AssignmentProblemMessage[];
  initialWorkspacePreferences?: AssignmentWorkspacePreference[];
  externalUrl: string | null;
  externalSource: string | null;
  estimatedMinutes: number | null;
};

function savedText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function visibleMathWork(studentWork: Record<string, unknown> | undefined): string {
  return savedText(studentWork?.work) || savedText(studentWork?.answer);
}

function starterQuestionForProblem(problemText: string): string {
  const normalized = problemText.toLowerCase();
  if (normalized.includes("=") && /\bx\b/u.test(normalized)) {
    return "What operation would undo the number being added to or subtracted from the x term?";
  }
  if (/graph|coordinate|slope|axis/u.test(normalized)) {
    return "What information can you place on the graph first?";
  }
  if (/triangle|angle|area|perimeter|volume/u.test(normalized)) {
    return "Which measurement or formula does this problem give you a starting point for?";
  }
  return "What is the problem asking you to find first?";
}

export function AssignmentWorkspace({
  assignmentId,
  calendarReturn,
  classId,
  navigationProfile,
  title,
  courseLabel,
  status,
  description,
  sourcePacket,
  assignmentUnderstanding,
  sources,
  aiMode,
  initialMode,
  assignmentProfile,
  initialArtifactBlocks = [],
  practicalGate,
  initialProblems,
  initialProblemMessages = [],
  initialWorkspacePreferences = [],
  estimatedMinutes,
}: AssignmentWorkspaceProps) {
  const returnToCalendar = safeCalendarReturnHref(calendarReturn);
  const displayTitle = displayAssignmentWorkspaceTitle(title);
  const mode = initialMode;
  const reviewingWork = status === "checking";
  const [workspaceProblems, setWorkspaceProblems] = useState(initialProblems);
  const artifactSaves = useMemo(createAssignmentArtifactSaves, [assignmentId]);
  const flushMathWork = useRef<() => Promise<boolean>>(async () => true);
  const registerMathFlush = useCallback((flush: () => Promise<boolean>) => { flushMathWork.current = flush; }, []);
  const [message, setMessage] = useState("");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const presentation = useMemo(
    () => subjectPresentationFor(assignmentProfile, sourcePacket),
    [assignmentProfile, sourcePacket],
  );
  const needsSourceConfirmation = useMemo(() => (
    assignmentUnderstanding.needsStudentConfirmation
    || sources.some((source) => source.import_status === "partial" || source.import_status === "extracting")
  ), [assignmentUnderstanding.needsStudentConfirmation, sources]);

  useEffect(() => {
    void startAssignmentWorkspace({ assignmentId }).catch(() => undefined);
  }, [assignmentId]);

  async function flushWorkspaceWork(): Promise<boolean> {
    if (!(await flushMathWork.current())) return false;
    if (await artifactSaves.flush()) return true;
    setMessage("A work tool could not save. Your changes are still here. Try again.");
    return false;
  }

  function reviewSubmission() {
    startTransition(async () => {
      if (!(await flushWorkspaceWork())) return;
      const result = await prepareAssignmentReview({ assignmentId });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      router.push(withCalendarReturn(`/assignments/${assignmentId}/submit`, returnToCalendar));
    });
  }

  function changeSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      if (!(await flushWorkspaceWork())) return;
      const result = await saveHomeworkSetup({ assignmentId, subject: form.get("subject"), deliverable: form.get("deliverable") });
      if (!result.ok) {
        setMessage(result.error);
        return;
      }
      setMessage("Workspace setup saved.");
      router.refresh();
    });
  }

  const deliverable = assignmentProfile.deliverable;
  const setupSubject = setupSubjectForAssignmentProfile(assignmentProfile);
  const fullDraft = deliverable === "report" || deliverable === "lab_report" || deliverable === "legal_case_brief" || deliverable === "legal_memo";
  const assignmentDirections = (sourcePacket.directions || description).trim();
  const collapseDirections = presentation.unitNoun !== "problem" && assignmentDirections.length > 175;
  const hasSourceMaterial = Boolean(sourcePacket.rubric || sources.length);
  const promptResources = collapseDirections || hasSourceMaterial ? (
    <details className={styles.sourceLinks}>
      <summary><BookOpen size={16} aria-hidden="true" />{collapseDirections
        ? hasSourceMaterial ? "Directions & sources" : "Full directions"
        : sourcePacket.rubric && sources.length ? "Sources & rubric" : sourcePacket.rubric ? "Rubric" : "Assignment sources"}</summary>
      {collapseDirections ? <p>{assignmentDirections}</p> : null}
      {sourcePacket.rubric ? <p>{sourcePacket.rubric}</p> : null}
      {sources.length > 0 ? <ul>
        {sources.map((source) => {
          const href = source.url || source.originalHref;
          return <li key={source.id}>
            {href ? <a href={href} target="_blank" rel="noreferrer" aria-label={source.originalHref && !source.url ? `Open source: ${source.title}` : undefined}>{source.title}</a>
              : source.extracted_text ? <details><summary>{source.title}</summary><p>{source.extracted_text}</p></details>
              : <span>{source.title}</span>}
            {source.source_location ? <small>{source.source_location}</small> : null}
            {source.import_status === "partial" || source.import_status === "extracting" ? <em>Needs a check</em> : null}
          </li>;
        })}
      </ul> : null}
    </details>
  ) : null;

  const assignmentDetailsCard = (
    <details className="sd-assignment-math-action-card sd-assignment-details-card" aria-label="Assignment details">
      <summary>
        <span className="sd-assignment-details-label">Assignment details</span>
        <ChevronDown className="sd-assignment-details-chevron" size={16} aria-hidden="true" />
      </summary>
      <div className="sd-assignment-details-card-content">
        {(sourcePacket.directions || description) ? (
          <div className="sd-assignment-details-card-section">
            <strong>Directions</strong>
            <span>{sourcePacket.directions || description}</span>
          </div>
        ) : null}
        {needsSourceConfirmation ? (
          <div className="sd-assignment-source-confirmation" role="status">
            <strong>Confirm source</strong>
            <p>Diana found imported material that still needs a quick check before Diana relies on it.</p>
          </div>
        ) : null}
        <AssignmentSourceImporter assignmentId={assignmentId} />
      </div>
    </details>
  );
  const focusClock = (
    <AssignmentFocusClock
      assignmentId={assignmentId}
      title={displayTitle}
      estimatedMinutes={estimatedMinutes}
    />
  );
  const learningSubject: LearningDomain = assignmentProfile.subjectDomain === "mathematics" ? "math"
    : assignmentProfile.subjectDomain === "science" ? "science"
    : assignmentProfile.subjectDomain === "social_studies" ? "history"
    : assignmentProfile.subjectDomain === "english_language_arts" ? (mode === "reading" ? "reading" : "english")
    : assignmentProfile.subjectDomain === "computer_science" ? "computing" : "other";
  const workspace = (
    <StudentShell active="Work" profile={navigationProfile} className={`${styles.root} sd-assignment-workspace`} version="12">
      <nav className="sd-assignment-skip-links" aria-label="Skip to workspace section">
        <a href="#current-problem">Assignment prompt</a>
        {workspaceProblems.length > 0 && <>
          <a href="#assignment-work">Your work</a>
          <a href="#ask-diana">Ask Diana</a>
        </>}
      </nav>
      <main id="main-content" tabIndex={-1} className="sd-assignment-workspace-main">
        <div className={styles.contextBar}>
          <nav aria-label="Assignment navigation" className={styles.routeNav}>
            <Link href={returnToCalendar ?? WORK_RETURN_PATH} className="sd-assignment-workspace-back"><ArrowLeft size={16} aria-hidden="true" /> {returnToCalendar ? "Back to Calendar" : "Back to Work"}</Link>
            {classId ? <Link href={`/classes/${encodeURIComponent(classId)}?materials=1&work=${encodeURIComponent(assignmentId)}`} className="sd-assignment-workspace-back"><BookOpen size={16} aria-hidden="true" /> Class materials</Link> : null}
          </nav>
          <details className={styles.focusClock}>
            <summary aria-label="Focus timer"><Clock3 size={16} aria-hidden="true" /> <span>Focus timer</span> <ChevronDown size={14} aria-hidden="true" /></summary>
            <div className={styles.focusClockPanel}>{focusClock}</div>
          </details>
        </div>
        <header className={styles.heading}>
          <div className={styles.titleBlock}>
            <div className={styles.titleMeta}>
              <p><span className={styles.courseLabel}>{courseLabel}</span>{reviewingWork ? <span className={styles.reviewState}>Review your work</span> : null}</p>
              <details className={styles.setup}>
                <summary>Set up for <strong>{deliverable ? ASSIGNMENT_DELIVERABLE_LABELS[deliverable] : ASSIGNMENT_SUBJECT_LABELS[setupSubject]}</strong><ChevronDown size={15} aria-hidden="true" /></summary>
                <form key={`${setupSubject}-${deliverable}`} onSubmit={changeSetup}>
                  <fieldset disabled={pending}>
                    <legend className="sr-only">Assignment setup</legend>
                    <label>Subject<select name="subject" defaultValue={setupSubject}>
                      {ASSIGNMENT_SETUP_SUBJECTS.map((subject) => <option key={subject} value={subject}>{ASSIGNMENT_SUBJECT_LABELS[subject]}</option>)}
                    </select></label>
                    <label>Assignment type<select name="deliverable" defaultValue={deliverable ?? ""}>
                      <option value="">Keep current type</option>
                      {ASSIGNMENT_DELIVERABLES.map((format) => <option key={format} value={format}>{ASSIGNMENT_DELIVERABLE_LABELS[format]}</option>)}
                    </select></label>
                    <button type="submit">Save setup</button>
                  </fieldset>
                  <p>Changing the setup updates your tools and help. Your draft stays here.</p>
                </form>
              </details>
            </div>
            <h1>{displayTitle}</h1>
          </div>
        </header>
        <div className="sd-assignment-workspace-body" data-work-first>
          <div className="sd-assignment-workspace-editor">
            <AssignmentWorkspaceShell
              key={assignmentId}
              assignmentId={assignmentId}
              learningSubject={learningSubject}
              initialProblems={initialProblems}
              initialProblemMessages={initialProblemMessages}
              artifactBlocks={initialArtifactBlocks}
              onExampleSaved={() => router.refresh()}
              initialWorkspacePreferences={initialWorkspacePreferences}
              aiMode={aiMode}
              onMessage={setMessage}
              onProblemsChange={setWorkspaceProblems}
              registerFlush={registerMathFlush}
              workspacePending={pending}
              reviewingWork={reviewingWork}
              assignmentDirections={assignmentDirections}
              collapseDirections={collapseDirections}
              starterMathPrompt={mode === "math" ? presentation.units.find((unit) => unit.type === "problem" && !unit.sourceAnchor)?.prompt : undefined}
              onReviewSubmission={reviewSubmission}
              assignmentDetails={assignmentDetailsCard}
              promptResources={promptResources}
              fullDraft={fullDraft}
              feedbackMessage={pending ? "Saving..." : message}
              template={mode}
              unitNoun={presentation.unitNoun}
              unitNounPlural={presentation.unitNounPlural}
              stemChecks={<HomeworkStemChecks assignmentId={assignmentId} artifactType={assignmentProfile.artifactType} course={courseLabel} title={title} initial={initialArtifactBlocks.find((block) => block.key === "stem-checks")} />}
              primaryTools={presentation.primaryCapability && presentation.primaryCapability !== "equation_editor" ? (
                <WorkspaceTools assignmentId={assignmentId} title={title} profile={assignmentProfile} initialBlocks={initialArtifactBlocks} practicalGate={practicalGate} capabilities={[presentation.primaryCapability]} />
              ) : null}
              optionalTools={presentation.optionalCapabilities.length > 0 ? (
                <WorkspaceTools assignmentId={assignmentId} title={title} profile={assignmentProfile} initialBlocks={initialArtifactBlocks} practicalGate={practicalGate} capabilities={presentation.optionalCapabilities} />
              ) : null}
            />
          </div>
        </div>
      </main>
    </StudentShell>
  );
  return <AssignmentArtifactSavesContext.Provider value={artifactSaves}>{workspace}</AssignmentArtifactSavesContext.Provider>;
}
function SavedDianaExamples({ blocks, problemId }: { blocks: readonly AssignmentArtifactBlockInput[]; problemId: string }) {
  const examples = useMemo(() => blocks.flatMap((artifact, index) => {
    const content = artifact.content;
    if (content.originProblemId !== problemId || content.studentConfirmed !== true || content.tutorExample !== true || content.authoredBy !== "Diana") return [];
    const teaching = parseTutorTeachingBlocks([content.tutorTeachingBlock])[0];
    return teaching ? [{ key: artifact.key || artifact.id || `saved-example-${index}`, teaching }] : [];
  }), [blocks, problemId]);
  if (!examples.length) return null;
  return <section className={styles.savedDianaExamples} aria-label="Saved Diana examples">
    <header><h2>Saved Diana examples</h2><span>{examples.length} saved</span></header>
    <p>Saved with this part of your work. Check before hand-in.</p>
    {examples.map(({ key, teaching }) => <details key={key} className={styles.savedDianaExample}>
      <summary><span>{teaching.title}</span><ChevronDown size={17} aria-hidden="true" /></summary>
      <TutorTeachingBlocks blocks={[teaching]} />
    </details>)}
  </section>;
}

function WorkspaceTools({ assignmentId, title, profile, initialBlocks, practicalGate, capabilities }: {
  assignmentId: string;
  title: string;
  profile: AssignmentWorkProfile;
  initialBlocks: AssignmentArtifactBlockInput[];
  practicalGate: AssignmentPracticalGateView;
  capabilities: AssignmentCapability[];
}) {
  const visibleCapabilities = capabilities.filter((capability) => capability !== "equation_editor");
  if (visibleCapabilities.length === 0) return null;
  const scopedProfile = { ...profile, capabilities: visibleCapabilities };
  return (
    <div className="sd-assignment-subject-tools">
      <AssignmentNativeTools assignmentId={assignmentId} assignmentTitle={title} profile={scopedProfile} initialBlocks={initialBlocks} />
      <AssignmentCreativeTools assignmentId={assignmentId} profile={scopedProfile} initialBlocks={initialBlocks} />
      <AssignmentTechnicalTools assignmentId={assignmentId} profile={scopedProfile} initialBlocks={initialBlocks} practicalGate={practicalGate} />
    </div>
  );
}

function AssignmentWorkspaceShell({ assignmentId, learningSubject, initialProblems, initialProblemMessages, initialWorkspacePreferences, artifactBlocks, onExampleSaved, aiMode, onMessage, onProblemsChange, registerFlush, workspacePending, reviewingWork, onReviewSubmission, assignmentDirections, collapseDirections, assignmentDetails, promptResources, fullDraft, starterMathPrompt, feedbackMessage, template, unitNoun, unitNounPlural, stemChecks, primaryTools, optionalTools }: {
  assignmentId: string;
  learningSubject: LearningDomain;
  initialProblems: Problem[];
  initialProblemMessages: AssignmentProblemMessage[];
  artifactBlocks: AssignmentArtifactBlockInput[];
  onExampleSaved(): void;
  initialWorkspacePreferences: AssignmentWorkspacePreference[];
  aiMode: "red" | "yellow" | "green";
  onMessage(message: string): void;
  onProblemsChange(problems: Problem[]): void;
  registerFlush(flush: () => Promise<boolean>): void;
  workspacePending: boolean;
  reviewingWork: boolean;
  onReviewSubmission(): void;
  assignmentDirections: string;
  collapseDirections: boolean;
  assignmentDetails: ReactNode;
  promptResources: ReactNode;
  fullDraft: boolean;
  starterMathPrompt?: string;
  feedbackMessage: string;
  template: AssignmentWorkspaceMode;
  unitNoun: string;
  unitNounPlural: string;
  stemChecks: ReactNode;
  primaryTools: ReactNode;
  optionalTools: ReactNode;
}) {
  const normalizedInitialProblems = useMemo<Problem[]>(() => initialProblems.map((problem) => ({
    ...problem,
    progressStatus: problem.progressStatus ?? (visibleMathWork(problem.studentWork) || savedText(problem.studentWork.workInk) ? "in_progress" : "not_started"),
    reviewedAt: problem.reviewedAt ?? null,
    completedAt: problem.completedAt ?? null,
  })), [initialProblems]);
  const [problems, setProblems] = useState(normalizedInitialProblems);
  const problemsRef = useRef(normalizedInitialProblems);
  const [activeIndex, setActiveIndex] = useState(0);
  const [newProblem, setNewProblem] = useState("");
  const [previewDrafts, setPreviewDrafts] = useState<ProblemPreviewDraft[]>([]);
  const [previewRequiresConfirmation, setPreviewRequiresConfirmation] = useState(false);
  const [problemPending, startTransition] = useTransition();
  const draftCoordinator = useMemo(() => new AssignmentDraftCoordinator(), []);
  const [draftState, setDraftState] = useState<AssignmentDraftState>("idle");
  const [draftError, setDraftError] = useState("");
  const [clearUndo, setClearUndo] = useState<{ answer: string; work: string; workInk: string } | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [problemSheetOpen, setProblemSheetOpen] = useState(false);
  const [draftFocus, setDraftFocus] = useState(false);
  const [fullDraftOpen, setFullDraftOpen] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightSaves = useRef(new Map<string, Promise<boolean>>());
  const clearUndoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toolsToggleRef = useRef<HTMLButtonElement | null>(null);
  const toolsCloseRef = useRef<HTMLButtonElement | null>(null);
  const toolsPanelRef = useRef<HTMLElement | null>(null);
  const addProblemDetailsRef = useRef<HTMLDetailsElement | null>(null);
  const problemToggleRef = useRef<HTMLButtonElement | null>(null);
  const problemCloseRef = useRef<HTMLButtonElement | null>(null);
  const problemPanelRef = useRef<HTMLElement | null>(null);
  const problemButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const active = problems[activeIndex] ?? null;
  const hasTeacherPrompt = Boolean(active?.scaffold?.unitLabel && unitNoun !== "problem" && assignmentDirections && active.problemText !== assignmentDirections);
  const [answer, setAnswer] = useState(() => savedText(active?.studentWork.answer));
  const [work, setWork] = useState(() => visibleMathWork(active?.studentWork));
  const [workInk, setWorkInk] = useState(() => savedText(active?.studentWork.workInk));
  const [reviewSignal, setReviewSignal] = useState(0);
  const recoveryKey = useCallback((problemId: string) => `diana:assignment:${assignmentId}:problem:${problemId}`, [assignmentId]);
  const preferencesByProblem = useMemo(() => new Map(initialWorkspacePreferences.map((preference) => [preference.problemId, preference])), [initialWorkspacePreferences]);

  useEffect(() => draftCoordinator.subscribe((snapshot) => {
    setDraftState(snapshot.state);
    setDraftError(snapshot.error);
  }), [draftCoordinator]);

  const commitProblems = useCallback((update: (current: Problem[]) => Problem[]) => {
    const next = update(problemsRef.current);
    problemsRef.current = next;
    setProblems(next);
    onProblemsChange(next);
  }, [onProblemsChange]);

  const flushProblem = useCallback((problemId: string): Promise<boolean> => {
    const saves = inFlightSaves.current;
    const previous = saves.get(problemId) ?? Promise.resolve(true);
    const save = previous.then(async (proceeded) => {
      if (!proceeded) return false;
      const patch = draftCoordinator.take(problemId);
      if (!patch || Object.keys(patch).length === 0) return true;
      if (!window.navigator.onLine) {
        window.localStorage.setItem(recoveryKey(problemId), JSON.stringify(patch));
        draftCoordinator.restore(problemId, patch);
        draftCoordinator.localOnly();
        return true;
      }
      draftCoordinator.syncing();
      const result = await saveProblemWorkPatch({ problemId, patch }).catch(() => ({ ok: false as const, error: "This work is saved on this device. Try syncing again." }));
      if (!result.ok) {
        draftCoordinator.restore(problemId, patch);
        const pending = draftCoordinator.get(problemId) ?? patch;
        window.localStorage.setItem(recoveryKey(problemId), JSON.stringify(pending));
        if (result.error === "Not signed in.") draftCoordinator.sessionExpired();
        else draftCoordinator.retryableError(result.error);
        return false;
      }
      const remaining = draftCoordinator.get(problemId);
      if (remaining) {
        window.localStorage.setItem(recoveryKey(problemId), JSON.stringify(remaining));
      } else {
        window.localStorage.removeItem(recoveryKey(problemId));
      }
      draftCoordinator.synced();
      return true;
    });
    saves.set(problemId, save);
    return save.finally(() => { if (saves.get(problemId) === save) saves.delete(problemId); });
  }, [draftCoordinator, recoveryKey]);

  const flushAllProblems = useCallback(async (): Promise<boolean> => {
    if (saveTimer.current) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const problemIds = new Set([...inFlightSaves.current.keys(), ...draftCoordinator.problemIds()]);
    if (problemIds.size > 0 && !window.navigator.onLine) {
      draftCoordinator.localOnly();
      onMessage("Connect to the internet before reviewing the submission.");
      return false;
    }
    for (const problemId of problemIds) {
      if (!(await flushProblem(problemId))) return false;
    }
    return true;
  }, [draftCoordinator, flushProblem, onMessage]);

  useEffect(() => {
    // Server revalidation can arrive with a snapshot older than this draft or review.
    const recovered = problemsRef.current.map((problem) => {
      const raw = window.localStorage.getItem(recoveryKey(problem.id));
      if (!raw) return problem;
      try {
        const value = JSON.parse(raw) as Record<string, unknown>;
        const patch = Object.fromEntries(Object.entries(value).filter((entry): entry is ["answer" | "work" | "workInk", string] => (entry[0] === "answer" || entry[0] === "work" || entry[0] === "workInk") && typeof entry[1] === "string"));
        if (Object.keys(patch).length === 0) return problem;
        draftCoordinator.recover(problem.id, patch as AssignmentProblemDraftPatch);
        return { ...problem, studentWork: { ...problem.studentWork, ...patch } };
      } catch {
        window.localStorage.removeItem(recoveryKey(problem.id));
        return problem;
      }
    });
    problemsRef.current = recovered;
    setProblems(recovered);
    onProblemsChange(recovered);
    const first = recovered[0];
    setAnswer(savedText(first?.studentWork.answer));
    setWork(visibleMathWork(first?.studentWork));
    setWorkInk(savedText(first?.studentWork.workInk));
    if (draftCoordinator.hasPending()) {
      onMessage("Recovered your draft");
      saveTimer.current = setTimeout(() => void flushAllProblems(), 100);
    }
  }, [assignmentId, draftCoordinator, flushAllProblems, onMessage, onProblemsChange, recoveryKey]);

  useEffect(() => {
    registerFlush(flushAllProblems);
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void flushAllProblems();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    const onOnline = () => void flushAllProblems();
    const onOffline = () => draftCoordinator.localOnly();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (clearUndoTimer.current) clearTimeout(clearUndoTimer.current);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [draftCoordinator, flushAllProblems, registerFlush]);

  useEffect(() => {
    if (!toolsOpen) return;
    toolsCloseRef.current?.focus();
    const compact = window.matchMedia?.("(max-width: 1100px)");
    const onLayoutChange = (event: MediaQueryListEvent) => {
      if (event.matches || draftFocus) return;
      setToolsOpen(false);
      if (!toolsPanelRef.current?.contains(document.activeElement) || document.activeElement === toolsCloseRef.current) {
        toolsPanelRef.current?.querySelector("summary")?.focus();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setToolsOpen(false);
        toolsToggleRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(toolsPanelRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], summary, input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ) ?? []).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    compact?.addEventListener?.("change", onLayoutChange);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      compact?.removeEventListener?.("change", onLayoutChange);
    };
  }, [draftFocus, toolsOpen]);

  useEffect(() => {
    if (!problemSheetOpen) return;
    (problemButtonRefs.current[activeIndex] ?? problemCloseRef.current)?.focus();
    const compact = window.matchMedia?.("(max-width: 900px)");
    const onLayoutChange = (event: MediaQueryListEvent) => {
      if (event.matches || draftFocus) return;
      setProblemSheetOpen(false);
      if (!problemPanelRef.current?.contains(document.activeElement) || document.activeElement === problemCloseRef.current) {
        (problemButtonRefs.current[activeIndex] ?? document.getElementById("current-problem"))?.focus();
      }
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setProblemSheetOpen(false);
        problemToggleRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const focusable = Array.from(problemPanelRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), summary, textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ) ?? []).filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    compact?.addEventListener?.("change", onLayoutChange);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      compact?.removeEventListener?.("change", onLayoutChange);
    };
  }, [activeIndex, draftFocus, problemSheetOpen]);

  async function switchProblem(index: number) {
    if (active && !(await flushProblem(active.id))) return false;
    setActiveIndex(index);
    const next = problemsRef.current[index];
    setAnswer(savedText(next?.studentWork.answer));
    setWork(visibleMathWork(next?.studentWork));
    setWorkInk(savedText(next?.studentWork.workInk));
    setClearUndo(null);
    if (clearUndoTimer.current) clearTimeout(clearUndoTimer.current);
    return true;
  }

  function navigateProblemQueue(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") nextIndex = Math.min(problems.length - 1, index + 1);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") nextIndex = Math.max(0, index - 1);
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = problems.length - 1;
    if (nextIndex === null || nextIndex === index) return;
    event.preventDefault();
    void switchProblem(nextIndex).then((switched) => {
      if (switched) problemButtonRefs.current[nextIndex]?.focus();
    });
  }

  function queueProblemSave(key: "answer" | "work" | "workInk", value: string, problemId = active?.id) {
    if (!problemId) return;
    const patch = draftCoordinator.queue(problemId, { [key]: value });
    window.localStorage.setItem(recoveryKey(problemId), JSON.stringify(patch));
    commitProblems((current) => current.map((problem) => {
      if (problem.id !== problemId) return problem;
      const studentWork = { ...problem.studentWork, [key]: value };
      const hasWork = Boolean(visibleMathWork(studentWork) || savedText(studentWork.workInk));
      return {
        ...problem,
        studentWork,
        progressStatus: hasWork ? "in_progress" : "not_started",
        reviewedAt: null,
        completedAt: null,
      };
    }));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (!window.navigator.onLine) {
      draftCoordinator.localOnly();
      return;
    }
    draftCoordinator.syncing();
    saveTimer.current = setTimeout(() => void flushAllProblems(), 500);
  }

  function previewProblems() {
    onMessage("Reading numbered problems...");
    startTransition(async () => {
      const result = await previewProblemsFromAssignmentSources({ assignmentId });
      if (!result.ok) return onMessage(result.error);
      setPreviewDrafts(result.problems);
      setPreviewRequiresConfirmation(result.requiresConfirmation);
      onMessage(`${result.problems.length} problems ready to confirm`);
    });
  }

  function updatePreviewProblem(draftId: string, text: string) {
    setPreviewDrafts((current) => current.map((problem) => problem.draftId === draftId ? { ...problem, text } : problem));
  }

  function removePreviewProblem(draftId: string) {
    setPreviewDrafts((current) => current.filter((problem) => problem.draftId !== draftId));
  }

  function confirmPreviewProblems() {
    const confirmed = previewDrafts
      .map((problem) => ({ text: problem.text.trim() }))
      .filter((problem) => problem.text.length > 0);
    if (confirmed.length === 0) {
      onMessage("Keep at least one confirmed problem.");
      return;
    }
    onMessage("Creating problem queue...");
    startTransition(async () => {
      const result = await confirmProblemQueueFromPreview({ assignmentId, problems: confirmed });
      if (!result.ok) return onMessage(result.error);
      const imported: Problem[] = result.problems.map((problem) => ({ ...problem, source: "student_confirmed_source", unitType: "problem", studentWork: {}, progressStatus: "not_started", reviewedAt: null, completedAt: null }));
      commitProblems((current) => [...current, ...imported]);
      setPreviewDrafts([]);
      setPreviewRequiresConfirmation(false);
      if (problems.length === 0 && imported.length > 0) {
        setActiveIndex(0);
        setAnswer("");
        setWork("");
        setWorkInk("");
      }
      onMessage(`${imported.length} problems imported`);
    });
  }

  function createProblem() {
    const problemText = newProblem.trim();
    if (!problemText) return;
    onMessage("Adding problem...");
    startTransition(async () => {
      const result = await addProblem({ assignmentId, problemText });
      if (!result.ok) return onMessage(result.error);
      const next: Problem = { id: result.id, problemNumber: result.problemNumber, problemText, source: "manual", unitType: "problem", studentWork: {}, progressStatus: "not_started", reviewedAt: null, completedAt: null };
      commitProblems((current) => [...current, next]);
      setNewProblem("");
      setActiveIndex(problems.length);
      setAnswer("");
      setWork("");
      setWorkInk("");
      onMessage("Problem added");
    });
  }

  function confirmActiveProblemText() {
    if (!active) return;
    if (!window.navigator.onLine) return onMessage("Connect to confirm this problem against its source.");
    const selected = active;
    onMessage("Confirming problem text...");
    startTransition(async () => {
      const result = await confirmAssignmentProblemText({ assignmentId, problemId: selected.id, expectedText: selected.problemText });
      if (!result.ok) return onMessage(result.error);
      commitProblems((current) => current.map((problem) => problem.id === selected.id ? { ...problem, source: "student_confirmed_source" } : problem));
      const prepared = await fetch("/api/learning/ingest", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assignmentId, sourceId: "assignment-problems", subject: learningSubject }),
      }).then((response) => response.ok).catch(() => false);
      onMessage(prepared ? "Problem text confirmed and ready for search" : "Problem text confirmed. Prepare assignment search again when available.");
    });
  }

  function clearActiveWork() {
    if (!work && !workInk && !answer) return;
    setClearUndo({ answer, work, workInk });
    if (clearUndoTimer.current) clearTimeout(clearUndoTimer.current);
    clearUndoTimer.current = setTimeout(() => setClearUndo(null), 10_000);
    setAnswer("");
    setWork("");
    setWorkInk("");
    queueProblemSave("answer", "");
    queueProblemSave("work", "");
    queueProblemSave("workInk", "");
  }

  function undoClearActiveWork() {
    if (!clearUndo) return;
    setAnswer(clearUndo.answer);
    setWork(clearUndo.work);
    setWorkInk(clearUndo.workInk);
    queueProblemSave("answer", clearUndo.answer);
    queueProblemSave("work", clearUndo.work);
    queueProblemSave("workInk", clearUndo.workInk);
    setClearUndo(null);
    if (clearUndoTimer.current) clearTimeout(clearUndoTimer.current);
  }

  async function recordProblemReview(reviewedSnapshot: Record<string, unknown>) {
    if (!active || !(await flushProblem(active.id))) return false;
    const result = await markProblemReviewed({ problemId: active.id, reviewedSnapshot });
    if (!result.ok) {
      onMessage(result.error);
      return false;
    }
    commitProblems((current) => current.map((problem) => problem.id === active.id
      ? { ...problem, progressStatus: result.progressStatus, reviewedAt: result.reviewedAt, completedAt: result.completedAt }
      : problem));
    return true;
  }

  async function completeActiveProblem() {
    if (!active || !(await flushProblem(active.id))) return;
    const result = await markProblemDone({ problemId: active.id });
    if (!result.ok) {
      onMessage(result.error);
      return;
    }
    commitProblems((current) => current.map((problem) => problem.id === active.id
      ? { ...problem, progressStatus: result.progressStatus, reviewedAt: result.reviewedAt, completedAt: result.completedAt }
      : problem));
    onMessage(`${unitNoun[0]?.toUpperCase() ?? "W"}${unitNoun.slice(1)} marked done`);
  }

  function reviewCurrentWork() {
    document.getElementById("ask-diana")?.focus();
    setReviewSignal((current) => current + 1);
  }

  const totalProblems = Math.max(problems.length, 1);

  function openAddProblem() {
    if (draftFocus || window.matchMedia?.("(max-width: 900px)").matches) setProblemSheetOpen(true);
    window.requestAnimationFrame(() => {
      const details = addProblemDetailsRef.current;
      if (!details) return;
      details.open = true;
      details.querySelector("summary")?.focus();
    });
  }
  const doneCount = problems.filter((problem) => problem.progressStatus === "done").length;
  const activeReviewed = Boolean(active?.reviewedAt);
  const activeDone = active?.progressStatus === "done";
  const showSubmissionReview = reviewingWork || (problems.length > 0 && doneCount === problems.length);
  const needsFirstProblem = Boolean(starterMathPrompt && active?.problemText === starterMathPrompt);

  function closeProblemSheet() {
    setProblemSheetOpen(false);
    problemToggleRef.current?.focus();
  }

  function unitLabel(problem: Problem): string {
    return savedText(problem.scaffold?.unitLabel) || `${unitNoun[0]?.toUpperCase() ?? "W"}${unitNoun.slice(1)} ${problem.problemNumber}`;
  }

  function problemStateLabel(problem: Problem, index: number) {
    if (problem.progressStatus === "done") return "Done";
    if (problem.reviewedAt) return "Reviewed";
    if (index === activeIndex) return "Current";
    if (problem.progressStatus === "in_progress") return "Working";
    return "Not started";
  }

  function problemStateIcon(problem: Problem, index: number) {
    if (problem.progressStatus === "done") return <Check size={14} aria-hidden="true" />;
    if (problem.reviewedAt) return <Eye size={14} aria-hidden="true" />;
    if (index === activeIndex) return <CircleDot size={14} aria-hidden="true" />;
    if (problem.progressStatus === "in_progress") return <PenLine size={14} aria-hidden="true" />;
    return <Circle size={14} aria-hidden="true" />;
  }

  return (
    <div className="sd-assignment-mode sd-assignment-mode--math">
      <div className="sd-assignment-math-room" data-draft-focus={draftFocus || undefined}>
        <div className={styles.compactTools}>
        <button
          ref={problemToggleRef}
          type="button"
          className="sd-assignment-problems-toggle"
          aria-expanded={problemSheetOpen}
          aria-controls="assignment-problem-rail"
          onClick={() => setProblemSheetOpen(true)}
        >
          <PanelLeft size={18} aria-hidden="true" /> {problems.length ? <span>{unitNoun[0]?.toUpperCase() ?? "W"}{unitNoun.slice(1)} {activeIndex + 1} of {problems.length}</span> : <span>{unitNounPlural}</span>}
        </button>
        <button
          ref={toolsToggleRef}
          type="button"
          className="sd-assignment-tools-toggle"
          aria-expanded={toolsOpen}
          aria-controls="assignment-utilities"
          onClick={() => setToolsOpen(true)}
        >
          <Settings2 size={18} aria-hidden="true" /> Assignment details
        </button>
        </div>
        <button type="button" className={styles.focusToggle} aria-pressed={draftFocus} onClick={() => setDraftFocus((value) => !value)}>
          <Maximize2 size={16} aria-hidden="true" /> Focus on draft
        </button>
        {problemSheetOpen ? <button type="button" className="sd-assignment-problem-sheet-scrim" aria-label={`Dismiss ${unitNounPlural}`} tabIndex={-1} onClick={closeProblemSheet} /> : null}
        <aside ref={problemPanelRef} id="assignment-problem-rail" className="sd-assignment-math-left" aria-label={`Assignment ${unitNounPlural}`} role={problemSheetOpen ? "dialog" : undefined} aria-modal={problemSheetOpen || undefined} data-open={problemSheetOpen || undefined}>
          <button ref={problemCloseRef} type="button" className="sd-assignment-problems-close" aria-label={`Close ${unitNounPlural}`} onClick={closeProblemSheet}><X size={20} aria-hidden="true" /></button>
          <div className="sd-assignment-math-left-heading">
            <h2>{unitNounPlural}</h2>
            <span>{doneCount} of {problems.length} done</span>
          </div>
          {problems.length > 0 ? (
            <nav aria-label={unitNounPlural} className="sd-assignment-problem-queue">
              {problems.map((problem, index) => (
                <button ref={(node) => { problemButtonRefs.current[index] = node; }} key={problem.id} type="button" data-active={index === activeIndex} aria-current={index === activeIndex ? "step" : undefined} tabIndex={index === activeIndex ? 0 : -1} onKeyDown={(event) => navigateProblemQueue(event, index)} onClick={() => {
                  void switchProblem(index).then((switched) => {
                    if (switched && problemSheetOpen) {
                      setProblemSheetOpen(false);
                      document.getElementById("current-problem")?.focus();
                    }
                  });
                }} className="sd-assignment-problem-tab">
                  <span className="sd-assignment-problem-tab-heading">
                    <span>{unitLabel(problem)}</span>
                    <em data-state={problem.progressStatus === "done" ? "done" : problem.reviewedAt ? "reviewed" : "other"}>
                      {problemStateIcon(problem, index)}
                      {problemStateLabel(problem, index)}
                    </em>
                  </span>
                  <small>{problem.problemText}</small>
                </button>
              ))}
            </nav>
          ) : null}
          <details ref={addProblemDetailsRef} className="sd-assignment-add-problem-panel">
            <summary>Add or import</summary>
            <button type="button" disabled={problemPending} onClick={previewProblems} className="sd-assignment-button sd-assignment-button--secondary">Review source {unitNounPlural}</button>
            <label className="sd-assignment-mode-field sd-assignment-add-problem">Add {unitNoun}
              <textarea value={newProblem} onChange={(event) => setNewProblem(event.target.value)} placeholder={`Paste the next ${unitNoun}`} rows={3} className="mt-2 block w-full resize-y border border-white/25 bg-white p-3 text-base text-slate-950" />
            </label>
            <button type="button" disabled={problemPending || !newProblem.trim()} onClick={createProblem} className="sd-assignment-button sd-assignment-button--primary"><Plus size={17} /> Add {unitNoun}</button>
          </details>
          {previewDrafts.length > 0 ? (
            <section className="sd-assignment-problem-preview" aria-label="Confirm imported problems">
              <div>
                <strong>Confirm {unitNounPlural}</strong>
                <p>{previewRequiresConfirmation ? `Check these extracted ${unitNounPlural} before Diana uses them.` : `Review the source ${unitNounPlural} before adding them.`}</p>
              </div>
              {previewDrafts.map((problem, index) => (
                <label key={problem.draftId} className="sd-assignment-preview-problem">
                  <span>{unitNoun[0]?.toUpperCase() ?? "W"}{unitNoun.slice(1)} {index + 1}{problem.sourceStatus === "partial" ? " - needs check" : ""}</span>
                  <textarea value={problem.text} onChange={(event) => updatePreviewProblem(problem.draftId, event.target.value)} rows={3} />
                  <button type="button" onClick={() => removePreviewProblem(problem.draftId)}>Remove</button>
                </label>
              ))}
              <div className="sd-assignment-preview-actions">
                <button type="button" disabled={problemPending} onClick={confirmPreviewProblems}>Add confirmed {unitNounPlural}</button>
                <button type="button" disabled={problemPending} onClick={() => setPreviewDrafts([])}>Cancel</button>
              </div>
            </section>
          ) : null}
        </aside>

        <section className="sd-assignment-math-main" aria-label="Homework workspace">
          {problems.length > 0 && active ? (
            <>
              <section id="current-problem" className="sd-assignment-problem-card" aria-label={`Current ${unitNoun}`} tabIndex={-1}>
                <div className={styles.promptHeader}>
                  <h2 className={`sd-assignment-mode-title ${styles.promptLabel}`} data-compact-duplicate={unitLabel(active) === `${unitNoun[0]?.toUpperCase() ?? "W"}${unitNoun.slice(1)} ${activeIndex + 1}` || undefined}>{unitLabel(active)} <span className={styles.problemPosition}>{activeIndex + 1} of {totalProblems}</span></h2>
                  <a href="#ask-diana" className={styles.helpLink} aria-label="Ask Diana for help" onClick={(event) => {
                    event.preventDefault();
                    const target = document.getElementById("assignment-diana-question") ?? document.getElementById("ask-diana");
                    target?.focus();
                    target?.scrollIntoView?.({ block: "center" });
                  }}><MessageCircle size={18} aria-hidden="true" /> Ask Diana</a>
                </div>
                <p className="sd-assignment-problem-text">{(needsFirstProblem || (hasTeacherPrompt && !collapseDirections)) && assignmentDirections ? assignmentDirections : active.problemText}</p>
                {hasTeacherPrompt && !collapseDirections ? <p className={styles.unitCue}>{active.problemText}</p> : null}
                {promptResources || fullDraft ? (
                  <div className={styles.promptActions}>
                    {promptResources}
                    {fullDraft ? <div className={styles.draftViewToggle}>
                      <button type="button" aria-pressed={fullDraftOpen} onClick={() => setFullDraftOpen((open) => !open)}>Full draft</button>
                    </div> : null}
                  </div>
                ) : null}
                {needsFirstProblem ? (
                  <button type="button" className={styles.promptAction} onClick={openAddProblem}>Add or import {unitNoun}</button>
                ) : active.unitType === "problem" && (active.source === "assignment_source" || active.source === "photo_scan") ? (
                  <div className="sd-assignment-source-confirmation">
                    <span>Check this wording against the assignment before Diana treats it as a confirmed source.</span>
                    <button type="button" disabled={problemPending} onClick={confirmActiveProblemText}>I checked the wording</button>
                  </div>
                ) : null}
              </section>
              <AssignmentReviewPanel
                assignmentId={assignmentId}
                problemId={active.id}
                template={template}
                unitNoun={unitNoun}
                aiMode={aiMode}
                mathReviewSignal={reviewSignal}
                reviewed={activeReviewed}
                done={activeDone}
                hasNextProblem={activeIndex < problems.length - 1}
                reviewSnapshot={active.studentWork}
                onReviewed={recordProblemReview}
                onMarkDone={() => void completeActiveProblem()}
                onNextProblem={() => void switchProblem(activeIndex + 1)}
                onReviewSubmission={onReviewSubmission}
                showSubmissionAction={false}
                starterQuestion={active.progressStatus === "not_started" && !work && !workInk ? (template === "math" ? starterQuestionForProblem(active.problemText) : `What is one small move you can make on this ${unitNoun}?`) : undefined}
                initialMessages={initialProblemMessages}
                onExampleSaved={onExampleSaved}
                fields={[
                { label: "Work unit", value: active.problemText },
                { label: "Student work", value: [work || answer, workInk ? "Handwritten work attached." : ""].filter(Boolean).join("\n") },
              ]}
              />
              {fullDraft && fullDraftOpen ? (
                <section id="assignment-work" className={styles.draftOverview} aria-label="Full draft" tabIndex={-1}>
                  <header><h2>Full draft</h2><span role="status">{assignmentDraftLabel(draftState) || (problems.some((problem) => visibleMathWork(problem.studentWork)) ? "Saved draft" : "")}</span></header>
                  <button type="button" className="sd-assignment-review-action" onClick={reviewCurrentWork} disabled={!work.trim() && !workInk}>Review this {unitNoun} with Diana</button>
                  {draftState === "retryable_error" ? <div role="alert"><span>{draftError}</span> <button type="button" onClick={() => void flushAllProblems()}>Retry save</button></div> : null}
                  {problems.map((problem, index) => (
                    <label key={problem.id}><span>{unitLabel(problem)}</span>
                      <textarea id={index === activeIndex ? "assignment-work-entry" : undefined} value={visibleMathWork(problem.studentWork)} rows={6}
                        onChange={(event) => {
                          const value = event.currentTarget.value;
                          if (problem.id === active.id) setWork(value);
                          queueProblemSave("work", value, problem.id);
                        }} />
                    </label>
                  ))}
                </section>
              ) : <MathWorkSurface
                key={active.id}
                assignmentId={assignmentId}
                problemId={active.id}
                work={work}
                workInk={workInk}
                onWorkChange={(value) => { setWork(value); queueProblemSave("work", value); }}
                onInkChange={(value) => { setWorkInk(value); queueProblemSave("workInk", value); }}
                onClear={clearActiveWork}
                onUndoClear={undoClearActiveWork}
                onReview={reviewCurrentWork}
                reviewed={activeReviewed}
                done={activeDone}
                clearUndoAvailable={Boolean(clearUndo)}
                saveState={draftState}
                saveError={draftError}
                onRetrySave={() => void flushAllProblems()}
                initialPreference={preferencesByProblem.get(active.id)}
                draftLabel={unitNoun === "problem" ? undefined : "Your draft"}
              />}
              <SavedDianaExamples blocks={artifactBlocks} problemId={active.id} />
              {showSubmissionReview ? (
                <section className={styles.submissionReview} aria-labelledby="workspace-submission-review">
                  <div>
                    <h2 id="workspace-submission-review">Before you hand it in</h2>
                    <p>Check what will be included. You’ll decide when to mark it submitted.</p>
                  </div>
                  <button type="button" className="sd-assignment-problem-submission" data-primary="true" disabled={workspacePending} onClick={onReviewSubmission}>
                    Review submission <ChevronRight size={17} aria-hidden="true" />
                  </button>
                </section>
              ) : null}
              {feedbackMessage ? <p className="sd-assignment-workspace-status-line" role="status">{feedbackMessage}</p> : null}
              {stemChecks}
              {primaryTools ? <section className="sd-assignment-primary-tool" aria-label={`Primary ${unitNoun} tool`}>{primaryTools}</section> : null}
            </>
          ) : (
            <section id="current-problem" className="sd-assignment-empty-state" aria-label="Assignment prompt" tabIndex={-1}>
              {assignmentDirections ? <p className="sd-assignment-problem-text">{assignmentDirections}</p> : null}
              {promptResources}
              <h2>Add the first {unitNoun}</h2>
              <p>Import from the assignment, or paste one {unitNoun}.</p>
              <button type="button" data-primary="true" onClick={openAddProblem}>Add or import {unitNoun}</button>
            </section>
          )}
        </section>

        {toolsOpen ? <button className="sd-assignment-tools-scrim" type="button" aria-label="Dismiss assignment tools" tabIndex={-1} onClick={() => { setToolsOpen(false); toolsToggleRef.current?.focus(); }} /> : null}
        <aside ref={toolsPanelRef} id="assignment-utilities" className="sd-assignment-math-right" aria-label="Assignment actions" role={toolsOpen ? "dialog" : undefined} aria-modal={toolsOpen || undefined} data-open={toolsOpen || undefined}>
          <button
            ref={toolsCloseRef}
            type="button"
            className="sd-assignment-tools-close"
            aria-label="Close assignment tools"
            onClick={() => {
              setToolsOpen(false);
              toolsToggleRef.current?.focus();
            }}
          >
            <X size={20} aria-hidden="true" />
          </button>
          {assignmentDetails}
          {optionalTools ? <details className="sd-assignment-math-action-card sd-assignment-tools-card"><summary>Tools <ChevronDown size={16} aria-hidden="true" /></summary><div>{optionalTools}</div></details> : null}
        </aside>
      </div>
    </div>
  );
}
