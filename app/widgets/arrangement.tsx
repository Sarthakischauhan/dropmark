"use client";

import type { ReactNode } from "react";
import { clock, totalSeconds, type Plan } from "../../lib/music";
import { displayNames, region } from "./names";
import { ArrangementId, useSession, type Retired, type Session } from "./session";

/**
 * The container every arrangement reply renders. It is a labelled <section>, which is what lets the
 * UI SDK tell "Arrangement 1 > Intro duration" from "Arrangement 2 > Intro duration".
 */
export function Arrangement({ id, view, children }: { id: string; view: string; children: ReactNode }) {
  const session = useSession();
  const { draft, take, error, retired } = session;
  if (!draft || draft.id !== id) {
    const old = retired[id];
    return old && old.view === view ? <RetiredView retired={old} current={draft?.number} /> : null;
  }
  // An earlier copy of the live arrangement: the widget has moved down to the newest reply.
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

/** A replaced arrangement folds down to its shape, so the history stays readable without live controls. */
function RetiredView({ retired, current }: { retired: Retired; current?: number }) {
  return (
    <div className="retired" aria-label={`${region(retired.number)}, replaced`}>
      <Strip plan={retired.plan} />
      <p className="muted">
        {region(retired.number)} · {clock(totalSeconds(retired.plan))} · replaced{current ? ` by arrangement ${current}` : ""}
      </p>
    </div>
  );
}

function Strip({ plan }: { plan: Plan }) {
  const labels = displayNames(plan);
  return (
    <div className="retired-strip" aria-hidden="true">
      {plan.chunks.map((chunk, index) => <span key={index} style={{ flexGrow: chunk.duration_ms }}>{labels[index]}</span>)}
    </div>
  );
}
