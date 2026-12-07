"use client";

import { useEffect, useState } from "react";
import { avatarGradient, avatarSeed } from "../lib/avatar";

export function useConversationAvatar(conversationId: string | null | undefined) {
  const [avatar, setAvatar] = useState<{ from: string; to: string } | null>(null);
  useEffect(() => {
    if (!conversationId) return;
    let live = true;
    void avatarGradient(avatarSeed(conversationId)).then((next) => { if (live) setAvatar(next); });
    return () => { live = false; };
  }, [conversationId]);
  return avatar;
}
