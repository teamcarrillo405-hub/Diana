# Tutoring conversation implementation review

Date: November 19, 2026. Branch: codex/homework-diana-access. Production publication is held for the user's design review.

## What changed

- Both typing and transcript areas now grow to eight readable lines, then scroll. Reading font/size/spacing feed those limits.
- Conversation preserves read-back position, offers expansion and earlier history, blocks duplicate sending, and has Stop response.
- Validated teaching blocks travel through provider parser, stream envelope, message persistence and renderer.
- Charts reuse existing deterministic plots; expanded teaching dialogs keep them readable beyond the compact conversation.
- Voice is inline, shares saved context and conversation callbacks, and can request the same demonstrations.
- The shared golden rule permits explained worked answers at appropriate tutor discretion while preserving source, class, consent and hand-in boundaries.
- An intentionally adopted example appears beneath the current problem's work, retains Diana attribution, and becomes a normal saved artifact with real graph curves in a hand-in PDF.

## Preview evidence

These are prepared synthetic examples in the existing marked local Tigard review account, not live provider responses.

- [Open the local tutoring example](http://localhost:3016/assignments/7a8d6d16-59d2-44b0-960b-2c51822eb37e/workspace)
- [Desktop workspace](C:/Users/glcar/Diana/.tmp/tutor-preview/desktop-workspace.jpg)
- [Desktop expanded demonstration](C:/Users/glcar/Diana/.tmp/tutor-preview/desktop-demonstration.jpg)
- [Phone expanded demonstration](C:/Users/glcar/Diana/.tmp/tutor-preview/phone-demonstration.jpg)
- [Phone motion chart](C:/Users/glcar/Diana/.tmp/tutor-preview/phone-motion-chart.jpg)
- [Example hand-in PDF](C:/Users/glcar/Diana/.tmp/tutor-preview/tutor-graph-hand-in.pdf)
- [Browser check results](C:/Users/glcar/Diana/.tmp/tutor-preview/browser-checks.json)
- [Saved-example/PDF proof](C:/Users/glcar/Diana/.tmp/tutor-preview/adoption-proof.json)

At the normal reading size, both regions use a 24.8px line height. Transcript maximum is 230.375px including 32px padding, equivalent to eight text lines. The composer grows from 74px at one line to 222px at eight; the ninth line scrolls at the 222.375px cap. The 390px phone shows the same limits with no page-level horizontal overflow.

The browser check verified the actual measured-data table (0,0), (1,2), (2,4), (3,6), phone problem switching, graph restoration after reload, native expanded chart view, and explicit Save example to my work. The saved artifact was freshly read from the owned account and rendered with two graph curves into the local PDF.

## Validation boundary

TypeScript and changed-file ESLint checks passed. Focused policy, route, voice, schema, rendering, conversation, history/adoption and PDF checks passed. Build, regression and release-boundary evidence is recorded in [the validation report](C:/Users/glcar/Diana/docs/audits/tutor-implementation-validation-2026-11-19.md).

Live OpenAI calls and real microphone/voice checks remain pending at the user's explicit request. These previews do not establish live tutoring quality or student learning outcomes. See [OpenAI integration design](C:/Users/glcar/Diana/docs/architecture/openai-study-tutoring.md) for the supported API approach and release boundary.
