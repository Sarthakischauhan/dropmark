import type { Plan } from "./music";

export function previewAudio(plan: Plan): ArrayBuffer {
  const rate = 22050;
  const length = Math.round(plan.chunks.reduce((sum, part) => sum + part.duration_ms, 0) * rate / 1000);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  for (const [offset, label] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]] as const) {
    for (let i = 0; i < label.length; i++) view.setUint8(offset + i, label.charCodeAt(i));
  }
  view.setUint32(4, buffer.byteLength - 8, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, length * 2, true);

  const notes = [220, 261.63, 329.63, 392, 440, 392, 329.63, 261.63];
  let start = 0;
  plan.chunks.forEach((part, section) => {
    const samples = Math.min(length - start, Math.round(part.duration_ms * rate / 1000));
    for (let i = 0; i < samples; i++) {
      const t = i / rate;
      const beat = t % 0.5;
      const note = notes[Math.floor(t * 4) % notes.length];
      const envelope = Math.min(1, i / 160, (samples - i) / 400);
      const pad = Math.sin(2 * Math.PI * 110 * t) * 0.12;
      const arp = section > 0 ? Math.sin(2 * Math.PI * note * (t % 0.25)) * Math.exp(-9 * (t % 0.25)) * 0.19 : 0;
      const kick = section > 1 ? Math.sin(2 * Math.PI * (52 * beat + 2 * (1 - Math.exp(-45 * beat)))) * Math.exp(-15 * beat) * 0.32 : 0;
      view.setInt16(44 + (start + i) * 2, Math.round((pad + arp + kick) * envelope * 32000), true);
    }
    start += samples;
  });
  return buffer;
}
