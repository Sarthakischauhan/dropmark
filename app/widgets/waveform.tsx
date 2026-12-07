"use client";

import { useRef } from "react";
import { clock, totalSeconds } from "../../lib/music";
import { useAudioPlayer, useAudioPlayerTime } from "../elevenlabs-ui/audio-player";
import { type Take } from "./session";

export function Waveform({ take, planTotal }: { take: Take; planTotal: number }) {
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
