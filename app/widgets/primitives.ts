/**
 * The UI SDK half of every widget. Each primitive is a real control that a person clicks and the agent
 * drives through the same api: ui_snapshot lists it with its state and actions, ui_act calls them.
 * A widget wraps its DOM in one of these `Root`s and passes callbacks into the session.
 */
import { definePrimitive } from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";

export const MIN_SECONDS = 3;
export const MAX_SECONDS = 120;

function seconds(value: unknown) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < MIN_SECONDS || n > MAX_SECONDS) {
    throw new Error(`Choose ${MIN_SECONDS} to ${MAX_SECONDS} seconds.`);
  }
  return n;
}

/** One section's length. Agent: setValue(seconds). */
const sectionDuration = definePrimitive({
  name: "section-duration",
  options: { value: "number", onDuration: "callback" },
  state: (options: { value: number; onDuration: (value: number) => void }) => ({ value: options.value }),
  sync: ({ value }) => ({ value }),
  api: ({ options, store }) => ({
    setValue(value: number) {
      const next = seconds(value);
      options().onDuration(next);
      store.set({ value: next });
    },
  }),
  agent: { actions: ["setValue"] },
  slots: (slot) => ({ root: slot({}) }),
});

/** One section's style tags, which ElevenLabs Music reads as positive styles. Agent: addStyle, removeStyle. */
const sectionStyles = definePrimitive({
  name: "section-styles",
  options: { styles: "list", onAdd: "callback", onRemove: "callback" },
  state: (options: { styles: string[]; onAdd: (style: string) => void; onRemove: (style: string) => void }) =>
    ({ styles: options.styles }),
  sync: ({ styles }) => ({ styles }),
  api: ({ options }) => ({
    addStyle(style: string) {
      const value = String(style ?? "").trim();
      if (!value) throw new Error("Name a style to add.");
      options().onAdd(value);
    },
    removeStyle(style: string) {
      options().onRemove(String(style ?? "").trim());
    },
  }),
  agent: { actions: ["addStyle", "removeStyle"] },
  slots: (slot) => ({ root: slot({}) }),
});

/** The list of sections itself. Agent: addSection(name, seconds, at), removeSection(index). */
const arrangementSections = definePrimitive({
  name: "arrangement-sections",
  options: { sections: "list", onAdd: "callback", onRemove: "callback" },
  state: (options: {
    sections: string[];
    onAdd: (name: string, seconds: number, at: number) => void;
    onRemove: (index: number) => void;
  }) => ({ sections: options.sections }),
  sync: ({ sections }) => ({ sections }),
  api: ({ options }) => ({
    addSection(name: string, length: number, at: number) {
      const label = String(name ?? "").trim();
      if (!label) throw new Error("Name the section to add.");
      const index = Number(at);
      if (!Number.isInteger(index) || index < 0 || index > options().sections.length) throw new Error("That position is outside the arrangement.");
      options().onAdd(label, seconds(length), index);
    },
    removeSection(index: number) {
      const i = Number(index);
      if (!Number.isInteger(i) || i < 0 || i >= options().sections.length) throw new Error("There is no section there.");
      options().onRemove(i);
    },
  }),
  agent: { actions: ["addSection", "removeSection"] },
  slots: (slot) => ({ root: slot({}) }),
});

/** Playback for one take. Agent: playFrom(seconds), pause(), loopSection(start, end, label), clearLoop(). */
const trackPlayer = definePrimitive({
  name: "track-player",
  options: { onPlayFrom: "callback", onPause: "callback", onLoop: "callback", onClearLoop: "callback" },
  state: (_options: {
    onPlayFrom: (seconds: number) => Promise<void>;
    onPause: () => void;
    onLoop: (start: number, end: number, label: string) => Promise<void>;
    onClearLoop: () => void;
  }) => ({}),
  api: ({ options }) => ({
    playFrom: (seconds: number) => options().onPlayFrom(Number(seconds)),
    pause: () => options().onPause(),
    loopSection: (start: number, end: number, label: string) => options().onLoop(Number(start), Number(end), String(label)),
    clearLoop: () => options().onClearLoop(),
  }),
  agent: { actions: ["playFrom", "pause", "loopSection", "clearLoop"] },
  slots: (slot) => ({ root: slot({}) }),
});

/** Which rendered take is loaded. Agent: setValue(takeNumber). */
const takePicker = definePrimitive({
  name: "take-picker",
  options: { value: "number", takes: "list", onSelect: "callback" },
  state: (options: { value: number; takes: number[]; onSelect: (take: number) => void }) =>
    ({ value: options.value, takes: options.takes }),
  sync: ({ value, takes }) => ({ value, takes }),
  api: ({ options, store }) => ({
    setValue(take: number) {
      const n = Number(take);
      if (!options().takes.includes(n)) throw new Error(`There is no take ${take}. Takes: ${options().takes.join(", ")}.`);
      options().onSelect(n);
      store.set({ value: n });
    },
  }),
  agent: { actions: ["setValue"] },
  slots: (slot) => ({ root: slot({}) }),
});

export const { Root: DurationTarget } = createParts(sectionDuration, { root: "div" });
export const { Root: StylesTarget } = createParts(sectionStyles, { root: "div" });
export const { Root: SectionsTarget } = createParts(arrangementSections, { root: "div" });
export const { Root: PlaybackTarget } = createParts(trackPlayer, { root: "div" });
export const { Root: TakesTarget } = createParts(takePicker, { root: "div" });

/** What the agent may call, per primitive. Anything else is refused before it runs. */
export const agentActions: Record<string, string[]> = {
  "section-duration": ["setValue"],
  "section-styles": ["addStyle", "removeStyle"],
  "arrangement-sections": ["addSection", "removeSection"],
  "track-player": ["playFrom", "pause", "loopSection", "clearLoop"],
  "take-picker": ["setValue"],
};
