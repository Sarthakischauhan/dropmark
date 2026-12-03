"use client";

/**
 * Dropmark: the Chat SDK shell, the session state the widgets read, and the adapter that turns each
 * chat command into a UI SDK action on a widget. The widgets themselves live in ./widgets.
 */
import {
  ChatComposer, ChatContextProvider, Message, ThemeProvider, WidgetProvider,
  createJsonRenderPart, useMessages, useStickToBottom, useTheme, useThread,
  type ChatAdapter, type ChatMessage,
} from "@sarchauhan/chat";
import { createBrowserUiTools } from "@sarchauhan/chat/generative-ui";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { AudioPlayerProvider, useAudioPlayer } from "./elevenlabs-ui/audio-player";
import { clock, newSection, planSchema, sectionStart, totalSeconds, type Plan } from "../lib/music";
import { parse, vocabulary, type Command } from "../lib/commands";
import { peaks } from "../lib/waveform";
import { avatarGradient, avatarSeed } from "../lib/avatar";
import { arrangementSpec, widgets } from "./widgets/catalog";
import { displayNames, findSection, lowerNames, refs, theName } from "./widgets/names";
import { agentActions } from "./widgets/primitives";
import {
  SessionContext, useSession,
  type Draft, type Flash, type Loop, type Retired, type Session, type Source, type Take, type Task,
} from "./widgets/session";

/* Talking to /api/music */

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

const actionResult = z.object({ ok: z.boolean(), error: z.object({ message: z.string() }).optional() });
type UiTools = NonNullable<Parameters<ChatAdapter["sendMessage"]>[0]["uiTools"]>;

/** One UI SDK step against one control, by path ref. Throws the control's own error if it refuses. */
async function act(tools: UiTools, ref: string, action: string, args: unknown[] = []) {
  const result = actionResult.parse(await tools.ui_act({ steps: [{ ref, action, args }] }));
  if (!result.ok) throw new Error(result.error?.message ?? "That control did not respond.");
}

const samePlan = (a: Plan, b: Plan) => JSON.stringify(a) === JSON.stringify(b);
const article = (word: string) => (/^[aeiou]/i.test(word) ? "an" : "a");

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
  const [takes, setTakes] = useState<Take[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [task, setTask] = useState<Task>(null);
  const [error, setError] = useState<string | null>(null);
  const [retired, setRetired] = useState<Record<string, Retired>>({});
  const [flash, setFlash] = useState<Flash>(null);
  const [loop, setLoop] = useState<Loop>(null);
  const [view, setViewState] = useState<string | null>(null);
  const viewRef = useRef<string | null>(null);
  const setView = useCallback((next: string | null) => { viewRef.current = next; setViewState(next); }, []);
  const [uiTools, setUiTools] = useState<ReturnType<typeof createBrowserUiTools>>();
  const sendRef = useRef<(text: string) => void>(() => undefined);

  const draftRef = useRef<Draft | null>(null);
  const takesRef = useRef<Take[]>([]);
  const activeRef = useRef<Take | null>(null);
  const rendering = useRef(false);
  const request = useRef<AbortController | null>(null);
  const arrangements = useRef(0);

  const take = takes.find((t) => t.id === activeTakeId) ?? null;
  activeRef.current = take;

  useEffect(() => {
    setUiTools(createBrowserUiTools({
      allow: ({ component, action }) => agentActions[component]?.includes(action) ?? false,
    }));
    fetch("/api/music").then((r) => r.json()).then((body) => setLive(body?.live === true)).catch(() => setLive(false));
    return () => {
      request.current?.abort();
      takesRef.current.forEach((t) => URL.revokeObjectURL(t.url));
    };
  }, []);

  const commitDraft = useCallback((next: Draft | null) => { draftRef.current = next; setDraft(next); }, []);
  const commitTakes = useCallback((next: Take[]) => { takesRef.current = next; setTakes(next); }, []);

  /** Every edit goes through here: validate against the plan schema, commit, and pulse what changed. */
  const update = useCallback((change: (current: Draft) => Draft, pulse?: string) => {
    const current = draftRef.current;
    if (!current) throw new Error("Describe a track first.");
    if (rendering.current) throw new Error("Wait for the take to finish rendering.");
    const next = change(current);
    const plan = planSchema.safeParse(next.plan);
    if (!plan.success) {
      const total = next.plan.chunks.reduce((sum, c) => sum + c.duration_ms, 0);
      const message = total > 120000 ? "Tracks can be up to 2:00. Shorten another section first." : plan.error.issues[0]?.message ?? "That change is not valid.";
      setError(message);
      throw new Error(message);
    }
    commitDraft({ ...next, plan: plan.data });
    setError(null);
    if (pulse) setFlash({ key: pulse, stamp: Date.now() });
  }, [commitDraft]);

  const setChunk = (d: Draft, index: number, change: (c: Plan["chunks"][number]) => Plan["chunks"][number]): Draft =>
    ({ ...d, plan: { chunks: d.plan.chunks.map((c, i) => (i === index ? change(c) : c)) } });

  const setDuration = useCallback((index: number, seconds: number, source: Source = "user") => {
    update((d) => setChunk(d, index, (c) => ({ ...c, duration_ms: seconds * 1000 })),
      source === "agent" ? `duration:${draftRef.current?.keys[index]}` : undefined);
  }, [update]);

  const addStyle = useCallback((index: number, style: string, source: Source = "user") => {
    const chunk = draftRef.current?.plan.chunks[index];
    if (chunk?.positive_styles.some((s) => s.toLowerCase() === style.toLowerCase())) {
      throw new Error(`It already has ${style}.`);
    }
    update((d) => setChunk(d, index, (c) => ({ ...c, positive_styles: [...c.positive_styles, style] })),
      source === "agent" ? `styles:${draftRef.current?.keys[index]}` : undefined);
  }, [update]);

  const removeStyle = useCallback((index: number, style: string, source: Source = "user") => {
    const chunk = draftRef.current?.plan.chunks[index];
    const match = chunk?.positive_styles.find((s) => s.toLowerCase() === style.toLowerCase());
    if (!chunk || !match) throw new Error(`That section has no “${style}” style.`);
    update((d) => setChunk(d, index, (c) => ({ ...c, positive_styles: c.positive_styles.filter((s) => s !== match) })),
      source === "agent" ? `styles:${draftRef.current?.keys[index]}` : undefined);
  }, [update]);

  const addSection = useCallback((name: string, seconds: number, at: number) => {
    const key = crypto.randomUUID();
    update((d) => {
      const chunks = [...d.plan.chunks];
      const keys = [...d.keys];
      chunks.splice(at, 0, newSection(name, seconds));
      keys.splice(at, 0, key);
      return { ...d, plan: { chunks }, keys };
    }, `row:${key}`);
  }, [update]);

  const removeSection = useCallback((index: number) => {
    if ((draftRef.current?.plan.chunks.length ?? 0) <= 1) throw new Error("An arrangement needs at least one section.");
    update((d) => ({
      ...d,
      plan: { chunks: d.plan.chunks.filter((_, i) => i !== index) },
      keys: d.keys.filter((_, i) => i !== index),
    }));
  }, [update]);

  const selectTake = useCallback((number: number, source: Source = "user") => {
    const next = takesRef.current.find((t) => t.number === number);
    if (!next) throw new Error(`There is no take ${number}.`);
    setActiveTakeId(next.id);
    setLoop(null);
    if (source === "agent") setFlash({ key: "takes", stamp: Date.now() });
  }, []);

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
      const number = takesRef.current.length + 1;
      const next: Take = {
        id: crypto.randomUUID(), number, url: URL.createObjectURL(blob), plan: current.plan,
        preview: blob.type === "audio/wav", peaks: await peaks(blob),
      };
      commitTakes([...takesRef.current, next]);
      setActiveTakeId(next.id);
      setLoop(null);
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
  }, [commitTakes]);

  const clearTakes = useCallback(() => {
    takesRef.current.forEach((t) => URL.revokeObjectURL(t.url));
    commitTakes([]);
    setActiveTakeId(null);
    setLoop(null);
  }, [commitTakes]);

  const reset = useCallback(() => {
    request.current?.abort();
    clearTakes();
    commitDraft(null);
    setError(null);
    setRetired({});
    setFlash(null);
    setView(null);
    arrangements.current = 0;
  }, [clearTakes, commitDraft, setView]);

  /* Commands → UI SDK actions. Every edit is a ui_act step on a widget control, never a direct state write. */

  const run = useCallback(async (command: Command, tools: UiTools | undefined, signal?: AbortSignal): Promise<ChatMessage> => {
    const d = draftRef.current;
    const needDraft = () => { if (!d) throw new Error("Describe a track first, then shape it."); return d; };
    const needTools = () => { if (!tools) throw new Error("The controls are still loading. Try again in a moment."); return tools; };
    /** Reply with a fresh view of the live arrangement, so the widget follows the conversation down. */
    const withWidget = (text: string, keepView = false) => {
      const current = draftRef.current;
      if (!current) return reply(text);
      const next = keepView ? current.id : `${current.id}~${crypto.randomUUID().slice(0, 8)}`;
      setView(next);
      return reply(text, [createJsonRenderPart(next, arrangementSpec(current.id, next))]);
    };
    const staleNote = () => {
      const t = activeRef.current;
      return t && draftRef.current && !samePlan(t.plan, draftRef.current.plan) ? " Render a new take to hear it." : "";
    };

    switch (command.kind) {
      case "help":
        return reply(`Here is what I understand:\n\n${vocabulary.map(({ say, does }) => `- **${say}**: ${does.toLowerCase()}`).join("\n")}`);

      case "duration": {
        const draft = needDraft();
        const { name } = findSection(draft.plan, command.section);
        await act(needTools(), refs.duration(draft.number, name), "setValue", [command.seconds]);
        return withWidget(`${name} is ${command.seconds} seconds now.${staleNote()}`);
      }

      case "add-style": {
        const draft = needDraft();
        const { name } = findSection(draft.plan, command.section);
        await act(needTools(), refs.styles(draft.number, name), "addStyle", [command.style]);
        return withWidget(`Added ${command.style} to ${theName(name)}.${staleNote()}`);
      }

      case "remove-style": {
        const draft = needDraft();
        const { index, name } = findSection(draft.plan, command.section);
        const styles = draft.plan.chunks[index].positive_styles;
        const match = styles.find((s) => s.toLowerCase() === command.style)
          ?? styles.find((s) => s.toLowerCase().includes(command.style));
        if (!match) throw new Error(`The ${name.toLowerCase()} has no “${command.style}” style. It has ${styles.join(", ") || "none"}.`);
        await act(needTools(), refs.styles(draft.number, name), "removeStyle", [match]);
        return withWidget(`Removed ${match} from ${theName(name)}.${staleNote()}`);
      }

      case "add-section": {
        const draft = needDraft();
        let at = draft.plan.chunks.length;
        let where = "at the end";
        if (command.position.where !== "end") {
          const { index, name } = findSection(draft.plan, command.position.section);
          at = command.position.where === "before" ? index : index + 1;
          where = `${command.position.where} ${theName(name)}`;
        }
        await act(needTools(), refs.sections(draft.number), "addSection", [command.name, command.seconds, at]);
        return withWidget(`Added ${article(command.name)} ${command.seconds}-second ${command.name} ${where}.${staleNote()}`);
      }

      case "remove-section": {
        const draft = needDraft();
        const { index, name } = findSection(draft.plan, command.section);
        await act(needTools(), refs.sections(draft.number), "removeSection", [index]);
        return withWidget(`Removed ${theName(name)}.${staleNote()}`);
      }

      case "render": {
        needDraft();
        const result = await generate();
        return result ? withWidget(result) : reply("Rendering stopped.");
      }

      case "take": {
        const draft = needDraft();
        await act(needTools(), refs.takes(draft.number), "setValue", [command.number]);
        return withWidget(`Switched to take ${command.number}.`);
      }

      case "play": case "pause": case "loop": case "unloop": {
        const draft = needDraft();
        const t = activeRef.current;
        if (!t) throw new Error("Render a take first, then I can play it.");
        const ref = refs.playback(draft.number, t.number);
        if (command.kind === "pause") { await act(needTools(), ref, "pause"); return withWidget("Paused."); }
        if (command.kind === "unloop") { await act(needTools(), ref, "clearLoop"); return withWidget("Stopped looping. Playback continues."); }
        if (command.kind === "loop") {
          const { index, name } = findSection(t.plan, command.section);
          const start = sectionStart(t.plan, index);
          const end = start + t.plan.chunks[index].duration_ms / 1000;
          await act(needTools(), ref, "loopSection", [start, end, name]);
          return withWidget(`Looping ${theName(name)}, ${clock(start)} to ${clock(end)}. Say “stop looping” to let it run.`);
        }
        let seconds = 0;
        let where = "the start";
        if (command.from && "seconds" in command.from) { seconds = command.from.seconds; where = clock(seconds); }
        if (command.from && "section" in command.from) {
          const { index, name } = findSection(t.plan, command.from.section);
          seconds = sectionStart(t.plan, index);
          where = `${theName(name)} at ${clock(seconds)}`;
        }
        await act(needTools(), ref, "playFrom", [seconds]);
        return withWidget(`Playing take ${t.number} from ${where}.`);
      }

      case "compose": {
        if (rendering.current) throw new Error("Wait for the current take to finish.");
        setTask("plan");
        const response = await callMusic({ action: "plan", prompt: command.prompt }, signal);
        const body = await response.json();
        const plan = planSchema.parse(body.plan);
        const previous = draftRef.current;
        arrangements.current += 1;
        const next: Draft = {
          id: crypto.randomUUID(), number: arrangements.current, plan,
          keys: plan.chunks.map(() => crypto.randomUUID()), preview: body.preview === true,
        };
        const lastView = viewRef.current;
        if (previous) setRetired((all) => ({ ...all, [previous.id]: { number: previous.number, plan: previous.plan, view: lastView } }));
        clearTakes();
        commitDraft(next);
        setError(null);
        const sections = displayNames(plan).map((n) => n.toLowerCase());
        return withWidget(`Here is a ${clock(totalSeconds(plan))} sketch: ${sections.join(", ")}. Shape it, then render a take.`, true);
      }

      case "unknown": {
        const names = d ? lowerNames(d.plan) : null;
        return reply(names
          ? `Try “Set ${theName(names[0])} to 4 seconds”, “Add a bridge after ${theName(names[Math.min(1, names.length - 1)])}”, or “Render the take”. Say “help” for everything.`
          : "Describe a track to start, like “Make a 20-second synthwave track with a punchy drop”. Say “help” for every command.");
      }
    }
  }, [clearTakes, commitDraft, generate, setView]);

  const adapter = useMemo<ChatAdapter>(() => ({
    // Each new conversation starts empty. The SDK only clears the feed on a thread switch
    // when the adapter can load messages.
    async loadMessages() { return []; },
    async *sendMessage({ message, signal, uiTools: tools }) {
      const text = message.parts.map((part) => part.type === "text" && typeof part.text === "string" ? part.text : "").join(" ").trim();
      try {
        yield await run(parse(text), tools, signal);
      } catch (cause) {
        if (!signal?.aborted) yield reply(cause instanceof Error ? cause.message : "Something went wrong. Try again.");
      } finally {
        setTask((current) => (current === "plan" ? null : current));
      }
    },
  }), [run]);

  const session: Session = {
    live, draft, takes, take, task, error, retired, flash, loop, view,
    setDuration, addStyle, removeStyle, addSection, removeSection, selectTake, setLoop, generate,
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
    : thinking ? "Working…" : "";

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
  { label: "Pop song", prompt: "Make a 40-second pop song with two verses and two choruses" },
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

function TakeLoader() {
  const { take } = useSession();
  const { setActiveItem } = useAudioPlayer();
  useEffect(() => {
    void setActiveItem(take ? { id: take.id, src: take.url } : null);
  }, [take, setActiveItem]);
  return null;
}
