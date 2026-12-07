"use client";

import type { ReactNode } from "react";
import { clock, totalSeconds } from "../../lib/music";
import { region } from "./names";
import { RetiredView } from "./retired-view";
import { ArrangementId, useSession, type Session } from "./session";

export function Arrangement({ id, view, children }: { id: string; view: string; children: ReactNode }) {
  const session = useSession();
  const { draft, take, error, retired } = session;
  if (!draft || draft.id !== id) {
    const old = retired[id];
    return old && old.view === view ? <RetiredView retired={old} current={draft?.number} /> : null;
  }
  if (session.view !== view) return null;
  const first = view === id;
  const total = totalSeconds(draft.plan);
  const stale = take ? JSON.stringify(take.plan) !== JSON.stringify(draft.plan) : false;

  return (
    <ArrangementId.Provider value={id}>
      <section className="arrangement" aria-label={region(draft.number)} data-continued={first ? undefined : true}>
        <header className="arrangement-head">
          <h2>{region(draft.number)}</h2>
          <span className="numeric">{clock(total)} of 2:00{draft.preview ? " · sample" : ""}</span>
        </header>

        {children}

        {(error || stale) && (
          <p className="note" data-error={error ? true : undefined} role="status">
            {error ?? staleNote(session)}
          </p>
        )}

      </section>
    </ArrangementId.Provider>
  );
}

function staleNote({ draft, take, takes }: Session) {
  const current = draft && takes.find((t) => JSON.stringify(t.plan) === JSON.stringify(draft.plan));
  return current
    ? `Take ${take?.number} is from an earlier edit. Take ${current.number} matches the arrangement.`
    : `You changed the arrangement after take ${take?.number}. Render a new take to hear it.`;
}
