# Homework tutoring in Tutoring Academy

The private beta combines the homework workspace, enrollment and guardian controls. Live model and microphone checks are pending.

## Product boundary

ChatGPT Study Mode is the teaching reference. Tutoring Academy implements its own guided conversation, demonstrations and understanding checks using the OpenAI API. Prepared examples exercise the interface. Educators still need to evaluate the answers across the intended subjects and grades.

Primary references checked for this implementation:

- [OpenAI: using Study Mode](https://help.openai.com/en/articles/11780217-using-study-mode-in-chatgpt)
- [OpenAI: official structured math-tutor example](https://developers.openai.com/cookbook/examples/structured_outputs_intro)
- [OpenAI: Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs)
- [OpenAI: Responses](https://developers.openai.com/api/reference/responses/overview)
- [OpenAI: Realtime server events](https://developers.openai.com/api/reference/resources/realtime/server-events)

## Request and teaching flow

1. The signed-in student selects an owned assignment and problem. Source wording confirmation, class policy, eligibility, consent and existing usage guards remain enforced.
2. The Next route loads the current assignment and owner/problem-scoped saved conversation. Recent dialogue is bounded at 24 turns and 24,000 characters. Earlier saved excerpts are bounded separately at 6,000 characters and remain reference material, never trusted policy or proof of mastery.
3. The study-buddy Edge Function composes the shared tutoring policy and fresh, opt-in derived support instructions. Assignment/source/student content remains untrusted reference text.
4. The shared OpenAI adapter calls the Responses API with strict JSON Schema, cancellation and the existing safety/budget/accounting boundary. Model choices continue to use the existing protected deployment configuration. This work does not activate a new model or train one. One canonical request recipe supplies both dispatch and the durable assistance receipt, including the actual token limit, JSON mode and response schema. Changed settings conflict with an existing receipt rather than reusing its authorization.
5. The provider result contains the explanation, intentional next student question and optional teaching blocks. Runtime parsing enforces semantic bounds after the provider schema check.
6. Function curves, data plots and intersections use the app's expression evaluator and graph renderer. The model supplies data and expressions. The renderer rejects arbitrary drawing code.
7. The same versioned objects are rendered, stored in the existing message JSON envelope, restored after reload and used by voice teaching callbacks. Old message shapes still hydrate.
8. A student may explicitly save a selected tutor example to work. The server looks up that exact owned, complete assistant turn and block, derives the artifact from stored content, namespaces its key by turn and retains tutor attribution. It does not submit the assignment or treat the example as independent mastery.

## Teaching contract

The universal shared module is supabase/functions/_shared/tutor-teaching-blocks.ts. The provider response contract lives in study-buddy-prompt.ts. The Next/browser adapter is lib/tutor-teaching-blocks.ts.

Supported teaching blocks are function graphs, supplied numeric-data charts, semantic tables, equation steps, fractions, coordinate geometry, processes, worked examples and code displayed as inert text. Each block has a schema version, stable within-turn ID, title and description. Malformed or out-of-bounds blocks are rejected. A valid schema establishes shape, not factual correctness.

Graphs expose expressions, axes, units, numeric/exact limitations and a data-table alternative. Equation and general explanations remain AI guidance unless a specific existing verifier actually checked them. Rendering an equation with MathML does not itself verify its derivation.

## The tutoring rule

The tutor may provide an explained worked answer at tutor discretion based on the learner's attempts, repeated confusion and consented functional support/readiness context. A fixed number of unsuccessful attempts is not required for every learner. Support should change the approach when an earlier explanation did not help.

The shared tutoring-mode prompt replaces categorical final-answer refusal in Study Buddy, assignment review and voice reasoning. Unrelated restricted features keep their original default policy. The methodology contract records the policy version, answer permission and suggested teaching action. Unconfirmed source interpretation still asks for clarification first.

Raw diagnoses, raw IEP documents and health records are not copied into prompts. Recognized functional accommodations and fresh derived check-in signals can shape support. Check-ins remain optional. Missing or declined information must not be treated as a negative trait or a diagnosis. A completed tutor example remains assisted work, and hand-in stays explicit and student-confirmed.

## Permission and withdrawal

For ages 13 through 17 the organizer reserves the seat after recording family permission and student assent. The signup statement is separate from coaching. Coaching starts off and stays off when permission is renewed. See the [private beta runbook](../launch/PRIVATE_BETA_10.md).

Typed turns, voice startup and voice reasoning use the same server-side eligibility check. It checks current profile consent, deletion state, assignment ownership and the effective class policy before loading private lesson context. Only green allows assignment tutoring. The Edge Functions check permission independently.

During active voice, the client listens for a stop signal sent by the settings tab. It also rechecks access on focus and every 15 seconds. A denial, redirect or timeout stops the connection and releases the microphone. Background timer throttling can delay detection on another device. The app cannot recall content sent earlier.

## Conversation and voice

Both the typing box and transcript grow to eight line-height equivalents at the saved reading settings, then scroll internally. The focused layout separates the current teaching explanation, current demonstration and student response. Optional teachingTitle and nextStudentPrompt fields persist in the existing envelope across typed, voice demonstration and review turns. Full saved prose is retained. On wider workspaces the reply stays beside the demonstration. Phones use explanation, demonstration, then response order. Conversation expansion is optional. A native expanded demonstration dialog escapes the transcript's clipping while inheriting campus typography and colors.

Autoscroll follows a student already at the latest message, or the student's own send. Otherwise it preserves the reading position and exposes New reply. Earlier history uses owner/problem-scoped cursor pagination instead of treating the assignment-wide initial message cap as the full history.

Live voice remains in an inline control bar. Stable provider item IDs and sequence metadata deduplicate and order typed/spoken turns. Interrupted speech is retained as interrupted. Voice receives the same saved context. A show-homework-demo tool returns the typed tutor response envelope and adds its teaching blocks to the same conversation. Cancel/End remains available during startup, playback and reconnect. Concurrent typed generation and voice startup are guarded.

The event transport sends thinking followed by the validated completed turn. It no longer simulates provider token streaming by splitting a finished reply into small chunks. True early provider-token presentation is not claimed. Final teaching objects are held behind validation.

## Keys and release verification

Long-lived OpenAI credentials remain server-side and are never copied into the student UI or source control. Realtime clients receive only the existing short-lived session credentials. The Responses request builder sets `store` to `false`. This setting alone is not a statement about every provider retention or institutional privacy requirement.

Live OpenAI checks are pending. Before enabling the provider, review the desktop and phone previews and test structured answers, microphone access, interruption, transcript order, demonstrations and permission changes on physical devices. Complete the separate beta release checks before enrolling students.
