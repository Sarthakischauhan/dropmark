"use client";

import { createContext, useContext } from "react";
import type { Plan } from "../../lib/music";

export type Draft = { id: string; number: number; plan: Plan; keys: string[]; preview: boolean };
export type Take = { id: string; number: number; url: string; plan: Plan; preview: boolean; peaks: number[] };
export type Retired = { number: number; plan: Plan; view: string | null };
export type Loop = { takeId: string; start: number; end: number; label: string } | null;
export type Flash = { key: string; stamp: number } | null;
export type Task = "plan" | "render" | null;
export type Source = "agent" | "user";

export type Session = {
  live: boolean | null;
  draft: Draft | null;
  takes: Take[];
  take: Take | null;
  task: Task;
  error: string | null;
  retired: Record<string, Retired>;
  flash: Flash;
  loop: Loop;
  volume: number;
  speed: number;
  setVolume: (value: number) => void;
  setSpeed: (value: number) => void;
  view: string | null;
  setDuration: (index: number, seconds: number, source?: Source) => void;
  addStyle: (index: number, style: string, source?: Source) => void;
  removeStyle: (index: number, style: string, source?: Source) => void;
  addSection: (name: string, seconds: number, at: number, source?: Source) => void;
  removeSection: (index: number, source?: Source) => void;
  selectTake: (number: number, source?: Source) => void;
  setLoop: (loop: Loop) => void;
  generate: () => Promise<string>;
  send: (text: string) => void;
};

export const SessionContext = createContext<Session | null>(null);

export function useSession() {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useSession must be used inside Dropmark.");
  return session;
}

export const ArrangementId = createContext<string | null>(null);

export function useOwnDraft() {
  const { draft } = useSession();
  const id = useContext(ArrangementId);
  return draft && draft.id === id ? draft : null;
}
