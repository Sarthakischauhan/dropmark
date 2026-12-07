"use client";

import { useAudioPlayer, useAudioPlayerTime } from "../elevenlabs-ui/audio-player";
import { type Take } from "./session";

export function Lane({ index, label, seconds, start, take }: { index: number; label: string; seconds: number; start: number; take: Take | null }) {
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
