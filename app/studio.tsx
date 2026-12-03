"use client";

import { defineCatalog } from "@json-render/core";
import { defineRegistry } from "@json-render/react";
import { schema } from "@json-render/react/schema";
import {
  ChatComposer, ChatContextProvider, JSON_RENDER_WIDGET, Message, ThemeProvider, WidgetProvider,
  createJsonRenderPart, createWidgetRegistry, useMessages, useStickToBottom, useTheme, useThread,
  type ChatAdapter, type ChatMessage,
} from "@sarchauhan/chat";
import { definePrimitive } from "@ui-sdk/core";
import { createBrowserUiTools, createGeneratedView } from "@sarchauhan/chat/generative-ui";
import { createParts } from "@ui-sdk/react/primitive";
import {
  createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import {
  AudioPlayerButton, AudioPlayerProvider, useAudioPlayer, useAudioPlayerTime,
} from "./elevenlabs-ui/audio-player";
import {
  clock, planSchema, samePlan, sectionName, sectionStart, totalSeconds, type Plan,
} from "../lib/music";
import { peaks } from "../lib/waveform";
import { avatarGradient, avatarSeed } from "../lib/avatar";

/* UI SDK primitives. The agent drives these exact controls through ui_snapshot / ui_act. */

const MIN_SECONDS = 3;
const MAX_SECONDS = 120;

const durationControl = definePrimitive({
  name: "section-duration",
  options: { value: "number", onDuration: "callback" },
  state: (options: { value: number; onDuration: (value: number) => void }) => ({ value: options.value }),
  sync: ({ value }) => ({ value }),
  api: ({ options, store }) => ({
    setValue(value: number) {
      if (!Number.isInteger(value) || value < MIN_SECONDS || value > MAX_SECONDS) {
        throw new Error(`Choose ${MIN_SECONDS} to ${MAX_SECONDS} seconds.`);
      }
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

/* Session state shared by the adapter and the generated view. */

/** `number` is the arrangement's place in the conversation. It names the widget's UI SDK region. */
type Draft = { id: string; number: number; plan: Plan; preview: boolean };
type Retired = { number: number; plan: Plan };
type Flash = { index: number; stamp: number } | null;
type Take = { id: string; number: number; url: string; plan: Plan; preview: boolean; peaks: number[] };
type Task = "plan" | "render" | null;

type Session = {
  live: boolean | null;
  draft: Draft | null;
  take: Take | null;
  takes: number;
  task: Task;
  error: string | null;
  retired: Record<string, Retired>;
  flash: Flash;
  setDuration: (index: number, seconds: number, source?: "agent" | "user") => void;
  generate: () => Promise<string>;
  send: (text: string) => void;
};
const SessionContext = createContext<Session | null>(null);

function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside Dropmark.");
  return session;
}

/* json-render catalog: what the adapter is allowed to put in the chat. */

const arrangementProps = z.object({ id: z.string().min(1) });
const sectionProps = z.object({ index: z.number().int().nonnegative() });
const catalog = defineCatalog(schema, {
  components: {
    Arrangement: { props: arrangementProps, description: "An editable track arrangement with playback." },
    Section: { props: sectionProps, description: "One section with an agent-addressable duration control." },
  },
  actions: {},
});

const { registry } = defineRegistry(catalog, {
  components: {
    Arrangement: ({ children, props }) => <ArrangementView id={props.id}>{children}</ArrangementView>,
    Section: ({ props }) => <SectionControl index={props.index} />,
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

const widgets = {
  ...createWidgetRegistry(undefined),
  [JSON_RENDER_WIDGET]: createGeneratedView({
    registry,
    parseSpec(input) {
      const result = specSchema.safeParse(input);
      return result.success ? result.data : undefined;
    },
  }),
};

/* Adapter: a small command vocabulary over /api/music. */

async function callMusic(body: unknown, signal?: AbortSignal) {
  const response = await fetch("/api/music", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(typeof error?.error === "string" ? error.error : "The music request failed. Try again.");
  }
  return response;
}

function reply(text: string, parts: ChatMessage["parts"] = []): ChatMessage {
  return { id: crypto.randomUUID(), role: "assistant", parts: [{ type: "text", text }, ...parts] };
}

/**
 * Section names as the widget shows them. Repeats get numbers ("Chorus 1", "Chorus 2"),
 * so every control in a widget has its own accessible name.
 */
function displayNames(plan: Plan) {
  const base = plan.chunks.map(({ text }) => sectionName(text));
  const seen = new Map<string, number>();
  return base.map((name) => {
    if (base.filter((other) => other === name).length === 1) return name;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return `${name} ${n}`;
  });
}

function names(plan: Plan) {
  return displayNames(plan).map((name) => name.toLowerCase());
}

/** Find one section by what the user typed. An exact name wins; a bare "chorus" with two choruses is ambiguous. */
function findSection(plan: Plan, query: string) {
  const all = displayNames(plan);
  const exact = all.findIndex((name) => name.toLowerCase() === query);
  if (exact >= 0) return { index: exact, name: all[exact] };
  const loose = all.flatMap((name, index) => name.toLowerCase().split(/\W+/).includes(query) ? [{ index, name }] : []);
  if (loose.length > 1) {
    throw new Error(`There are ${loose.length} ${query} sections: ${loose.map(({ name }) => name).join(", ")}. Say which, like “Set ${loose[1].name.toLowerCase()} to 8 seconds”.`);
  }
  return loose[0];
}

/**
 * UI SDK refs scoped to one widget. Each arrangement is a labelled <section>, so a path like
 * "Arrangement 2 > Intro duration" can only reach that widget's control, whatever else is in the feed.
 */
const region = (number: number) => `Arrangement ${number}`;
const durationRef = (number: number, name: string) => `${region(number)} > ${name} duration`;
const playbackRef = (number: number, take: number) => `${region(number)} > Take ${take} playback`;

const actionResult = z.object({ ok: z.boolean(), error: z.object({ message: z.string() }).optional() });

/* App */

export function Studio() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="dropmark-theme">
      <Dropmark />
    </ThemeProvider>
  );
}

function Dropmark() {
  const [live, setLive] = useState<boolean | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [take, setTake] = useState<Take | null>(null);
  const [takes, setTakes] = useState(0);
  const [task, setTask] = useState<Task>(null);
  const [error, setError] = useState<string | null>(null);
  const [retired, setRetired] = useState<Record<string, Retired>>({});
  const [flash, setFlash] = useState<Flash>(null);
  const arrangements = useRef(0);
  const [uiTools, setUiTools] = useState<ReturnType<typeof createBrowserUiTools>>();
  const sendRef = useRef<(text: string) => void>(() => undefined);

  const draftRef = useRef<Draft | null>(null);
  const takeRef = useRef<Take | null>(null);
  const urls = useRef<string[]>([]);
  const rendering = useRef(false);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    setUiTools(createBrowserUiTools({
      allow: ({ component, action }) =>
        (component === "section-duration" && action === "setValue") ||
        (component === "track-player" && ["playFrom", "pause"].includes(action)),
    }));
    fetch("/api/music").then((r) => r.json()).then((body) => setLive(body?.live === true)).catch(() => setLive(false));
    return () => {
      request.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const commitDraft = useCallback((next: Draft | null) => { draftRef.current = next; setDraft(next); }, []);
  const commitTake = useCallback((next: Take | null) => { takeRef.current = next; setTake(next); }, []);

  const setDuration = useCallback((index: number, seconds: number, source: "agent" | "user" = "user") => {
    const current = draftRef.current;
    if (!current) throw new Error("Describe a track first.");
    if (rendering.current) throw new Error("Wait for the take to finish rendering.");
    const plan = planSchema.safeParse({
      chunks: current.plan.chunks.map((chunk, i) => i === index ? { ...chunk, duration_ms: seconds * 1000 } : chunk),
    });
    if (!plan.success) {
      const message = "Tracks can be up to 2:00. Shorten another section first.";
      setError(message);
      throw new Error(message);
    }
    commitDraft({ ...current, plan: plan.data });
    setError(null);
    if (source === "agent") setFlash({ index, stamp: Date.now() });
  }, [commitDraft]);

  const generate = useCallback(async () => {
    const current = draftRef.current;
    if (!current) throw new Error("Describe a track first.");
    if (rendering.current) throw new Error("A take is already rendering.");
    rendering.current = true;
    setTask("render");
    setError(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await callMusic({ action: "compose", plan: current.plan }, controller.signal);
      const blob = await response.blob();
      if (controller.signal.aborted) return "";
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      const number = urls.current.length;
      commitTake({ id: crypto.randomUUID(), number, url, plan: current.plan, preview: blob.type === "audio/wav", peaks: await peaks(blob) });
      setTakes(number);
      return `Take ${number} is ready. It runs ${clock(totalSeconds(current.plan))}.`;
    } catch (cause) {
      if (controller.signal.aborted) return "";
      const message = cause instanceof Error ? cause.message : "Could not render the take. Try again.";
      setError(message);
      throw new Error(message);
    } finally {
      request.current = null;
      rendering.current = false;
      setTask(null);
    }
  }, [commitTake]);

  const reset = useCallback(() => {
    request.current?.abort();
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current = [];
    commitDraft(null);
    commitTake(null);
    setTakes(0);
    setError(null);
    setRetired({});
    setFlash(null);
    arrangements.current = 0;
  }, [commitDraft, commitTake]);

  const adapter = useMemo<ChatAdapter>(() => ({
    // Each new conversation starts empty. The SDK only clears the feed on a thread switch
    // when the adapter can load messages.
    async loadMessages() { return []; },
    async *sendMessage({ message, signal, uiTools: tools }) {
      const text = message.parts.map((part) => part.type === "text" && typeof part.text === "string" ? part.text : "").join(" ").trim();
      const command = text.toLowerCase().replace(/[.!?]+$/, "").trim();
      try {
        const duration = /^(?:set|make|change) (?:the )?(.+?)(?: duration)?(?: to)? (\d+)\s*(?:s|secs?|seconds?)$/.exec(command);
        const playback = /^play(?: (?:it|the track|the take))?(?: from (?:the )?(.+))?$/.exec(command);

        if (duration || playback || command === "pause" || command === "stop") {
          if (!tools) throw new Error("The controls are still loading. Try again in a moment.");

          if (duration) {
            const current = draftRef.current;
            if (!current) throw new Error("Describe a track first, then shape its sections.");
            const section = findSection(current.plan, duration[1]);
            if (!section) throw new Error(`There is no “${duration[1]}” section. This arrangement has ${names(current.plan).join(", ")}.`);
            const result = actionResult.parse(await tools.ui_act({ steps: [
              { ref: durationRef(current.number, section.name), action: "setValue", args: [Number(duration[2])] },
            ] }));
            if (!result.ok) throw new Error(result.error?.message ?? "Could not change that section.");
            const stale = takeRef.current && draftRef.current && !samePlan(takeRef.current.plan, draftRef.current.plan);
            yield reply(`${section.name} is ${duration[2]} seconds now.${stale ? " Render a new take to hear it." : ""}`);
            return;
          }

          const current = takeRef.current;
          const owner = draftRef.current;
          if (!current || !owner) throw new Error("Render a take first, then I can play it.");
          let seconds = 0;
          let where = "the start";
          if (playback?.[1]) {
            const seek = playback[1];
            const time = /^(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?$/.exec(seek);
            if (time) { seconds = Number(time[1]); where = clock(seconds); }
            else {
              const section = findSection(current.plan, seek);
              if (!section) throw new Error(`Take ${current.number} has no “${seek}” section.`);
              seconds = sectionStart(current.plan, section.index);
              where = `the ${section.name.toLowerCase()} at ${clock(seconds)}`;
            }
          }
          const paused = command === "pause" || command === "stop";
          const ref = playbackRef(owner.number, current.number);
          const result = actionResult.parse(await tools.ui_act({ steps: [
            paused ? { ref, action: "pause" } : { ref, action: "playFrom", args: [seconds] },
          ] }));
          if (!result.ok) throw new Error(result.error?.message ?? "Could not control playback.");
          yield reply(paused ? "Paused." : `Playing take ${current.number} from ${where}.`);
          return;
        }

        if (/^(?:generate|render)(?: it| the (?:track|audio|preview|take))?$/.test(command)) {
          if (!draftRef.current) throw new Error("Describe a track first.");
          const result = await generate();
          if (result) yield reply(result);
          return;
        }

        if (!/^(?:make|create|compose|write|draft|generate|give me)\b/i.test(text)) {
          const current = draftRef.current;
          yield reply(current
            ? `Try “Set the ${names(current.plan)[0]} to 4 seconds”, “Generate the audio”, or “Play from the ${names(current.plan).at(-1)}”.`
            : "Describe a track to start, for example “Make a 20-second synthwave track with a slow intro and a punchy drop.”");
          return;
        }

        if (rendering.current) throw new Error("Wait for the current take to finish.");
        setTask("plan");
        const response = await callMusic({ action: "plan", prompt: text }, signal);
        const body = await response.json();
        const previous = draftRef.current;
        arrangements.current += 1;
        const next: Draft = {
          id: crypto.randomUUID(), number: arrangements.current,
          plan: planSchema.parse(body.plan), preview: body.preview === true,
        };
        if (previous) setRetired((all) => ({ ...all, [previous.id]: { number: previous.number, plan: previous.plan } }));
        commitDraft(next);
        commitTake(null);
        setError(null);
        const sections = names(next.plan);
        yield reply(
          `Here is a ${clock(totalSeconds(next.plan))} sketch in ${sections.length} sections. Adjust the timing, then render a take.`,
          [createJsonRenderPart(next.id, arrangementSpec(next))],
        );
      } catch (cause) {
        if (!signal?.aborted) yield reply(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      } finally {
        setTask((current) => current === "plan" ? null : current);
      }
    },
  }), [commitDraft, commitTake, generate]);

  const session: Session = {
    live, draft, take, takes, task, error, retired, flash, setDuration, generate,
    send: (text) => sendRef.current(text),
  };

  return (
    <ChatContextProvider adapter={adapter} uiTools={uiTools}>
      <SessionContext.Provider value={session}>
        <AudioPlayerProvider>
          <TakeLoader />
          <Shell onReset={reset} sendRef={sendRef} />
        </AudioPlayerProvider>
      </SessionContext.Provider>
    </ChatContextProvider>
  );
}

/* Shell: Osmo layout. Topbar, one centred feed, the composer docked below. */

function Shell({ onReset, sendRef }: { onReset: () => void; sendRef: React.MutableRefObject<(text: string) => void> }) {
  const { resolvedTheme } = useTheme();
  const { sendMessage, isSending, status, messages } = useMessages();
  const { createThread, activeThreadId } = useThread();
  const { live, task } = useSession();
  const feedRef = useRef<HTMLElement>(null);
  const home = messages.length === 0;
  const { scrollToBottom } = useStickToBottom(feedRef, { resetKey: `${activeThreadId ?? ""}:${home ? "home" : "feed"}` });
  useLayoutEffect(() => { if (status === "submitted") scrollToBottom(); }, [status, scrollToBottom]);

  sendRef.current = (text: string) => { void sendMessage({ text }); };
  const avatar = useConversationAvatar(activeThreadId);

  const respondToWidget = useCallback(async (response: { label?: string; actionId?: string; value?: unknown }) => {
    const text = response.label ?? response.actionId ?? (typeof response.value === "string" ? response.value : JSON.stringify(response.value));
    if (text?.trim()) await sendMessage({ text });
  }, [sendMessage]);

  // "/" focuses the composer from anywhere, like a command bar.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "/" || (event.target as HTMLElement | null)?.closest("input, textarea, [contenteditable]")) return;
      const input = document.querySelector<HTMLTextAreaElement>(".dock textarea");
      if (!input) return;
      event.preventDefault();
      input.focus();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const thinking = isSending || task !== null;
  const caption = task === "render" ? (live ? "Rendering with ElevenLabs Music…" : "Rendering a local preview…")
    : thinking ? "Drafting the arrangement…" : "";

  return (
    <div className="app" data-theme={resolvedTheme} data-home={home || undefined}>
      <header className="topbar">
        <div className="brand"><span className="brand-mark" aria-hidden="true" /><strong>Dropmark</strong></div>
        <div className="topbar-right">
          {live !== null && (
            <span className="mode" title={live ? "Rendering with ElevenLabs Music" : "No ELEVENLABS_API_KEY is set, so plans and audio are local samples"}>
              <span className="mode-dot" data-live={live} aria-hidden="true" />{live ? "ElevenLabs Music" : "Sample mode"}
            </span>
          )}
          {!home && (
            <button type="button" className="button" disabled={thinking} onClick={() => { onReset(); void createThread(); }}>
              New track
            </button>
          )}
        </div>
      </header>

      <WidgetProvider widgets={widgets} respondToWidget={respondToWidget} disabled={isSending}>
        <main ref={feedRef} className="canvas chat-root" data-theme={resolvedTheme}
          style={avatar ? { "--avatar-from": avatar.from, "--avatar-to": avatar.to } as React.CSSProperties : undefined}>
          {home ? <Home /> : <div className="feed"><Message /></div>}
        </main>
      </WidgetProvider>

      <div className="dock chat-root" data-theme={resolvedTheme}>
        <ChatComposer
          showModelSelector={false}
          showAttachments={false}
          placeholder={home ? "Describe a track" : "Describe a track, or say what to change"}
          inputLabel="Message Dropmark"
        />
        {home ? <Starters /> : <p className="caption" role="status" aria-live="polite">{caption}</p>}
      </div>
    </div>
  );
}

/** One gradient avatar per conversation, seeded by when that conversation started. */
function useConversationAvatar(conversationId: string | null | undefined) {
  const [avatar, setAvatar] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => {
    if (!conversationId) return;
    let live = true;
    void avatarGradient(avatarSeed(conversationId)).then((next) => { if (live) setAvatar(next); });
    return () => { live = false; };
  }, [conversationId]);
  return avatar;
}

function Home() {
  return <div className="home"><h1>What should we make?</h1></div>;
}

const starters = [
  { label: "Synthwave drop", prompt: "Make a 20-second synthwave track with a slow intro and a punchy drop" },
  { label: "Lo-fi loop", prompt: "Make a 30-second lo-fi loop with dusty drums and mellow keys" },
  { label: "Cinematic rise", prompt: "Compose a 25-second cinematic rise from soft strings to a brass hit" },
];

function Starters() {
  const { send } = useSession();
  const { isSending } = useMessages();
  return (
    <ul className="starters" aria-label="Example prompts">
      {starters.map(({ label, prompt }) => (
        <li key={label}><button type="button" title={prompt} disabled={isSending} onClick={() => send(prompt)}>{label}</button></li>
      ))}
    </ul>
  );
}

/* The generated view: arrangement, sections and player, rendered in the assistant turn. */

const ArrangementId = createContext<string | null>(null);

function ArrangementView({ id, children }: { id: string; children: ReactNode }) {
  const { draft, take, task, error, generate, send, retired } = useSession();
  if (!draft || draft.id !== id) {
    const old = retired[id];
    return old ? <RetiredView retired={old} current={draft?.number} /> : null;
  }
  const total = totalSeconds(draft.plan);
  const stale = take ? !samePlan(take.plan, draft.plan) : false;
  const rendering = task === "render";
  const sectionNames = names(draft.plan);
  const hints = take && !stale
    ? [`Play from the ${sectionNames.find((n) => /drop|chorus|hook/.test(n)) ?? sectionNames.at(-1)}`, "Pause"]
    : [`Set the ${sectionNames[0]} to ${draft.plan.chunks[0].duration_ms / 1000 > 4 ? 4 : 6} seconds`, "Generate the audio"];

  return (
    <ArrangementId.Provider value={id}>
      <section className="arrangement" aria-label={region(draft.number)}>
        <header className="arrangement-head">
          <h2>{region(draft.number)}</h2>
          <span className="numeric">{clock(total)} of 2:00{draft.preview ? " · sample" : ""}</span>
        </header>

        <Timeline plan={draft.plan} take={take} stale={stale} />

        <div className="sections">{children}</div>

        <footer className="arrangement-foot">
          {take ? <Player take={take} /> : <span className="muted">{rendering ? "Rendering…" : "No take yet"}</span>}
          <div className="actions">
            {take && (
              <a className="button" href={take.url} download={`dropmark-take-${take.number}.${take.preview ? "wav" : "mp3"}`}>Download</a>
            )}
            <button type="button" className={`button${!take || stale ? " primary" : ""}`} disabled={rendering}
              onClick={() => void generate().catch(() => undefined)}>
              {rendering ? "Rendering…" : take ? (stale ? "Render new take" : "Render again") : "Render take"}
            </button>
          </div>
        </footer>

        {(error || stale) && (
          <p className="note" data-error={error ? true : undefined} role="status">
            {error ?? `You changed the arrangement after take ${take?.number}. Render a new take to hear it.`}
          </p>
        )}

        <p className="hints">
          <span className="muted">Try</span>
          {hints.map((hint) => (
            <button key={hint} type="button" className="hint" disabled={task !== null} onClick={() => send(hint)}>{hint}</button>
          ))}
        </p>
      </section>
    </ArrangementId.Provider>
  );
}

/** A replaced arrangement folds down to its shape, so the history stays readable without live controls. */
function RetiredView({ retired, current }: { retired: Retired; current?: number }) {
  const labels = displayNames(retired.plan);
  return (
    <div className="retired" aria-label={`${region(retired.number)}, replaced`}>
      <div className="retired-strip" aria-hidden="true">
        {retired.plan.chunks.map((chunk, index) => (
          <span key={index} style={{ flexGrow: chunk.duration_ms }}>{labels[index]}</span>
        ))}
      </div>
      <p className="muted">
        {region(retired.number)} · {clock(totalSeconds(retired.plan))} · replaced{current ? ` by arrangement ${current}` : ""}
      </p>
    </div>
  );
}

function Timeline({ plan, take, stale }: { plan: Plan; take: Take | null; stale: boolean }) {
  const total = totalSeconds(plan);
  return (
    <div className="timeline" data-stale={stale || undefined}>
      <div className="lanes">
        {plan.chunks.map((chunk, index) => (
          <TimelineBlock key={index} plan={plan} index={index} take={take} />
        ))}
        {take && <Waveform take={take} planTotal={total} />}
      </div>
      <div className="ruler" aria-hidden="true">
        <span>0:00</span><span>{clock(total / 2)}</span><span>{clock(total)}</span>
      </div>
    </div>
  );
}

function TimelineBlock({ plan, index, take }: { plan: Plan; index: number; take: Take | null }) {
  const time = useAudioPlayerTime();
  const player = useAudioPlayer();
  const chunk = plan.chunks[index];
  const label = displayNames(plan)[index];
  const start = sectionStart(plan, index);
  const playing = !!take && player.isPlaying && time >= start && time < start + chunk.duration_ms / 1000;
  return (
    <div className="lane" data-playing={playing || undefined} style={{ flexGrow: chunk.duration_ms }}>
      <span className="lane-name">{label}</span>
      <span className="lane-time numeric">{chunk.duration_ms / 1000}s</span>
    </div>
  );
}

function Waveform({ take, planTotal }: { take: Take; planTotal: number }) {
  const player = useAudioPlayer();
  const time = useAudioPlayerTime();
  const ref = useRef<HTMLDivElement>(null);
  const length = player.duration && Number.isFinite(player.duration) ? player.duration : totalSeconds(take.plan);
  const progress = Math.min(1, time / length);
  const bars = take.peaks.length ? take.peaks : Array.from({ length: 120 }, () => 0.2);

  function seek(clientX: number) {
    const box = ref.current?.getBoundingClientRect();
    if (box) player.seek(Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * length);
  }

  const shape = bars.map((peak, i) => <rect key={i} x={i + 0.15} width="0.7" y={50 - peak * 44} height={peak * 88} />);
  return (
    <div ref={ref} className="wave" style={{ width: `${Math.min(100, (totalSeconds(take.plan) / planTotal) * 100)}%` }}
      role="slider" tabIndex={0} aria-label={`Seek take ${take.number}`}
      aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(time)}
      aria-valuetext={`${clock(time)} of ${clock(length)}`}
      onPointerDown={(event) => seek(event.clientX)}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") { event.preventDefault(); player.seek(Math.min(length, time + 1)); }
        if (event.key === "ArrowLeft") { event.preventDefault(); player.seek(Math.max(0, time - 1)); }
      }}>
      <svg viewBox={`0 0 ${bars.length} 100`} preserveAspectRatio="none" aria-hidden="true">
        <clipPath id={`played-${take.id}`}><rect width={progress * bars.length} height="100" /></clipPath>
        <g className="wave-rest">{shape}</g>
        <g className="wave-played" clipPath={`url(#played-${take.id})`}>{shape}</g>
      </svg>
      <span className="playhead" style={{ left: `${progress * 100}%` }} />
    </div>
  );
}

function SectionControl({ index }: { index: number }) {
  const { draft, task, setDuration, flash } = useSession();
  const id = useContext(ArrangementId);
  const chunk = draft?.id === id ? draft.plan.chunks[index] : undefined;
  if (!draft || !chunk) return null;
  const name = displayNames(draft.plan)[index];
  const seconds = chunk.duration_ms / 1000;
  const headroom = MAX_SECONDS - totalSeconds(draft.plan);
  const max = Math.min(MAX_SECONDS, seconds + headroom, Math.max(30, seconds + 10));
  const inputId = `${draft.id}-${index}`;

  return (
    <DurationTarget className="section" aria-label={`${name} duration`} value={seconds}
      style={{ "--i": index } as React.CSSProperties}
      onDuration={(value: number) => setDuration(index, value, "agent")}>
      {flash?.index === index && <span className="flash" key={flash.stamp} aria-hidden="true" />}
      <div className="section-text">
        <label htmlFor={inputId}>{name}</label>
        {chunk.positive_styles.length > 0 && <span className="muted">{chunk.positive_styles.slice(0, 4).join(", ")}</span>}
      </div>
      <input id={inputId} type="range" min={MIN_SECONDS} max={max} step={1} value={seconds}
        disabled={task === "render"} aria-valuetext={`${seconds} seconds`}
        onChange={(event) => { try { setDuration(index, Math.round(Number(event.target.value))); } catch { /* shown in the note */ } }} />
      <output htmlFor={inputId} className="numeric">{seconds}s</output>
    </DurationTarget>
  );
}

function Player({ take }: { take: Take }) {
  const player = useAudioPlayer();
  const time = useAudioPlayerTime();
  const length = player.duration && Number.isFinite(player.duration) ? player.duration : totalSeconds(take.plan);

  async function playFrom(seconds: number) {
    const audio = player.ref.current;
    if (!audio || !Number.isFinite(seconds) || seconds < 0) throw new Error("That is not a valid position.");
    if (Number.isFinite(audio.duration) && seconds >= audio.duration) throw new Error("That position is past the end of the take.");
    player.seek(seconds);
    await player.play();
  }

  return (
    <PlaybackTarget className="player" aria-label={`Take ${take.number} playback`} onPlayFrom={playFrom} onPause={player.pause}>
      <AudioPlayerButton />
      <span className="numeric">{clock(time)} / {clock(length)}</span>
    </PlaybackTarget>
  );
}

function TakeLoader() {
  const { take } = useSession();
  const { setActiveItem } = useAudioPlayer();
  useEffect(() => {
    void setActiveItem(take ? { id: take.id, src: take.url } : null);
  }, [take, setActiveItem]);
  return null;
}
