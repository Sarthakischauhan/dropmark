"use client";

import { useEffect } from "react";
import { clock, totalSeconds } from "../../lib/music";
import { AudioPlayerButton, useAudioPlayer, useAudioPlayerTime } from "../elevenlabs-ui/audio-player";
import { PlaybackTarget } from "./primitives";
import { useSession, type Take } from "./session";
import { Meter } from "./meter";

export function Player({ take }: { take: Take }) {
  const player = useAudioPlayer();
  const time = useAudioPlayerTime();
  const { loop, setLoop } = useSession();
  const length = player.duration && Number.isFinite(player.duration) ? player.duration : totalSeconds(take.plan);
  const looping = loop && loop.takeId === take.id ? loop : null;

  useEffect(() => {
    if (looping && player.isPlaying && (time >= looping.end - 0.04 || time < looping.start - 0.25)) player.seek(looping.start);
  }, [looping, player, time]);

  async function playFrom(seconds: number) {
    const audio = player.ref.current;
    if (!audio || !Number.isFinite(seconds) || seconds < 0) throw new Error("That is not a valid position.");
    if (Number.isFinite(audio.duration) && seconds >= audio.duration) throw new Error("That position is past the end of the take.");
    player.seek(seconds);
    await player.play();
  }

  return (
    <PlaybackTarget className="player" aria-label={`Take ${take.number} playback`}
      onPlayFrom={playFrom}
      onPause={player.pause}
      onLoop={async (start: number, end: number, label: string) => {
        if (!(end > start) || start < 0 || end > length + 0.5) throw new Error("That loop is outside the take.");
        setLoop({ takeId: take.id, start, end, label });
        await playFrom(start);
      }}
      onClearLoop={() => setLoop(null)}>
      <AudioPlayerButton />
      <div className="player-readout">
        <span className="numeric">{clock(time)} / {clock(length)}</span>
        <span className="muted">Take {take.number}{looping ? ` · looping ${looping.label.toLowerCase()}` : ""}</span>
      </div>
      <Meter />
    </PlaybackTarget>
  );
}
