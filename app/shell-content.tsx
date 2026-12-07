"use client";

import { ChatComposer, Message, WidgetProvider, useMessages, useStickToBottom, useTheme, useThread } from "@sarchauhan/chat";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MessageSquare, Plus } from "lucide-react";
import { Sidebar, SidebarContent, SidebarHeader, SidebarTrigger, useSidebar } from "../components/ui/sidebar";
import { widgets } from "./widgets/catalog";
import { useSession } from "./widgets/session";
import { Home } from "./home";
import { useConversationAvatar } from "./use-conversation-avatar";

export function ShellContent({ onReset, sendRef }: { onReset: () => void; sendRef: React.MutableRefObject<(text: string) => void> }) {
  const { resolvedTheme } = useTheme();
  const { setOpenMobile } = useSidebar();
  const { sendMessage, isSending, status, messages } = useMessages();
  const { createThread, activeThreadId } = useThread();
  const { live, task } = useSession();
  const feedRef = useRef<HTMLElement>(null);
  const [multiline, setMultiline] = useState(false);
  const home = messages.length === 0;
  useEffect(() => {
    if (!document.querySelector<HTMLTextAreaElement>(".dock textarea")?.value) setMultiline(false);
  }, [messages]);
  const { scrollToBottom } = useStickToBottom(feedRef, { resetKey: `${activeThreadId ?? ""}:${home ? "home" : "feed"}` });
  useLayoutEffect(() => { if (status === "submitted") scrollToBottom(); }, [status, scrollToBottom]);

  sendRef.current = (text: string) => { void sendMessage({ text }); };
  const avatar = useConversationAvatar(activeThreadId);

  const respondToWidget = useCallback(async (response: { label?: string; actionId?: string; value?: unknown }) => {
    const text = response.label ?? response.actionId ?? (typeof response.value === "string" ? response.value : JSON.stringify(response.value));
    if (text?.trim()) await sendMessage({ text });
  }, [sendMessage]);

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
  const caption = task === "render" ? "Rendering with ElevenLabs Music…"
    : thinking ? "Working…" : "";

  return (
    <>
      <Sidebar>
        <SidebarHeader className="sidebar-head">
          <div className="brand"><span className="brand-mark" aria-hidden="true" /><strong>Dropmark</strong></div>
          <SidebarTrigger className="sidebar-close" aria-label="Close navigation" />
        </SidebarHeader>
        <SidebarContent className="studio-sidebar-content">
          <button type="button" className="sidebar-new" disabled={thinking} onClick={() => { onReset(); void createThread(); setOpenMobile(false); }}>
            <Plus size={16} /> <span>New track</span>
          </button>
          <nav className="sidebar-nav" aria-label="Current session">
            <p>Current session</p>
            <button type="button" className="sidebar-session" onClick={() => { setOpenMobile(false); if (home) document.querySelector<HTMLTextAreaElement>(".dock textarea")?.focus(); else scrollToBottom(); }}>
              <MessageSquare size={16} /><span>{home ? "Start a track" : "Current track"}</span>
            </button>
          </nav>
        </SidebarContent>
      </Sidebar>
      <div className="studio-main" data-home={home || undefined}>
      <header className="topbar">
        <SidebarTrigger className="menu-button" aria-label="Toggle navigation" />
        <span className="topbar-title">{home ? "New track" : "Current track"}</span>
        <div className="topbar-right">
          {live !== null && (
            <span className="mode" title={live ? "ElevenLabs API key configured" : "Set ELEVENLABS_API_KEY to enable music generation"}>
              <span className="mode-dot" data-live={live} aria-hidden="true" />{live ? "ElevenLabs configured" : "Music not configured"}
            </span>
          )}
        </div>
      </header>

      <WidgetProvider widgets={widgets} respondToWidget={respondToWidget} disabled={isSending}>
        <main ref={feedRef} className="canvas chat-root" data-theme={resolvedTheme}
          style={avatar ? { "--avatar-from": avatar.from, "--avatar-to": avatar.to } as React.CSSProperties : undefined}>
          {home ? <Home onSelect={(text) => { void sendMessage({ text }); }} disabled={thinking} /> : <div className="feed"><Message /></div>}
        </main>
      </WidgetProvider>

      <div className="dock chat-root" data-theme={resolvedTheme} data-multiline={multiline || undefined}
        onInput={(event) => {
          const input = event.target;
          if (!(input instanceof HTMLTextAreaElement)) return;
          if (!input.value) { setMultiline(false); return; }
          const style = getComputedStyle(input);
          const lineHeight = parseFloat(style.lineHeight);
          const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
          const height = input.style.height;
          input.style.height = "0px";
          const contentHeight = input.scrollHeight - padding;
          input.style.height = height;
          setMultiline(input.value.includes("\n") || contentHeight > lineHeight * 1.5);
        }}>
        <ChatComposer
          showModelSelector={false}
          showAttachments={false}
          placeholder={home ? "Describe a track..." : "Say what to change"}
          inputLabel="Message Dropmark"
        />
        <p className="caption" role="status" aria-live="polite">{caption}</p>
      </div>
      </div>
    </>
  );
}
