/** Reduce an audio blob to normalised peak bars for the timeline. Returns [] if the browser can't decode it. */
export async function peaks(blob: Blob, bars = 240): Promise<number[]> {
  try {
    const context = new OfflineAudioContext(1, 1, 22050);
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    const data = audio.getChannelData(0);
    const size = Math.max(1, Math.floor(data.length / bars));
    const out: number[] = [];
    for (let bar = 0; bar < bars; bar++) {
      let max = 0;
      const end = Math.min(data.length, (bar + 1) * size);
      for (let i = bar * size; i < end; i++) {
        const value = Math.abs(data[i]);
        if (value > max) max = value;
      }
      out.push(max);
    }
    const loudest = Math.max(...out, 1e-6);
    return out.map((value) => Math.max(0.04, value / loudest));
  } catch {
    return [];
  }
}
