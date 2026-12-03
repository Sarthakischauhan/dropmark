# Dropmark design

Dropmark is a demo of three pieces working together inside one chat:

- **Chat SDK** (`@sarchauhan/chat`) owns the conversation, the feed and the composer.
- **json-render** turns the adapter's spec into the arrangement view inside an assistant turn.
- **UI SDK** primitives (`section-duration`, `track-player`) make those controls addressable, so a typed
  command and a mouse drag move the same control.

The interface follows [vercel.com/design.md](https://vercel.com/design.md) for tokens and rules, and Osmo for layout.

## Layout (Osmo)

- 60px topbar: a round mark and the name on the left. On the right, the mode (ElevenLabs Music or Sample mode) and **New track**.
- One centred feed, 608px. User turns are pill bubbles on the right. Assistant turns carry a [vercel/avatar](https://github.com/vercel/avatar) gradient, computed locally and seeded by the timestamp the conversation started, so each conversation keeps its own (`lib/avatar.ts`).
- The composer is the chat SDK's `ChatComposer`, always open and docked under the feed at the feed's width: a round pill at rest that opens to a 3px-radius field once focused or holding text, with an arrow-up send icon, on a hairline border that brightens on focus. `/` focuses it from anywhere. While Dropmark works, a caption under it says what it is doing.
- Home: the dock holds the middle of the screen with one line ("What should we make?"), the composer and three short example chips. The first
  turn collapses the spacer row and the dock glides to the bottom.

## Tokens (Vercel)

| | Dark | Light |
|---|---|---|
| Background | `#000000` | `#ffffff` |
| Text | `#ededed` | `#171717` |
| Secondary text | `#a1a1a1` | `#4d4d4d` |
| Hairline | `#2e2e2e` | `#eaeaea` |

Surfaces are the foreground mixed into the background at 5, 9 and 14 percent. The theme follows the system
setting and has no switcher.

- **Type**: Geist Sans throughout, Geist Mono only for command text. 400 body, 500 labels. 14/20 compact,
  13/18 metadata, 32/40 at -0.04em for the home heading.
- **Radii**: 6px controls, 8px surfaces. The composer is a pill at rest and 3px when expanded. Round only for avatars and user bubbles.
- **Colour**: monochrome. The only colours are the mode dot (always next to its label) and error text.

## The generated view

- One surface per arrangement, with no nested cards.
- Timeline: square chart marks with direct labels, proportional to duration. The playing section is
  highlighted, and once a take exists its decoded waveform and playhead overlay the timeline and can be scrubbed.
- Sections: native range inputs with visible labels and units.
- Footer: player on the left. Actions on the right, with at most one primary.
- A note explains a stale take (the arrangement changed after rendering) or an error in plain words.
- "Try" lists two commands that fit the current state, as text links that send through chat.
- Each command's reply renders a fresh view of the live arrangement at the bottom of the feed; earlier views fold away, so the widget being edited is always in view.
- Older arrangements fold down to their shape (a thin strip of sections) plus one line saying which arrangement replaced them. They keep no live controls.

## Targeting (UI SDK)

Every arrangement is a labelled `<section>` named "Arrangement N", its place in the conversation. Commands act
through UI SDK path refs such as `Arrangement 2 > Chorus 2 duration`, so they can only reach the newest widget's
control, never an older one higher in the feed. Repeated section names are numbered ("Chorus 1", "Chorus 2") so
every control has its own name. A bare "chorus" with two choruses gets a question back, not a guess.

## Motion

Messages and widgets arrive with a short fade and 6px rise. Section rows stagger in on first render; a widget that moved down with the conversation just fades. The ElevenLabs Matrix shows a loader while rendering and a level meter while playing. Lanes ease when a section is
resized, the waveform fades in, and a section an agent command changed gets a brief highlight. Nothing loops.
Everything turns off under `prefers-reduced-motion`.

## Avoided on purpose

Gradients, glows, purple, uppercase eyebrows, pills for metadata, nested cards, decorative motion, and the
chat SDK's feedback buttons (they do nothing here).
