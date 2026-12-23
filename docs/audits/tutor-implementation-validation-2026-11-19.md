# Tutor implementation validation

Date: November 19, 2026. Branch: codex/homework-diana-access.

## Release state

Local implementation and review previews only. No main merge, production deployment, Edge Function deployment, paid OpenAI call or microphone session was performed. The user explicitly asked to keep live API checks pending. The existing local full app is available at http://localhost:3016; its synthetic examples are not model-quality evidence.

## Engineering checks

| Check | Result and limit |
| --- | --- |
| TypeScript | Passed after the tutoring integration. |
| ESLint | Passed with zero warnings across 62 changed TypeScript source/test files. |
| Production build | Passed, including final cached build after the saved-example workspace change. Next compiled, type-checked and generated 140 static pages. |
| Function trace gate | Passed on the final build: 185 routes, maximum 39,706,685 bytes, no failures. |
| Tone audit | Passed: zero blocking findings; 85 existing advisory wording warnings across the application. |
| Secret scan | Passed: 5,043 releasable source files plus 773 Git commits; no leaks found. The scan was repeated on the final corrected source before the local commit. |
| Diff whitespace | Passed. |
| Full regression | The full pass completed: 688 suites passed; five suites exposed eight regressions and one related unhandled fixture error. All five affected suites passed on corrective reruns: 165 tests, zero failures or unhandled errors. See the result details below. |

Focused checks independently passed for the shared policy and server context (7 suites, 107 tests), teaching contracts/rendering/math, mocked OpenAI schema/cancellation forwarding, voice transcripts/cancellation (17 component tests), conversation/history/adoption (32 tests in the final two-file run), saved-example refresh and per-problem visibility, and PDF rendering (5 tests). These runs overlap earlier checks and should not be added together as a unique test count. The Edge adapter used a local Deno-compatible test shim because Deno is not installed; it made mocked calls only.

## Regression corrections

The full run covered 693 suites and 5,519 tests: 5,507 passed, eight failed, four skipped; duration 1,581 seconds. It was not repeated wholesale after the fixes. The exact five failing suites were rerun and passed all 165 tests, including five added cases.

The actual request-receipt defect was a stale 800-token recipe that omitted the new structured schema while dispatch used 2,600 tokens. A shared canonical provider recipe now binds dispatch and receipt to the same token limit, JSON flag and schema. Receipt input is version 2, while the existing owner/operation namespace stays stable so replay conflicts remain detectable. New tests reject reusing a receipt after any of those settings change.

Other corrections completed missing kernel data in three test fixtures, compared cancellation signals by their semantic state rather than object identity, restored serialization through the canonical Responses builder, and updated only the current prompt-contract system hash for the approved golden rule. No authorization assertion was removed. Historical request fixtures, 18 default prompt hashes, model defaults and store:false remain intact.

Corrective logs: [backend boundary tests](C:/Users/glcar/Diana/.tmp/tutor-preview/backend-regression-fixes-verified.log), [canonical request and prompt tests](C:/Users/glcar/Diana/.tmp/tutor-preview/recipe-regression-fixes.log). The source-only provider tests additionally check strict-schema multipart/privacy behavior and untrusted lesson-memory labeling.

## Rendered desktop and phone evidence

The actual authenticated local app was inspected on the marked synthetic Tigard review account. No real student IEP, wellness record, or owner password was used in these fixtures.

- The composer grows from 74px at one line to 222px at eight lines. A ninth line scrolls at the 222.375px cap. At the sampled reading preference, the line height is 24.8px.
- The transcript cap is 230.375px including 32px padding, equivalent to eight readable text lines. Optional expansion remains available.
- The same limits were observed at 390 by 844 phone size without page-level horizontal overflow.
- The graph uses y=x and y=4-x and reports their exact intersection (2,2). The expanded view shows actual calculated curves and accessible values.
- The motion example displays supplied values (0,0), (1,2), (2,4), (3,6), axis units and equation steps for 2 m/s.
- Save example to my work was activated in the app and acknowledged by the server. The saved graph appears beneath the work pad, can expand on desktop and phone, restores after reload, and is absent from the other problem's saved-example section.
- A fresh owner-scoped read of that saved artifact rendered the hand-in PDF with both actual graph curves and Diana attribution. No assignment was submitted.

Local evidence:

- [Review app](http://localhost:3016/assignments/7a8d6d16-59d2-44b0-960b-2c51822eb37e/workspace)
- [Desktop](C:/Users/glcar/Diana/.tmp/tutor-preview/desktop-demonstration.jpg)
- [Phone](C:/Users/glcar/Diana/.tmp/tutor-preview/phone-demonstration.jpg)
- [Hand-in PDF](C:/Users/glcar/Diana/.tmp/tutor-preview/tutor-graph-hand-in.pdf)
- [Measurements and browser checks](C:/Users/glcar/Diana/.tmp/tutor-preview/browser-checks.json)
- [Saved-example checks](C:/Users/glcar/Diana/.tmp/tutor-preview/saved-example-checks.json)
- [Saved-artifact/PDF proof](C:/Users/glcar/Diana/.tmp/tutor-preview/adoption-proof.json)

## Remaining live verification

Before publication, verify a real Responses schema response and a real Realtime microphone session using the approved existing OpenAI account. Check multi-turn carryover, interrupted voice transcript, demonstration tool output, saved work and PDF after a true provider response. The prepared graph and motion examples establish the rendering/storage/export path, not model correctness or teaching quality.

Actual graph/chart figures reach PDF through the existing canonical plot pipeline. Fraction, geometry and process examples currently preserve their explanatory content as text when adopted; their in-conversation diagrams do not imply identical figure export.

This feature does not establish tutoring on every subject or grade, remove eligibility restrictions, or demonstrate learning gains. Broader multi-turn subject/accommodation evaluation and educator review remain separate evidence requirements. The full-suite evaluation-fixture output is synthetic test data and is not an educator or live-model result.
