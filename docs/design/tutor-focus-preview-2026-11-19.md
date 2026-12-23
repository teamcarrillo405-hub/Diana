# Focused tutoring design preview

Date: November 19, 2026. Branch: codex/homework-diana-access. Local review only; publication and live OpenAI checks remain held at the user's request.

## Student experience

Ask Diana now separates the current explanation, its demonstration and the student's next response. On a wide enough workspace, the explanation and response share the left column while the demonstration stays on the right. On phones they follow the reading order: explanation, demonstration, response. This is an ordinary learning conversation without scores, rewards or forced unlocks.

The current step has a clear teaching title. The latest explicit follow-up question appears beside the reply box under Your turn, rather than being buried at the end of the scrolling explanation. The typing box is described by that question for assistive technology. Earlier conversation, its original questions and earlier demonstrations remain available. Both eight-line limits, expand controls, Stop, saved reading position, voice controls and explicit hand-in remain.

A step with multiple demonstrations offers direct buttons to choose a chart or worked steps. One example appears at a time; expanding it opens the existing native dialog with its full explanation, graph details and value tables. Choosing an example never sends a tutoring request or adopts it into work. Saving remains a separate student action with Diana attribution.

The existing classroom, school colors, athletic heading fonts, sharp panel borders and brush highlight are retained. The new Your turn heading uses the same selection brush and campus action color. No generated assets or paid model calls were needed.

## Conversation compatibility

Optional teachingTitle and nextStudentPrompt fields are stored in the existing versioned tutor-turn envelope for typed, spoken demonstration and review replies. No database migration is needed. The parser bounds them and ignores malformed fields. Only an exact explicit trailing question is moved out of the latest rendered explanation; saved full conversation text remains intact. Legacy turns continue to show their original prose rather than guessing which sentence was a question.

## Verified locally

- Seven focused suites passed: 95 tests covering current-step/question separation, restored history, voice teaching metadata, per-problem switching, selecting demonstrations, explicit adoption, workspace behavior and canonical request contracts.
- TypeScript and changed-file ESLint passed. A pre-existing test-only union access was narrowed so the standalone type check also passes; provider serialization is unchanged.
- Cached production build passed, including type checks and 140 static pages. Function trace gate passed for 185 routes, maximum 39,711,622 bytes.
- Tone audit passed with zero blocking findings and 85 existing advisory warnings elsewhere in the app.
- Actual browser review used the retained, uniquely marked synthetic Tigard account and prepared graph/motion responses. No real student health data, live OpenAI response, microphone input or assignment submission was used.
- Desktop at 1280px has separate explanation/response and demonstration columns. Phones at 390px and 320px have no page-level horizontal overflow.
- At the normal 24.8px line height, the transcript cap is 230.375px including padding. A nine-line draft scrolls at 222.375px, with 245px of content. The draft was cleared after measurement.
- Extra-large text with loose spacing uses a 37px line height. The conversation cap becomes 328px and the composer cap 320px, with 355px of content. The 390px phone still has no page-level horizontal overflow. Both original reading settings were restored and verified after reload.
- The phone graph expands, saves through the real existing server action, and stays with its own problem. Moving to the motion problem updates the teaching title and next question. Choosing its worked steps displays the speed derivation and does not retain the prior graph.

## Review artifacts

These are native screenshots of the local app. The phone image shows the full scrolling tutoring section rather than claiming it fits on one phone screen.

- [Open local example](http://localhost:3016/assignments/7a8d6d16-59d2-44b0-960b-2c51822eb37e/workspace)
- [Desktop preview](C:/Users/glcar/Diana/.tmp/tutor-preview/focused-desktop.jpg)
- [Phone preview](C:/Users/glcar/Diana/.tmp/tutor-preview/focused-phone.jpg)
- [Browser measurements](C:/Users/glcar/Diana/.tmp/tutor-preview/focus-browser-checks.json)
- [Focused tests](C:/Users/glcar/Diana/.tmp/tutor-preview/focus-tests.log)
- [Production build](C:/Users/glcar/Diana/.tmp/tutor-preview/focus-build.log)

The local app remains available for review. Main, the production site and deployed Edge Functions have not been updated. Live provider and real microphone checks are still pending by instruction; these examples do not establish live tutoring quality or student learning outcomes.
