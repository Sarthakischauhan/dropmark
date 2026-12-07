"use client";

import { useEffect } from "react";
import { useAudioPlayer } from "./elevenlabs-ui/audio-player";
import { useSession } from "./widgets/session";

export function TakeLoader() {
  const { take } = useSession();
  const { setActiveItem } = useAudioPlayer();
  useEffect(() => {
    void setActiveItem(take ? { id: take.id, src: take.url } : null);
  }, [take, setActiveItem]);
  return null;
}
