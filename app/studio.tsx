"use client";

import { defineCatalog } from "@json-render/core";
import { defineRegistry, JSONUIProvider, Renderer } from "@json-render/react";
import { schema } from "@json-render/react/schema";
import {
  Chat, createJsonRenderPart, createJsonRenderWidget, createUiSdkTools, JSON_RENDER_WIDGET,
  type ChatAdapter, type ChatMessage,
} from "@sarchauhan/chat";
import { definePrimitive } from "@ui-sdk/core";
import { createAgent } from "@ui-sdk/react/agent";
import { createParts } from "@ui-sdk/react/primitive";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { planSchema, sectionName, type Plan } from "../lib/music";

const durationControl = definePrimitive({
  name: "section-duration",
  options: { value: "number", onDuration: "callback" },
  state: (options: { value: number; onDuration: (value: number) => void }) => ({ value: options.value }),
  sync: ({ value }) => ({ value }),
  api: ({ options, store }) => ({
    setValue(value: number) {
      if (!Number.isInteger(value) || value < 3 || value > 120) throw new Error("Choose 3 to 120 seconds.");
      options().onDuration(value);
      store.set({ value });
    },
  }),
  agent: { actions: ["setValue"] },
  slots: (slot) => ({ root: slot({}) }),
});

const playbackControl = definePrimitive({
  name: "track-player",
  options: { onPlayFrom: "callback", onPause: "callback" },
  state: (_options: { onPlayFrom: (seconds: number) => Promise<void>; onPause: () => void }) => ({}),
  api: ({ options }) => ({
    playFrom: (seconds: number) => options().onPlayFrom(seconds),
    pause: () => options().onPause(),
  }),
  agent: { actions: ["playFrom", "pause"] },
  slots: (slot) => ({ root: slot({}) }),
});

const { Root: DurationTarget } = createParts(durationControl, { root: "div" });
const { Root: PlaybackTarget } = createParts(playbackControl, { root: "div" });
const sectionProps = z.object({ index: z.number().int().nonnegative() });
const arrangementProps = z.object({ id: z.string().min(1) });
const catalog = defineCatalog(schema, {
  components: {
    Arrangement: { props: arrangementProps, description: "An editable track arrangement." },
    Section: { props: sectionProps, description: "A duration control for one section." },
  },
  actions: {},
});

type Draft = { id: string; plan: Plan; preview: boolean };
type Track = { url: string; plan: Plan; preview: boolean };
type StudioState = {
  draft: Draft | null;
  busy: boolean;
  setDuration: (index: number, seconds: number) => void;
  generate: () => Promise<void>;
};
const StudioContext = createContext<StudioState | null>(null);

const { registry } = defineRegistry(catalog, {
  components: {
    Arrangement: ({ children, props }) => <Arrangement id={props.id}>{children}</Arrangement>,
    Section: ({ props }) => <Section index={props.index} />,
  },
});

const specSchema = z.object({
  root: z.string(),
  elements: z.record(z.string(), z.union([
    z.object({ type: z.literal("Arrangement"), props: arrangementProps, children: z.array(z.string()).max(30) }),
    z.object({ type: z.literal("Section"), props: sectionProps, children: z.tuple([]) }),
  ])),
}).superRefine(({ root, elements }, context) => {
  const arrangement = Object.hasOwn(elements, root) ? elements[root] : undefined;
  if (arrangement?.type !== "Arrangement" || arrangement.children.some(
    (key) => !Object.hasOwn(elements, key) || elements[key].type !== "Section",
  )) context.addIssue({ code: "custom", message: "Invalid arrangement view." });
});

function arrangementSpec(draft: Draft): z.infer<typeof specSchema> {
  const children = draft.plan.chunks.map((_, index) => `${draft.id}-section-${index}`);
  return {
    root: draft.id,
    elements: {
      [draft.id]: { type: "Arrangement", props: { id: draft.id }, children },
      ...Object.fromEntries(children.map((key, index) => [key, { type: "Section", props: { index }, children: [] }])),
    },
  };
}

const GeneratedView = createJsonRenderWidget({
  parseSpec(input) {
    const result = specSchema.safeParse(input);
    return result.success ? result.data : undefined;
  },
  render: (spec) => <JSONUIProvider registry={registry}><Renderer spec={spec} registry={registry} /></JSONUIProvider>,
});
const widgets = { [JSON_RENDER_WIDGET]: GeneratedView };

function Arrangement({ id, children }: { id: string; children: React.ReactNode }) {
  const state = useContext(StudioContext);
  if (!state?.draft || state.draft.id !== id) {
    return <p className="old-draft">Previous arrangement</p>;
  }
  const total = state.draft.plan.chunks.reduce((sum, part) => sum + part.duration_ms, 0) / 1000;
  return (
    <section className="arrangement">
      <header><div><span className="eyebrow">TRACK DRAFT</span><h3>Arrangement</h3></div><span>{total}s</span></header>
      <div className="sections">{children}</div>
      <button className="primary" disabled={state.busy} onClick={() => void state.generate()}>
        {state.busy ? "Generating audio…" : state.draft.preview ? "Generate preview" : "Generate audio"}
      </button>
      {state.draft.preview && <small>Sample arrangement · local synthesized audio</small>}
    </section>
  );
}

function Section({ index }: { index: number }) {
  const state = useContext(StudioContext);
  const chunk = state?.draft?.plan.chunks[index];
  if (!state || !chunk) return null;
  const name = sectionName(chunk.text);
  const seconds = chunk.duration_ms / 1000;
  return (
    <DurationTarget aria-label={`${name} duration`} value={seconds} onDuration={(value: number) => state.setDuration(index, value)}>
      <div className="section-label"><strong>{name}</strong><span>{seconds}s</span></div>
      <input aria-label={`${name} seconds`} type="range" min="3" max={120} step="1"
        value={seconds} disabled={state.busy} onChange={(event) => { try { state.setDuration(index, Math.round(Number(event.target.value))); } catch { /* The studio displays the validation error. */ } }} />
    </DurationTarget>
  );
}

async function callMusic(body: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/music", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(typeof error?.error === "string" ? error.error : "Music request failed.");
  }
  return response;
}

function assistant(text: string, parts: ChatMessage["parts"] = []): ChatMessage {
  return { id: crypto.randomUUID(), role: "assistant", parts: [{ type: "text", text }, ...parts] };
}

function matchesSection(name: string, query: string) {
  return name.toLowerCase() === query || name.toLowerCase().split(/\W+/).includes(query);
}

const example = "Make a 20-second synthwave track with a slow intro and a punchy drop.";

export function Studio() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const audio = useRef<HTMLAudioElement>(null);
  const draftRef = useRef<Draft | null>(null);
  const trackRef = useRef<Track | null>(null);
  const generating = useRef(false);
  const toolsRef = useRef<ReturnType<typeof makeTools> | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const generateRef = useRef<() => Promise<void>>(async () => undefined);
  function makeTools() {
    return createUiSdkTools(createAgent({
      allow: ({ component, action }) =>
        (component === "section-duration" && action === "setValue") ||
        (component === "track-player" && ["playFrom", "pause"].includes(action)),
    }));
  }

  useEffect(() => {
    toolsRef.current ??= makeTools();
    return () => requestRef.current?.abort();
  }, []);

  useEffect(() => () => { if (track) URL.revokeObjectURL(track.url); }, [track]);

  useEffect(() => { generateRef.current = generate; });

  const adapter = useMemo<ChatAdapter>(() => ({
    async *sendMessage({ message, signal }) {
      const text = message.parts.map((part) => part.type === "text" && typeof part.text === "string" ? part.text : "").join(" ").trim();
      const command = text.toLowerCase().replace(/[.!?]+$/, "");
      try {
        const duration = /^(?:set|make|change) (?:the )?(.+?)(?: duration)?(?: to)? (\d+)\s*(?:s|seconds?)$/.exec(command);
        const playback = /^play(?: (?:it|the track))?(?: from (?:the )?(.+))?$/.exec(command);
        if (duration || playback || command === "pause") {
          const tools = toolsRef.current;
          if (!tools) throw new Error("The studio controls are still loading.");
          const controls = tools.ui_snapshot().filter((control) => !control.offPage);
          if (duration) {
            const draft = draftRef.current;
            if (!draft) throw new Error("Create an arrangement first.");
            const name = draft.plan.chunks.map(({ text }) => sectionName(text)).find((name) => matchesSection(name, duration[1]));
            const target = controls.find(({ label, actions }) => label === `${name} duration` && actions.includes("setValue"));
            if (!target) throw new Error("That section is not available in the current arrangement.");
            const result = await tools.ui_act({ steps: [{ ref: target.ref, action: "setValue", args: [Number(duration[2])] }] });
            if (!result.ok) throw new Error(result.error?.message ?? "Could not edit the section.");
            yield assistant(`Set ${name?.toLowerCase()} to ${duration[2]} seconds.`);
            return;
          }

          const track = trackRef.current;
          const target = controls.find(({ component, actions }) => component === "track-player" && actions.length);
          if (!track || !target) throw new Error("Generate audio before using playback commands.");
          const seek = playback?.[1];
          let seconds = 0;
          if (seek) {
            const time = /^(\d+(?:\.\d+)?)\s*(?:s|seconds?)?$/.exec(seek);
            if (time) seconds = Number(time[1]);
            else {
              const index = track.plan.chunks.findIndex(({ text }) => matchesSection(sectionName(text), seek));
              if (index < 0) throw new Error("That section is missing from the rendered track.");
              seconds = track.plan.chunks.slice(0, index).reduce((sum, part) => sum + part.duration_ms, 0) / 1000;
            }
          }
          const result = await tools.ui_act({ steps: [
            command === "pause" ? { ref: target.ref, action: "pause" } : { ref: target.ref, action: "playFrom", args: [seconds] },
          ] });
          if (!result.ok) throw new Error(result.error?.message ?? "Could not control playback.");
          yield assistant(command === "pause" ? "Paused the track." : `Playing from ${seconds}s.`);
          return;
        }

        if (/^generate (?:it|the (?:track|audio|preview))$/.test(command)) {
          if (!draftRef.current) throw new Error("Create an arrangement first.");
          await generateRef.current();
          return;
        }

        if (!/^(?:make|create|compose|write|draft|generate)\b/i.test(text)) {
          yield assistant('Try “Make a synthwave track,” “Set the intro to 4 seconds,” or “Play from the drop.”');
          return;
        }
        if (generating.current) throw new Error("Wait for audio generation to finish.");
        const response = await callMusic({ action: "plan", prompt: text }, signal);
        const result = await response.json();
        const next = { id: crypto.randomUUID(), plan: planSchema.parse(result.plan), preview: result.preview === true };
        draftRef.current = next;
        setDraft(next);
        yield assistant(next.preview ? "Here’s the sample arrangement. Try changing the intro duration." : "Here’s your arrangement. Edit the sections before generating.", [
          createJsonRenderPart(next.id, arrangementSpec(next)),
        ]);
      } catch (error) {
        if (!signal?.aborted) yield assistant(error instanceof Error ? error.message : "Something went wrong.");
      }
    },
  }), []);

  function setDuration(index: number, seconds: number) {
    const current = draftRef.current;
    if (!current || generating.current) throw new Error("Wait for audio generation to finish.");
    const plan = planSchema.safeParse({
      chunks: current.plan.chunks.map((chunk, i) => i === index ? { ...chunk, duration_ms: seconds * 1000 } : chunk),
    });
    if (!plan.success) {
      setStatus("Keep the total arrangement within two minutes.");
      throw new Error("Keep the total arrangement within two minutes.");
    }
    const next = { ...current, plan: plan.data };
    draftRef.current = next;
    setDraft(next);
    setStatus("");
  }

  async function generate() {
    const current = draftRef.current;
    if (!current || generating.current) return;
    generating.current = true;
    setBusy(true);
    setStatus("");
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const response = await callMusic({ action: "compose", plan: current.plan }, controller.signal);
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const next = { url: URL.createObjectURL(blob), plan: current.plan, preview: blob.type === "audio/wav" };
      trackRef.current = next;
      setTrack(next);
      setStatus("Audio ready.");
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : "Could not generate audio.");
    } finally {
      requestRef.current = null;
      generating.current = false;
      setBusy(false);
    }
  }

  async function playFrom(seconds: number) {
    const player = audio.current;
    if (!player || !Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid playback position.");
    if (Number.isFinite(player.duration) && seconds >= player.duration) throw new Error("That position is past the track.");
    player.currentTime = seconds;
    await player.play();
  }

  return (
    <StudioContext.Provider value={{ draft, busy, setDuration, generate }}>
      <main className="studio">
        <header className="masthead"><div className="brand"><span className="logo" aria-hidden="true"><i /><i /><i /><i /></span>Dropmark</div><span className="eyebrow">MUSIC SKETCHPAD</span></header>
        <div className="workspace">
          <section className="workbench" aria-label="Music chat">
            <div className="intro"><span className="eyebrow">ARRANGEMENT STUDIO</span><h1>From idea<br />to audio.</h1><p>Describe a track, shape the arrangement, and listen.</p></div>
            <Chat adapter={adapter} widgets={widgets} theme="dark" showThemeToggle={false} showModelSelector={false}
              showAttachments={false} defaultExpanded placeholder={example} />
          </section>
          <aside className="monitor" aria-label="Playback">
            <div className="monitor-head"><span className="eyebrow">PLAYBACK</span><span className={track ? "indicator active" : "indicator"} /></div>
            <div className="signal" aria-hidden="true">
              {Array.from({ length: 48 }, (_, index) => <span key={index} style={{ height: `${8 + ((index * 37) % 57) * Math.sin(index * Math.PI / 48)}%` }} />)}
            </div>
            {track ? (
              <PlaybackTarget aria-label="Track playback" onPlayFrom={playFrom} onPause={() => audio.current?.pause()}>
                <h2>{track.preview ? "Synthwave preview" : "Rendered track"}</h2>
                <audio key={track.url} ref={audio} controls src={track.url} preload="auto" />
                <p>Try “Play from the drop” in chat.</p>
              </PlaybackTarget>
            ) : <><h2>No audio yet</h2><p>Generate your arrangement to listen here.</p></>}
            <p className="status" role="status">{status}</p>
          </aside>
        </div>
      </main>
    </StudioContext.Provider>
  );
}
