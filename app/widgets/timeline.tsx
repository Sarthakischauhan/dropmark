"use client";

import { clock, sectionStart, totalSeconds } from "../../lib/music";
import { Lane } from "./lane";
import { Waveform } from "./waveform";
import { displayNames } from "./names";
import { useOwnDraft, useSession } from "./session";

export function Timeline() {
  const draft = useOwnDraft();
  const { take, loop } = useSession();
  if (!draft) return null;
  const total = totalSeconds(draft.plan);
  const labels = displayNames(draft.plan);
  const stale = take ? JSON.stringify(take.plan) !== JSON.stringify(draft.plan) : false;
  const looping = loop && take && loop.takeId === take.id ? loop : null;

  return (
    <div className="timeline" data-stale={stale || undefined}>
      <div className="lanes">
        {draft.plan.chunks.map((chunk, index) => (
          <Lane key={draft.keys[index]} index={index} label={labels[index]} seconds={chunk.duration_ms / 1000}
            start={sectionStart(draft.plan, index)} take={take} />
        ))}
        {looping && (
          <span className="loop-region" aria-hidden="true"
            style={{ left: `${(looping.start / total) * 100}%`, width: `${((looping.end - looping.start) / total) * 100}%` }}>
            <span>Loop</span>
          </span>
        )}
        {take && <Waveform take={take} planTotal={total} />}
      </div>
      <div className="ruler" aria-hidden="true">
        <span>0:00</span><span>{clock(total / 2)}</span><span>{clock(total)}</span>
      </div>
    </div>
  );
}
