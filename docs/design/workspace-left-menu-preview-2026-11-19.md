# Wider homework workspace preview

Date: November 19, 2026. Branch: codex/homework-diana-access. Local review only; publication and live OpenAI checks remain held at the user's request.

## Layout

Problems, Assignment details and Tools now share the left workspace panel. The former right panel and its separate drawer handlers/styles have been removed. Details stay collapsible. Tools lists only supported optional capabilities and opens the selected editor in the full main work area.

Tool editors stay mounted when hidden or switched so an unsaved graph or other draft is retained. Existing artifact keys, autosave registrations, source confirmation, tutoring policy and explicit hand-in are unchanged. The standalone equation editor remains excluded.

The normal desktop grid now has one 220px menu and a flexible main workspace. At the tested 1280px viewport the work pad and main area are 957px wide, compared with the previously captured 761.40625px: about 26% more width. Focus view hides the menu and expands the main area to 1201px rather than applying the previous narrower reading-width cap.

Phones use one Workspace button and one left drawer for problems, details, imports and tools. Selecting a problem or tool closes the drawer and moves focus into the corresponding main area. Closing a tool returns focus to the appropriate menu control. Escape and backwards/forwards Tab wrapping remain supported, including source-import inputs and selectors. Tablet layout uses the same left menu in the page; changing from phone to tablet closes the modal state.

The current classroom, school colors, brush selections, athletic fonts, tutoring teaching-step layout and eight-line conversation/composer limits remain. No generated assets, rewards, scores or new model calls were added.

## Verification

- Four focused suites passed: 69 tests covering workspace behavior, draft saves, explicit review/hand-in, editor recovery, tutoring integration and demonstrations. The new test verifies that changing tools or closing/reopening the tool workspace retains the editor content and the student's written work.
- TypeScript and changed-file ESLint passed. The production build passed, generating 140 static pages. The function trace gate passed for 185 routes with a maximum of 39,719,225 bytes.
- Tone audit passed with zero blocking findings and 85 existing advisory warnings.
- Actual local browser checks passed at 1280px desktop, 1024px tablet and 390px/320px phone widths, with no page-level horizontal overflow.
- At 1024px the left menu is 184px and the main area 741px. The 390px phone drawer is 359px wide and 844px high. At 320px the main/tool workspace remains 281px wide without horizontal page overflow.
- The graph opens in the main 957px desktop area and receives focus. On phone it opens in the main area after closing the drawer. Both keyboard wrapping directions were checked with four source-import controls available; Escape and closing a tool restore focus.
- Phone problem switching closes the drawer and updates the current teaching question. The current synthetic graph/motion examples were reused; no real student record, live provider response, microphone session or assignment submission was used.

## Previews

These are native screenshots of the retained local app. The desktop image includes the larger writing pad; it is a scrolling page capture. The phone menu image shows the drawer, and a separate phone workspace image shows the normal page.

- [Open local example](http://localhost:3016/assignments/7a8d6d16-59d2-44b0-960b-2c51822eb37e/workspace)
- [Desktop workspace](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-desktop.jpg)
- [Phone menu](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-phone-menu.jpg)
- [Phone workspace](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-phone-workspace.jpg)
- [Browser evidence](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-browser-checks.json)
- [Focused test results](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-tests.log)
- [Build results](C:/Users/glcar/Diana/.tmp/tutor-preview/rail-build.log)

Main, production and deployed Edge Functions have not been changed. Live OpenAI and microphone verification remain pending by instruction. These prepared examples demonstrate layout and local interaction, not live tutoring quality or learning outcomes.
