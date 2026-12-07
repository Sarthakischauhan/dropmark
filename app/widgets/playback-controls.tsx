"use client";

import { useAudioPlayer } from "../elevenlabs-ui/audio-player";
import { SpeedTarget, VolumeTarget } from "./primitives";
import { useOwnDraft, useSession } from "./session";

export function PlaybackControls() {
  const draft = useOwnDraft();
  const { take, task, volume, speed, setVolume, setSpeed } = useSession();
  const player = useAudioPlayer();
  if (!draft) return null;
  const enabled = !!take && task !== "render";
  const changeVolume = (value: number) => {
    if (!enabled || !player.ref.current) throw new Error("Render a take first.");
    if (!Number.isFinite(value) || value < 0 || value > 100) throw new Error("Choose a volume from 0 to 100 percent.");
    player.ref.current.volume = value / 100;
    setVolume(value);
  };
  const changeSpeed = (value: number) => {
    if (!enabled || !player.ref.current) throw new Error("Render a take first.");
    if (!Number.isFinite(value) || value < 0.5 || value > 2) throw new Error("Choose a playback speed from 0.5 to 2.");
    player.setPlaybackRate(value);
    setSpeed(value);
  };
  return (
    <div className="playback-settings" aria-label="Playback settings">
      <VolumeTarget className="playback-setting" aria-label="Playback volume" value={volume} enabled={enabled} onChange={changeVolume}>
        <label htmlFor={`volume-${draft.id}`}>Volume <span>{volume}%</span></label>
        <input id={`volume-${draft.id}`} type="range" min="0" max="100" step="1" value={volume} disabled={!enabled} onChange={(event) => changeVolume(Number(event.target.value))} />
      </VolumeTarget>
      <SpeedTarget className="playback-setting" aria-label="Playback speed" value={speed} enabled={enabled} onChange={changeSpeed}>
        <label htmlFor={`speed-${draft.id}`}>Speed <span>{speed}×</span></label>
        <input id={`speed-${draft.id}`} type="range" min="0.5" max="2" step="0.05" value={speed} disabled={!enabled} onChange={(event) => changeSpeed(Number(event.target.value))} />
      </SpeedTarget>
      {!enabled && <span className="muted">Render a take to adjust playback.</span>}
    </div>
  );
}
