# Dropmark demo script

A 2–3 minute walkthrough that shows what Dropmark is: Vercel's UI SDK and json-render integrated into
`@sarchauhan/chat`, so every widget an agent puts in the chat is a real control that the agent can also operate.

## Setup

```bash
npm install
npm run dev            # sample mode: no API key, local audio, genre-aware arrangements
```

For real music, add `ELEVENLABS_API_KEY` to `.env.local` and restart. The top bar switches from
**Sample mode** to **ElevenLabs Music**. Record in sample mode first; it is instant and deterministic.

Before recording: use a clean browser window, set system appearance to the theme you want (Dropmark
follows it), and zoom to 110–125% so text reads on video.

## The claim (say this first)

> "I integrated Vercel's UI SDK into my chat SDK. When the agent answers, it doesn't send text about
> a UI, it sends a json-render spec, and every widget in it is a UI SDK control. So the agent can
> operate the exact sliders and buttons I can click."

## Scene 1: generate a widget (20s)

1. Type `Make a 40-second pop song with two verses and two choruses`. There are no buttons to click: every step in this video is a typed message.
2. Point at: the timeline (lanes sized by duration), the section rows with style tags and sliders.
3. Say: "That whole widget is a json-render spec. The adapter never sent JSX."

## Scene 2: the agent drives the controls (45s)

Type these one at a time. After each, point at the row that pulses.

| Type | What to point at |
|---|---|
| `Set the chorus to 8 seconds` | It asks which: there are two. Names are unique per widget so commands never hit the wrong one. |
| `Set chorus 2 to 8 seconds` | Only the second chorus moves; its lane on the timeline resizes. |
| `Add a 6-second bridge after verse 2` | A new row slides in and the timeline reflows. |
| `Add vinyl crackle to the intro` | A tag appears on the intro. |
| `Remove the bridge` | Row and lane disappear. |

Say: "None of these write state directly. Each one is a `ui_act` step on a UI SDK control, the same API a
click goes through. The widget follows the conversation down, so the live one is always in view."

## Scene 3: hear it (40s)

1. `Render the take`: the ElevenLabs UI Matrix loader and shimmering status while it renders.
2. `Play from chorus 2`: the playhead jumps; the level meter (ElevenLabs Matrix in VU mode) reacts.
3. `Loop chorus 1`: a loop region appears on the timeline and playback wraps inside it.
4. `Stop looping`, then `Pause`.

## Scene 4: compare takes (25s)

1. `Set the intro to 4 seconds`: a note says the take no longer matches the arrangement.
2. `Render the take`: Take 2 appears in the takes list.
3. `Switch to take 1`, then `Switch to take 2`: the take picker is a UI SDK control too.

## Scene 5: show it's one mechanism (optional, 20s)

Type
`Set the intro to 110 seconds` to show the validation (tracks cap at 2:00), and `help` for the whole
vocabulary.

## Closing line

> "Five base widgets, five UI SDK controls, one json-render catalog. Adding a widget is a primitive,
> a component, and a catalog entry. The recipe is in WIDGETS.md."

## If something goes wrong on camera

- A command answers with a question: it found two sections with that name. Add the number.
- "Render a take first": playback commands need a take.
- **New track** in the top bar resets everything, including the agent avatar.
