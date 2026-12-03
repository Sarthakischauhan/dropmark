"use client";

import { clock, totalSeconds } from "../../lib/music";
import { TakesTarget } from "./primitives";
import { useOwnDraft, useSession } from "./session";

/** Every take rendered for this arrangement, newest first. Picking one loads it into the player. */
export function Takes() {
  const draft = useOwnDraft();
  const { takes, take, selectTake, task, flash } = useSession();
  if (!draft || takes.length === 0) return null;
  const pulse = flash?.key === "takes" ? flash.stamp : null;

  return (
    <TakesTarget className="takes" aria-label="Takes" value={take?.number ?? 0} takes={takes.map((t) => t.number)}
      onSelect={(number: number) => selectTake(number, "agent")}>
      {pulse && <span className="flash" key={pulse} aria-hidden="true" />}
      <h3>Takes</h3>
      <ol>
        {[...takes].reverse().map((t) => {
          const matches = JSON.stringify(t.plan) === JSON.stringify(draft.plan);
          return (
            <li key={t.id}>
              <button type="button" className="take" aria-pressed={t.id === take?.id} disabled={task === "render"}
                onClick={() => selectTake(t.number)}>
                <span className="take-dot" aria-hidden="true" />
                <span>Take {t.number}</span>
                <span className="muted numeric">{clock(totalSeconds(t.plan))}</span>
                <span className="muted">{matches ? "current arrangement" : "earlier edit"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </TakesTarget>
  );
}
