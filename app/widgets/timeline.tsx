"use client";

import { useRef } from "react";
import { clock, sectionStart, totalSeconds } from "../../lib/music";
import { useAudioPlayer, useAudioPlayerTime } from "../elevenlabs-ui/audio-player";
import { displayNames } from "./names";
import { useOwnDraft, useSession, type Take } from "./session";

/** The arrangement at a glance: lanes sized by duration, the take's waveform, playhead and loop region. */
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

function Lane({ index, label, seconds, start, take }: { index: number; label: string; seconds: number; start: number; take: Take | null }) {
  const time = useAudioPlayerTime();
  const player = useAudioPlayer();
  const playing = !!take && player.isPlaying && time >= start && time < start + seconds;
  return (
    <div className="lane" data-playing={playing || undefined} style={{ flexGrow: seconds, "--i": index } as React.CSSProperties}>
      <span className="lane-name">{label}</span>
      <span className="lane-time numeric">{seconds}s</span>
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
