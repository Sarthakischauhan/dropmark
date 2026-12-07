# Widget kit

How Dropmark turns an agent reply into a UI the agent can operate, and how to add a widget of your own.

```
chat message ──▶ adapter (app/studio.tsx)
                   │  parse(text) → Command                (lib/commands.ts)
                   │
                   ├─ compose ──▶ /api/music → plan ──▶ reply with json-render spec
                   │                                     (app/widgets/catalog.tsx)
                   │
                   └─ any edit ─▶ ui_act({ ref: "Arrangement 2 > Intro duration", action, args })
                                   │  UI SDK finds the control by its labelled region + label
                                   ▼
                                 primitive api (app/widgets/primitives.ts)
                                   │  validates, calls the widget's callback
                                   ▼
                                 session state ──▶ widgets re-render, the changed row pulses
```

## The pieces

| File | Role |
|---|---|
| `app/widgets/primitives.ts` | UI SDK primitives: `section-duration`, `section-styles`, `arrangement-sections`, `track-player`, `take-picker`, `playback-volume`, `playback-speed`, and the `agentActions` allow-list. |
| `app/widgets/catalog.tsx` | json-render catalog (`Arrangement`, `Timeline`, `Sections`, `Transport`, `Takes`), the spec schema, and `arrangementSpec()`. |
| `app/widgets/*.tsx` | The widgets. Each wraps its DOM in a primitive's `Root`. |
| `app/widgets/names.ts` | Unique section names and the UI SDK path refs (`refs.duration(…)` and friends). |
| `app/widgets/session.tsx` | State the widgets read and the callbacks they call. |
| `app/elevenlabs-ui/` | ElevenLabs UI components (audio player, Matrix, ShimmeringText), copied in at commit `1909af6` and restyled to plain CSS. |
| `lib/commands.ts` | The command vocabulary. Pattern matching only, no model call. |

Two rules keep commands landing on the right control:

1. Every arrangement is a labelled `<section aria-label="Arrangement N">`. The UI SDK treats labelled
   regions as sections, so `Arrangement 2 > Intro duration` can only reach that widget.
2. Labels are unique inside a widget. Repeated section names are numbered (`Chorus 1`, `Chorus 2`), and a
   bare "chorus" with two choruses asks back instead of guessing.

Each command's reply renders a new view of the live arrangement and earlier views fold away, so exactly
one copy has live controls at any time.

Playback controls adjust the selected audio element, not the generated arrangement: say “Set volume to 70%”
(0–100%) or “Set playback speed to 1.25x” (0.5–2x). Both controls are disabled until a take exists, and
settings persist when switching takes. Speed changes playback rate, not provider tempo or rendered audio.

## Recipe: add a widget

Example: a tempo control the agent can set with "set the tempo to 96".

### 1. Define the primitive (`primitives.ts`)

```ts
const tempoControl = definePrimitive({
  name: "tempo",
  options: { value: "number", onTempo: "callback" },
  state: (o: { value: number; onTempo: (bpm: number) => void }) => ({ value: o.value }),
  sync: ({ value }) => ({ value }),
  api: ({ options, store }) => ({
    setValue(bpm: number) {
      if (!Number.isInteger(bpm) || bpm < 60 || bpm > 200) throw new Error("Choose 60 to 200 BPM.");
      options().onTempo(bpm);
      store.set({ value: bpm });
    },
  }),
  agent: { actions: ["setValue"] },
  slots: (slot) => ({ root: slot({}) }),
});
export const { Root: TempoTarget } = createParts(tempoControl, { root: "div" });
// and in agentActions:  tempo: ["setValue"],
```

Throw readable errors from the api: the adapter shows them to the user as the reply.

### 2. Build the component (`app/widgets/tempo.tsx`)

This assumes you have added `bpm` to `Draft` and a `setTempo` callback to the session, the same way
`setDuration` works in `studio.tsx`.

```tsx
export function Tempo() {
  const draft = useOwnDraft();                 // null for replaced widgets
  const { setTempo } = useSession();
  if (!draft) return null;
  return (
    <TempoTarget aria-label="Tempo" value={draft.bpm} onTempo={(bpm: number) => setTempo(bpm, "agent")}>
      <label htmlFor="bpm">Tempo</label>
      <input id="bpm" type="range" min={60} max={200} value={draft.bpm}
        onChange={(e) => setTempo(Number(e.target.value))} />
    </TempoTarget>
  );
}
```

The `aria-label` is the name the agent uses. Pass `"agent"` as the source from the primitive callback so
the row pulses when a command changes it.

### 3. Register it (`catalog.tsx`)

Add `"Tempo"` to `parts`, a catalog entry with a description, and `Tempo: () => <Tempo />` in the
registry. `arrangementSpec()` includes it in every reply from then on.

### 4. Add the command (`lib/commands.ts` and `run()` in `studio.tsx`)

```ts
// commands.ts
if ((m = /^set (?:the )?tempo to (\d+)(?: ?bpm)?$/.exec(c))) return { kind: "tempo", bpm: Number(m[1]) };

// studio.tsx, inside run()
case "tempo": {
  const draft = needDraft();
  await act(needTools(), `${region(draft.number)} > Tempo`, "setValue", [command.bpm]);
  return withWidget(`Tempo is ${command.bpm} BPM.`);
}
```

Always go through `act()`: it is what makes the change visible to the UI SDK and keeps one code path
for clicks and commands.

## Adding another ElevenLabs UI component

ElevenLabs UI is a shadcn registry rather than an npm package, and its CLI expects Tailwind and shadcn.
Dropmark uses plain CSS, so components are copied in by hand:

1. Copy the file from `github.com/elevenlabs/ui` (`apps/www/registry/elevenlabs-ui/ui/`) into
   `app/elevenlabs-ui/`, with a header naming the commit.
2. Replace `cn` from `@/lib/utils` with a local helper and swap Tailwind classes for `el-*` classes in
   `studio.css`.
3. Wrap it in a primitive if the agent should operate it.
