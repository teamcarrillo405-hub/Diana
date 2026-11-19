# Diana student and tutor conversation audit

This is the pre-implementation audit snapshot. See [the implementation and preview review](C:/Users/glcar/Diana/docs/design/tutor-conversation-preview-2026-11-19.md) for the changes made afterward and their verification boundaries.

Date: 2026-11-19
Checkout: C:/Users/glcar/Diana
Branch: codex/homework-diana-access
Base commit: 2382cb0ae93a3de72c4d259d9c27176141c1b42c

## Decision

The student/tutor conversation is not yet complete as Diana's main teaching feature. Existing saving, assignment ownership, safety gates and bounded math/graph tools are useful foundations. The missing piece is a consistent conversation and demonstration system that connects those capabilities to real tutor responses, voice and saved history.

The user confirmed that BOTH the message composer and conversation transcript should grow to eight readable lines and then scroll. That exact behavior is not implemented today. This audit specifies the target; it does not claim to have changed it.

Diana can write explanations and show selected aligned algebra examples. Students can create actual graphs using separate native tools. The normal Ask Diana provider response currently cannot carry a generated chart through its parser into the conversation. A generic graph-looking illustration is not a plotted function.

## Scope and evidence

Three independent reviews covered AI/backend engineering, conversation UX/accessibility, and demonstrations/graphing. The AI engineering appendix is [tutor-ai-engineering-2026-11-19.md](C:/Users/glcar/Diana/docs/audits/tutor-ai-engineering-2026-11-19.md).

Current authenticated local homework was inspected at localhost:3016, on the synthetic Tigard review account. The previous local change placing Ask Diana before the work pad remains intact. No real student health data or owner credentials were used.

- Browser checks: current composer at empty, eight explicit lines, and twelve explicit lines; internal overflow; desktop and 390 x 844 phone; clearing the test input and restoring normal viewport.
- Eight-line composer: 214px measured outer height. Twelve-line composer: 220px outer height, 218px client height and 310px scroll height. Both desktop and phone scroll internally at the cap. At the sampled desktop size, the transcript's independent maximum was about 389px, with overflow-y:auto. These measurements establish approximate composer behavior, not the requested exact shared line rule.
- Nine focused suites passed, 90 tests total: assignment-review-panel, assignment-realtime-tutor, assignment-review, system-prompts, tutor-response-evidence, study-buddy route, stream route, assignment context and study-buddy assistance.
- A local executable parser probe supplied otherwise valid tutor JSON containing visualAid and chart. Result: usedFallback:false, keepsVisualAid:false, keepsChart:false. The visual fields are deterministically discarded.
- Source inspection confirmed the findings below. Runtime-only claims are explicitly limited to the browser checks above. No real-provider generation, microphone session, production settings inspection or learning-outcome experiment was performed.
- This audit adds documentation only. It does not deploy, merge, change tutoring logic, or change the six existing uncommitted UI files.

Browser artifacts: [desktop](C:/Users/glcar/Diana/.tmp/tutor-audit-2026-11-19/conversation-desktop.jpg), [phone](C:/Users/glcar/Diana/.tmp/tutor-audit-2026-11-19/conversation-phone.jpg), [measurements](C:/Users/glcar/Diana/.tmp/tutor-audit-2026-11-19/measurements.json). These are local audit evidence, not proposed design previews.

## What works and what is incomplete

| Capability | Current state | Practical limit |
| --- | --- | --- |
| Ask before doing work | Available | Existing review-of-work action separately requires work, as expected. |
| Written conversation | Available and problem-scoped | Normal prose is a plain paragraph; richer instructional structures are limited. |
| Eight-line typing box | Approximately available | Fixed pixel bounds, input-event sizing and fixed typography make it inexact. |
| Eight-line conversation panel | Missing | Uses a viewport/pixel cap, not eight lines. |
| Scroll earlier messages | Partially available | Autoscroll can interrupt reading; older messages eventually exceed the shared loading cap. |
| Aligned math demonstration | Narrowly available | Local integer linear-equation examples and structured equation rows, not arbitrary verified derivations. |
| Tutor-generated charts in normal chat | Not connected | Actual provider schema discards visual/chart fields. |
| Actual graphing and intersections | Available in separate native tools | Requires tool interaction; not generated through a shared tutor teaching block. |
| Graph from photo | Guided tool available | Student calibration and scale confirmation; not general autonomous graph vision. |
| Physics/chemistry/calculus checks | Bounded tools available | Supported polynomial, motion-data, balancing and concentration cases, not universal subject verification. |
| Voice tutoring | Separate audio session | No unified readable, persisted voice/text transcript or demonstration timeline. |
| Tutor answer at appropriate discretion | Conflicting implementation | Active system prompts still prohibit final answers despite adaptive-help fields. |
| IEP/check-in adaptation | Partial and opt-in | Derived supports and pacing; not raw IEP understanding or health-driven answer permission. |
| Any subject, any grade | Not established | Grade normalization 6-16, under-13 eligibility restrictions, incomplete subject verification and outcome evidence. |

## Findings in priority order

### F01. P1: The approved answer-discretion rule conflicts with active instructions

The system prompt categorically refuses give-the-answer requests; live voice independently forbids final answers. The adaptive-help methodology still describes the highest support as leaving the final answer to the student. A stopBeforeAnswer:false flag does not override those instructions.

Evidence: [shared prompts](C:/Users/glcar/Diana/supabase/functions/_shared/system-prompts.ts:33), [study-buddy composition](C:/Users/glcar/Diana/supabase/functions/study-buddy/index.ts:124), [voice instructions](C:/Users/glcar/Diana/supabase/functions/assignment-realtime/index.ts:22), [support methodology](C:/Users/glcar/Diana/lib/assignment-help/methodology.ts:628).

Required change: one versioned server-owned teaching policy for text, review and voice. It must permit an explained worked answer when appropriate to attempts, persistent confusion, functional accommodations and current readiness, while respecting class policy and keeping hand-in student-confirmed. Include a brief explanation and a follow-up understanding opportunity. Do not force a fixed number of unsuccessful attempts on every learner.

### F02. P1: The main response path cannot deliver tutor-generated charts

The Edge prompt/type/parser preserve only title, main, reason, steps and anchor. The UI reads visualAid, but normal provider output loses it upstream. The executable parser probe reproduced this loss without a network call.

Evidence: [prompt and parser](C:/Users/glcar/Diana/supabase/functions/_shared/study-buddy-prompt.ts:35), [parser reconstruction](C:/Users/glcar/Diana/supabase/functions/_shared/study-buddy-prompt.ts:114), [UI consumer](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:824).

Required change: one shared versioned teaching-block schema, validated from provider output through stream, storage, hydration, display and optional export. Testing only a mocked visual event is insufficient.

### F03. P1: Most current visual aids are generic illustrations

The coordinate-plane visual is empty axes, table is a drawn grid, geometry is a fixed triangle, and fraction bars are fixed rectangles. They do not encode the requested function, measurements, values or fraction. They can illustrate a category, but cannot demonstrate the student's specific data.

Evidence: [visual types](C:/Users/glcar/Diana/lib/assignment-review.ts:8), [hardcoded SVGs](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:398).

Required change: use safe, data-bound specifications. Reuse [plot renderer](C:/Users/glcar/Diana/components/assignment-plot-preview.tsx:10), [canonical plots](C:/Users/glcar/Diana/lib/specialist-artifacts/assignment-plots.ts:161) and [bounded expression engine](C:/Users/glcar/Diana/lib/native-tools/graphing.ts:22). Deterministic code should calculate coordinates and render figures. Do not execute model-authored JavaScript or accept arbitrary HTML/SVG.

### F04. P1: Voice tutoring does not preserve a visible shared lesson

Voice has no persisted transcript callbacks to the regular chat, receives no typed conversation history, and cannot emit a synchronized graph or demonstration. Its full-screen opaque overlay hides the prompt and work. Startup/reconnection also lacks a visible Cancel/End control until active; modal keyboard/focus behavior is incomplete.

Evidence: [session input](C:/Users/glcar/Diana/components/assignment-realtime-tutor.tsx:110), [event handling](C:/Users/glcar/Diana/components/assignment-realtime-tutor.tsx:188), [voice overlay](C:/Users/glcar/Diana/components/assignment-realtime-tutor.tsx:353), [conditional End](C:/Users/glcar/Diana/components/assignment-realtime-tutor.tsx:362), [overlay styling](C:/Users/glcar/Diana/components/student-shell/workspace.module.css:620).

Required change: voice uses the same turn IDs, saved transcript and teaching surface as typing. Provide a visible listening/speaking bar, captions and always-available Stop/End. Keep the assignment and demonstration in view.

### F05. P2: Both eight-line contracts need explicit implementation

The composer resizes on input to a fixed 76-220px. The transcript independently caps at clamp(210px,44svh,390px). Neither is tied to eight lines at the student's reading settings. State changes such as dictation, prompts or clearing can also bypass input-event resizing.

Evidence: [resize code](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:630), [transcript and composer CSS](C:/Users/glcar/Diana/components/student-shell/workspace.module.css:322).

Required change: define eight text-line equivalents using current computed line height plus padding. Recalculate on value, width, font, spacing and viewport changes. Both regions grow naturally to their cap and scroll internally afterward. Eight lines limit viewport height, not message length or retained history. Rich demonstrations have a readable summary and an expanded view; they must not become tiny clipped figures.

### F06. P2: Autoscroll can take control away from the student

The current effect jumps to the bottom when message count or phase changes, without checking whether the student is reading earlier content. It also misses text growth during the same streaming phase and changes to equal-length threads.

Evidence: [scroll effect](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:952).

Required change: follow only when already near the bottom, or immediately after the student's own send. Preserve position otherwise and display a keyboard-accessible New reply control. Restore position per problem. Support new streamed content and teaching-block layout changes without forced focus movement.

### F07. P2: Enter submission can bypass disabled Send

The key handler calls form.requestSubmit(), while submitMathQuestion lacks the busy/uploading checks applied to the button. A second request can abort the previous one. This is source-confirmed control-flow risk; it was not reproduced against a paid provider.

Evidence: [Enter handler](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:636), [submit handler](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:864), [previous controller abort](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:768), [button guard](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:1074).

Required change: enforce readiness, upload and in-flight guards inside the submit handler. Add an explicit Stop response control. Retain a deliberate Shift+Enter/newline behavior and test composition/IME input.

### F08. P2: Visible conversation and tutor memory diverge

The model sees only the last ten messages, each clipped to 1,000 characters. There is no durable instructional summary. Separately, the workspace loads only the newest 500 messages across the entire assignment, without older-message pagination. Older problem conversations can become unavailable on refresh even though records remain stored.

Evidence: [client history](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:795), [server normalization](C:/Users/glcar/Diana/app/api/diana/study-buddy/route.ts:72), [Edge normalization](C:/Users/glcar/Diana/supabase/functions/study-buddy/index.ts:56), [page load limit](C:/Users/glcar/Diana/app/(app)/assignments/[id]/workspace/page.tsx:131).

Required change: per-problem cursor pagination plus a bounded owner-scoped lesson summary recording confirmed facts, misconception, strategies tried, active example and next goal. Canonical context should be loaded server-side and remain separate from untrusted source/student text.

### F09. P2: The displayed reply can lose its final understanding question

The response prompt allows one to three steps and places the final student question last, but the display uses main plus steps[0]. Steps two and three, reason and anchor are omitted by this text formatter. A teaching sequence is silently reduced.

Evidence: [response formatter](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:286), [stream formatter](C:/Users/glcar/Diana/app/api/diana/study-buddy/stream/route.ts:17), [prompt](C:/Users/glcar/Diana/supabase/functions/_shared/study-buddy-prompt.ts:48).

Required change: a first-class nextStudentPrompt field and explicitly rendered teaching steps. Keep the initial reply short, but make additional explanation available intentionally rather than dropping it.

### F10. P2: Tutor text bypasses some reading preferences

The work/prompt use saved reading variables. Chat prose and composer hardcode font size/line height and force a font rather than consistently using those variables. The chat is not covered by the corresponding reading-view surface rules.

Evidence: [reading variables](C:/Users/glcar/Diana/components/student-shell/workspace.module.css:8), [chat typography](C:/Users/glcar/Diana/components/student-shell/workspace.module.css:326), [composer typography](C:/Users/glcar/Diana/components/student-shell/workspace.module.css:330), [reading surface](C:/Users/glcar/Diana/app/campus-accessibility.css:50).

Required change: apply saved font, size, line/letter/word spacing to the actual tutoring conversation, input and textual descriptions of demonstrations. Recalculate the eight-line caps afterward. Keep athletic display typography for short navigation/headings; use readable body text for lessons.

### F11. P2: Streaming is buffered and cancellation does not propagate end to end

The stream route waits for a complete buffered response, then emits chunks in a loop. This does not reduce time to the first meaningful provider output. The constructed downstream request does not carry the original abort signal.

Evidence: [buffered call](C:/Users/glcar/Diana/app/api/diana/study-buddy/stream/route.ts:48), [chunk emission](C:/Users/glcar/Diana/app/api/diana/study-buddy/stream/route.ts:96).

Required change: measure current latency first. Use honest progress states, then add provider/event streaming with an explicit distinction between unverified text in progress and final validated teaching blocks. Propagate cancellation and guard persistence against late completion.

### F12. P2: Trust metadata and visual validation need durable contracts

Evidence and provider-limit metadata are visible in live messages but absent from persisted message input. They are not restored on reload. Visual persistence accepts a generic record and hydration checks only part of its shape; malformed equation rows can reach rendering.

Evidence: [message schema](C:/Users/glcar/Diana/app/(app)/assignments/[id]/workspace-state-actions.ts:24), [saved payload](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:169), [visual hydration](C:/Users/glcar/Diana/components/assignment-review-panel.tsx:212).

Required change: shared discriminated schemas and versioned evidence on each teaching block/turn. Validate at server, storage boundary and hydration. Distinguish an AI explanation, a source-grounded statement and a deterministic tool-checked calculation; preserve that distinction after reload/offline recovery.

### F13. P2: A tutor example has no explicit path into student work

Saved chat visual aids are separate from artifact_blocks and the problem work used by hand-in preparation. A chat graph does not automatically become a graph in the PDF. Automatically doing so would also confuse tutor assistance with student authorship.

Evidence: [message persistence](C:/Users/glcar/Diana/app/(app)/assignments/[id]/workspace-state-actions.ts:122), [submission sources](C:/Users/glcar/Diana/lib/assignment-submission-server.ts:304).

Required change: explicit Save to notes or Use as a starting point, preserving tutor attribution, verification, original data and student confirmation. The same canonical graph object should power conversation, work and an approved PDF insertion.

### F14. P2: Personalization is useful but narrower than the requested golden rule

With opt-in, seven recognized accommodations become instructional guidance. Recent rough/meh mood can request gentler pacing; fresh food/water/break needs can suggest an optional pause. The kernel reads derived readiness and attempts, but attempt/confusion evidence determines help level. Accommodations and health do not currently authorize a worked answer. Raw diagnoses, raw IEP text and wellness records are intentionally excluded from the model prompt.

Evidence: [derived support context](C:/Users/glcar/Diana/supabase/functions/_shared/student-support-context.ts:10), [fresh support reads](C:/Users/glcar/Diana/lib/assignment-help/server-understanding.ts:373), [help level](C:/Users/glcar/Diana/lib/assignment-help/methodology.ts:440).

Required change: keep the privacy boundary. Build a consented functional support plan with provenance and freshness, then use it in the shared teaching-action decision. Check-ins are optional signals, not diagnoses or proof that food caused academic performance. Explain a support change briefly without exposing sensitive details or labeling the student.

### F15. P2: Best-in-class teaching quality has not been established

Existing engineering fixtures and policy tests are useful, but they are not a current multi-turn educator-reviewed benchmark of explanations, diagrams, misconceptions or learning. Grade routing supports 6-16 and under-13 accounts are blocked. More model breadth does not establish reliable tutoring for every subject or grade.

Evidence: [authored corpus](C:/Users/glcar/Diana/lib/learning-engine/evaluation-corpus.ts:3), [evaluation disclosures](C:/Users/glcar/Diana/scripts/learning/evaluate.ts:37), [age boundary](C:/Users/glcar/Diana/supabase/functions/_shared/student-auth.ts:199), [existing teaching-method limits](C:/Users/glcar/Diana/docs/architecture/diana-teaching-method.md:1).

Required change: declare supported learning bands and verification limits. Maintain a held-out multi-turn evaluation bank and expert review. Measure independent understanding separately from assignment completion.

## Recommended student experience

Keep the Tigard colors, brush accents, athletic menu type and bright recognizable campus scenes. The lesson itself should have calm opaque panels, readable text, strong focus indicators and clear written demonstrations. Additional background generation will not repair the missing tutoring connections.

Desktop: prompt, conversation and student work form one learning workspace. A teaching area can sit beside the conversation when space permits and expand without navigating away. Phone: stack the same objects, retain the composer within reach and allow a full teaching view with a clear return to the conversation. Voice uses this same layout instead of covering it with an orb.

Both eight-line regions:

1. Measure eight lines using the student's actual font and spacing plus padding. Composer may start at two lines; transcript grows with content. Cap each independently at eight text-line equivalents.
2. Allow vertical internal scrolling after the cap. Never truncate the stored message or replace previous messages with a summary in the visible history.
3. Expose an Expand conversation control. Preserve scroll position when reading back and show New reply instead of forcing the bottom.
4. Keep a chart preview legible with an expanded teaching view and text/data equivalent. Eight lines is not a requirement to squeeze a figure into eight lines of text.
5. Respect the phone keyboard and safe area. Do not let page, conversation and input scrolling trap touch or keyboard users.
6. Announce completed new messages/status changes without reading every streamed token repeatedly. Use an accessible sequential-log approach and verify with assistive technology.

Use a small set of helpful actions: Explain another way, Show me, Smaller step, and Check my understanding. Actions should change the teaching approach, not simply regenerate the same sentence. An explained answer can be a legitimate support action under the shared policy; it remains separate from student-authored hand-in.

## Recommended technical design

A single TutorTurn should contain stable turn/thread IDs, conversational explanation, an explicit next student question, optional validated teaching blocks, verification/source metadata, support-action rationale, completion state and timestamps. Text, voice and saved history consume the same objects.

Teaching block families to build incrementally:

- Aligned equation steps with named operations and checked results.
- Function plots and supplied-data charts, with axes, units, domain, labels, exact/numerical disclosure and semantic value tables.
- Constrained geometry, fraction and physics diagrams with actual quantities and labels.
- Structured writing examples, comparisons, timelines and code examples with safe semantic rendering.
- Annotated source images bound to the confirmed source and selected region.

Reuse deterministic graph/STEM tools rather than asking the model to draw accurate math pixels. Apply schema, size and finite-value limits; prevent arbitrary executable content. Keep source retrieval, confirmed problem state, policy/consent, budget and authorship boundaries. Store the exact validated teaching object that was displayed.

A server-owned lesson summary should retain the confirmed task, current misconception, successful/unsuccessful strategies, active demonstration and next instructional goal. It must remain problem-scoped, update with explicit provenance and avoid treating assisted completion as mastery. Raw student text and sources remain untrusted input.

## Research and how it changes the recommendation

These are design inputs, not evidence that Diana itself improves learning.

1. The IES practice guide recommends alternating worked examples with practice, combining graphics with explanations, and asking explanatory questions. Diana should demonstrate a step, connect its visual meaning to words, and offer the learner a next move. [IES / What Works Clearinghouse](https://ies.ed.gov/ncee/WWC/PracticeGuide/1).
2. A randomized study in high-school mathematics found that unrestricted answer-oriented GPT use could improve assisted work while reducing later unassisted performance; a more structured tutor mitigated the harm. This supports measuring independent understanding separately from completed work. It does not establish that a worked answer must always be forbidden or that one study determines every IEP support decision. [Bastani et al., primary author manuscript](https://hamsabastani.github.io/education_llm.pdf), [published study](https://doi.org/10.1073/pnas.2422633122).
3. A randomized college physics study reported benefits from a deliberately designed AI tutor compared with its active-learning condition. Its setting and intervention do not establish universal effectiveness across subjects or ages. The useful direction is a coherent instructional design evaluated in its real setting. [Kestin et al., Scientific Reports, 2025](https://doi.org/10.1038/s41598-025-97652-6).
4. CAST UDL 3.0 supports multiple ways to perceive and express information, graduated supports, and customizable presentation. Apply reading preferences to conversation, diagrams and input; offer text/data equivalents and learner choice. [CAST guidelines](https://udlguidelines.cast.org/).
5. W3C documents a sequential log pattern for chat announcements and reflow expectations at narrow equivalent widths. Use those techniques as part of accessibility verification; using a role alone does not prove conformance. [Chat log technique](https://www.w3.org/WAI/WCAG22/Techniques/aria/ARIA23), [Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html).
6. Current AI engineering guidance combines code checks, calibrated model grading and human evaluation, with complete interaction traces and actual outcomes. Diana needs multi-turn lesson evaluations and real rendered/tool results, not only response-format tests or a model grading itself. [Anthropic engineering, January 2026](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).

My engineering recommendation from this evidence: prefer a short explanation, a useful demonstration, and one explicit learner move. Adapt the level of support and show a worked answer when justified by the shared policy. Offer a fresh related task afterward where appropriate. Avoid endless hints, long lectures, repetitive questions and unverified diagrams.

## Implementation order and completion gates

| Stage | Deliverable | Required proof |
| --- | --- | --- |
| 1. Conversation foundation | Exact eight-line behavior in both regions, reading preferences, scroll ownership, send guards, Stop, safe structured prose, older-message pagination | Real desktop/phone 1/8/9/20-line checks; read-back during reply; IME; dictation/programmatic value changes; 320px reflow; font/spacing variants; no message loss after refresh |
| 2. Shared teaching contract | Versioned TutorTurn and teaching blocks through provider, streaming, storage and UI; evidence preserved | Actual provider-schema fixture survives every boundary; malformed/oversized content rejected; replay produces identical demonstration; nextStudentPrompt remains visible |
| 3. Golden-rule adaptation | Shared text/review/voice teaching policy and consented derived support plan | Same learner scenario chooses consistent permitted support across all paths; worked answer is available when justified; class policy/age/consent remain enforced; no automatic submission |
| 4. Demonstration engine | Reuse graphs/STEM tools; add checked tables/equations and constrained diagrams; explicit save-to-notes/work | Plot/data/labels agree; unsupported cases disclosed; accessible alternatives; student-confirmed saved graph and hand-in PDF match |
| 5. Unified voice | Saved captions/transcripts and teaching blocks, shared context, visible work, cancel/reconnect | Start/cancel/end at every phase; interrupt naturally; voice show-me produces a visible saved block; switch to typing and reload without losing the lesson |
| 6. Teaching-quality gate | Multi-turn benchmark, educator review and measured latency/reliability | Held-out families, repeat trials, adjudicated correctness and pedagogy, per-subject limits, fresh-task/transfer measures; no broad quality claim from unit-test counts |

Stages can overlap after their shared contracts are fixed. Avoid three parallel tutoring implementations with separate policies. Complete local desktop/phone previews and review before production publication.

## Evaluation cases to include

- Algebra with repeated misconception, alternate valid method, and an accommodation requiring a worked answer.
- Calculus plot with derivative/tangent and an unsupported expression requiring honest limits.
- Physics motion dataset with units and meaningful graph scales; a force diagram with actual values.
- Chemistry balancing/molarity and an unsupported chemistry explanation without a false tool-checked claim.
- Writing an outline/paragraph with evidence, revision and preserved student authorship.
- Economics supplied dataset into chart/table plus a verbal interpretation.
- Legal/history source comparison with actual citations and an explicit uncertain/unanswerable case.
- Long lesson exceeding ten turns and assignment history exceeding 500 stored messages, then reload an earlier problem.
- Photo ambiguity and student-confirmed transcription/calibration; no invented axes or unreadable labels.
- Optional check-in missing, declined, stale or freshly changed; support personalization revoked mid-session.
- Switching between typing, dictation and live voice; stop/retry during connection or response; offline message replay.
- Reading earlier messages while new content arrives; eight-line limits under large type and loose spacing.
- Malformed/partial structured output, provider timeout, budget pause and duplicate Enter.
- Tutor example saved intentionally to work and present with accurate attribution in a hand-in PDF.

Use deterministic checks for numbers, units, graph values, schema, policy and persistence. Use educator judgment for clarity, diagnosis of misconceptions, appropriate support, grade suitability and usefulness. Calibrate any automated judge against those reviews. Record regressions and uncertainty rather than compressing all subjects into one success percentage.

## What this audit does not certify

No claim of universal subject/grade coverage, current production provider quality, full live voice behavior, all-history performance, screen-reader conformance, delayed learning improvement or real-student outcomes is made. These need the explicit evaluation gates above. The active local UI remains available for review; this audit did not put new changes live.
