
export type Position = { where: "before" | "after"; section: string } | { where: "end" };

export type Command =
  | { kind: "compose"; prompt: string }
  | { kind: "duration"; section: string; seconds: number }
  | { kind: "add-style"; section: string; style: string }
  | { kind: "remove-style"; section: string; style: string }
  | { kind: "add-section"; name: string; seconds: number; position: Position }
  | { kind: "remove-section"; section: string }
  | { kind: "render" }
  | { kind: "play"; from?: { section: string } | { seconds: number } }
  | { kind: "volume"; value: number }
  | { kind: "speed"; value: number }
  | { kind: "pause" }
  | { kind: "loop"; section: string }
  | { kind: "unloop" }
  | { kind: "take"; number: number }
  | { kind: "help" }
  | { kind: "unknown" };

const SECONDS = String.raw`(\d+)\s*-?\s*(?:s|secs?|seconds?)`;
const the = String.raw`(?:the\s+)?`;

export const vocabulary: { say: string; does: string }[] = [
  { say: "Make a 30-second lo-fi loop", does: "Draft a new arrangement" },
  { say: "Set the intro to 4 seconds", does: "Resize a section" },
  { say: "Add a 6-second bridge after the verse", does: "Insert a section" },
  { say: "Remove the build", does: "Delete a section" },
  { say: "Add vinyl crackle to the intro", does: "Add a style to a section" },
  { say: "Remove synth bass from the drop", does: "Remove a style" },
  { say: "Render the take", does: "Render audio for the arrangement" },
  { say: "Play from the drop", does: "Play from a section or a time" },
  { say: "Loop the chorus", does: "Loop one section" },
  { say: "Stop looping / Pause", does: "Stop the loop or playback" },
  { say: "Switch to take 1", does: "Compare takes" },
  { say: "Set volume to 70%", does: "Set playback volume (0–100%)" },
  { say: "Set playback speed to 1.25x", does: "Set playback speed (0.5–2x), without changing the arrangement" },
];

export function parse(input: string): Command {
  const text = input.trim();
  const c = text.toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim();
  let m: RegExpExecArray | null;

  if (/^(?:help|commands|what can (?:you|i) (?:do|say))$/.test(c)) return { kind: "help" };
  if ((m = /^(?:set|change) (?:the )?(?:playback )?volume to (\d+(?:\.\d+)?)(?:\s*(?:%|percent))?$/.exec(c))) return { kind: "volume", value: Number(m[1]) };
  if ((m = /^(?:set|change) (?:the )?playback speed to (\d+(?:\.\d+)?)(?:\s*x)?$/.exec(c))) return { kind: "speed", value: Number(m[1]) };

  if ((m = new RegExp(String.raw`^(?:set|make|change) ${the}(.+?)(?: duration)?(?: to)? ${SECONDS}$`).exec(c))) {
    return { kind: "duration", section: m[1], seconds: Number(m[2]) };
  }

  if ((m = new RegExp(String.raw`^(?:add|insert) an? (?:(\d+)\s*-?\s*(?:s|secs?|seconds?) )?([a-z][a-z0-9 -]*?)(?: section)?(?: (before|after) ${the}(.+?))?(?: (?:of|for|lasting) ${SECONDS})?$`).exec(c))) {
    const seconds = Number(m[1] ?? m[5] ?? 6);
    const position: Position = m[3] ? { where: m[3] as "before" | "after", section: m[4] } : { where: "end" };
    return { kind: "add-section", name: m[2], seconds, position };
  }

  if ((m = new RegExp(String.raw`^add (.+?) to ${the}(.+)$`).exec(c))) {
    return { kind: "add-style", style: m[1].replace(/^["“]|["”]$/g, ""), section: m[2] };
  }
  if ((m = new RegExp(String.raw`^(?:remove|drop|take out) (.+?) from ${the}(.+)$`).exec(c))) {
    return { kind: "remove-style", style: m[1].replace(/^["“]|["”]$/g, ""), section: m[2] };
  }
  if ((m = new RegExp(String.raw`^(?:remove|delete|cut) ${the}(.+?)(?: section)?$`).exec(c))) {
    return { kind: "remove-section", section: m[1] };
  }

  if (/^(?:generate|render)(?: it| the (?:track|audio|preview|take)| a(?: new)? take)?$/.test(c)) return { kind: "render" };

  if ((m = new RegExp(String.raw`^loop ${the}(.+)$`).exec(c))) return { kind: "loop", section: m[1] };
  if (/^(?:stop looping|unloop|no loop|loop off)$/.test(c)) return { kind: "unloop" };

  if ((m = /^play(?: (?:it|the track|the take))?(?: from (?:the )?(.+))?$/.exec(c))) {
    if (!m[1]) return { kind: "play" };
    const time = /^(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?$/.exec(m[1]);
    return { kind: "play", from: time ? { seconds: Number(time[1]) } : { section: m[1] } };
  }
  if (/^(?:pause|stop)$/.test(c)) return { kind: "pause" };

  if ((m = /^(?:switch to|use|pick|go (?:back )?to|play) take (\d+)$/.exec(c))) return { kind: "take", number: Number(m[1]) };

  if (/^(?:make|create|compose|write|draft|generate|give me)\b/i.test(text)) return { kind: "compose", prompt: text };
  return { kind: "unknown" };
}
