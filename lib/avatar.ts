/**
 * vercel/avatar's gradient (github.com/vercel/avatar, MIT): sum the SHA-1 bytes of a seed,
 * take that mod 360 as the hue, and run hsl(h 95% 50%) to its triad hsl(h+120 95% 50%).
 * The seed here is the timestamp a conversation started, saved per conversation id.
 */

const STORE = "dropmark-avatar-seeds";

function readSeeds(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function avatarSeed(conversationId: string) {
  const seeds = readSeeds();
  if (seeds[conversationId]) return seeds[conversationId];
  const seed = String(Date.now());
  try {
    localStorage.setItem(STORE, JSON.stringify({ ...seeds, [conversationId]: seed }));
  } catch {
    /* storage unavailable: the avatar still holds for this page's lifetime */
  }
  return seed;
}

export async function avatarGradient(seed: string) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(seed));
  const hue = new Uint8Array(digest).reduce((sum, byte) => sum + byte, 0) % 360;
  return { from: `hsl(${hue} 95% 50%)`, to: `hsl(${(hue + 120) % 360} 95% 50%)` };
}
