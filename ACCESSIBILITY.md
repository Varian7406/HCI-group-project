# Accessibility

Project 11 is a screen-based simulation, so accessibility mattered from the start. Early usability tests (12 participants, think-aloud) showed unclear audio, small text, low contrast, small click areas and a rigid step order. The features below respond to that feedback.

## Visual

- **Font size.** The accessibility menu changes the text size.
- **High contrast.** A high-contrast mode swaps the soft red gradient on the welcome and setup screens for plain black.
- **Dark mode.** A separate dark mode, independent of high contrast. The welcome and setup cards have explicit dark styles, so text stays readable.
- **Colour-blind mode.** Available in the build, so colour is not the only cue.
- **Reduced motion.** The menu can reduce animation and movement.
- **Not colour-only.** Warnings and highlights always carry a text label as well as colour or shape (requirement R12).
- **Calm colours.** The onboarding red is deliberately desaturated so it does not read as an error page.
- **Locator diagram.** A small, always-visible diagram shows where the current part sits in the case, in every condition.

Menu settings are saved per browser, so a participant's choices persist between sessions.

## Hearing

- **Captions.** Every audio cue has a matching text caption (the caption bar).
- **Spoken guidance.** Spoken instructions exist only in condition C. Every spoken step is also shown as text.
- **Pronunciation.** Technical terms such as "PCIe" were corrected after testing, and the audio volume was reduced after participants found it too loud.

## Motor and keyboard

- **Keyboard play.** Space discharges the static-charge meter; P or Esc pauses.
- **Pause.** Pausing stops the elapsed time, the charge meter, its grace window and the hazard window, so a pause never counts against the participant.
- **Camera.** The PC model is moved with the mouse or by touch: drag or right-click to rotate, wheel or pinch to zoom, or use the zoom buttons.
- **Forgiving errors.** A wrong click never changes the machine state. After two wrong clicks on one step, a "Show me" hint appears.
- **Flexible order.** Steps that do not physically depend on each other can be done in either order in condition A, and the four panel and fan screws can be done in any order unless the researcher turns on strict order.
- **Focus handling.** Modal dialogs trap keyboard focus, and every toggle has an ARIA switch role.

## Cognitive load

- Only the next step is shown in conditions B and C.
- The tab pauses automatically when it is hidden.
- Plain-language labels replaced jargon after feedback; the intro voice is kept very short.
- The static-charge meter never stops the task. A full charge is a non-fatal incident, so participants carry on.

## Researcher controls

The researcher screen has a practice toggle and a guest mode (no participant code). Participant codes follow the shape `PXX`, which keeps logs anonymous.

## Known limitations

- The app has not been tested with a screen reader. Spoken guidance (condition C) is a recorded voice, not a screen-reader feature.
- The 3D model can only be moved with the mouse or touch; there is no keyboard control of the camera.
- The app is built for a desktop browser; mobile support is not a goal of this version.
- Spoken guidance uses a synthetic voice (ElevenLabs) in English only.

## Requirement and evidence

- R12 in `docs/requirements.md`: guidance readable and controllable, no colour-only warnings. Evidence: overlays carry text labels; pause, review and exit exist.
- Frontend files: `AccessibilityMenu.jsx`, `useA11y.js`, `CaptionBar.jsx`, `useFocusTrap.js`, `LocatorDiagram.jsx`.
