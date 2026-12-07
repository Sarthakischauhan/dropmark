const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !specifier.endsWith('.ts')) {
      try { return nextResolve(`${specifier}.ts`, context); } catch (error) {
        if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
      }
    }
    return nextResolve(specifier, context);
  },
});

const { parse } = require('../lib/commands.ts');
const { planSchema, requestedSeconds, samplePlanFor, sectionName, newSection, totalSeconds, sectionStart, clock, samePlan } = require('../lib/music.ts');
const { previewAudio } = require('../lib/preview-audio.ts');
const { GET, POST } = require('../app/api/music/route.ts');

const request = (body) => new Request('http://localhost/api/music', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

test('command vocabulary parses edits, transport and composition with precedence', () => {
  const cases = [
    ['  Set the Intro to 4 seconds! ', { kind: 'duration', section: 'intro', seconds: 4 }],
    ['Add a 6-second bridge after the verse', { kind: 'add-section', name: 'bridge', seconds: 6, position: { where: 'after', section: 'verse' } }],
    ['add an outro', { kind: 'add-section', name: 'outro', seconds: 6, position: { where: 'end' } }],
    ['Add vinyl crackle to the intro', { kind: 'add-style', style: 'vinyl crackle', section: 'intro' }],
    ['Remove synth bass from the drop', { kind: 'remove-style', style: 'synth bass', section: 'drop' }],
    ['Remove the build', { kind: 'remove-section', section: 'build' }],
    ['Render the take', { kind: 'render' }],
    ['Play from the drop', { kind: 'play', from: { section: 'drop' } }],
    ['play from 12.5 seconds', { kind: 'play', from: { seconds: 12.5 } }],
    ['Loop the chorus', { kind: 'loop', section: 'chorus' }],
    ['Stop looping', { kind: 'unloop' }],
    ['Pause', { kind: 'pause' }],
    ['Switch to take 1', { kind: 'take', number: 1 }],
    ['Set volume to 70%', { kind: 'volume', value: 70 }],
    ['Set playback speed to 1.25x', { kind: 'speed', value: 1.25 }],
    ['help', { kind: 'help' }],
    ['Make a 30-second lo-fi loop', { kind: 'compose', prompt: 'Make a 30-second lo-fi loop' }],
    ['hello', { kind: 'unknown' }],
  ];
  for (const [input, expected] of cases) assert.deepEqual(parse(input), expected, input);
});

test('duration parsing clamps and sample arrangements are valid and deterministic', () => {
  for (const [prompt, seconds] of [['ambient', 20], ['1.5 minutes', 90], ['200 seconds', 120], ['2s', 10], ['30-second lo-fi', 30]]) {
    assert.equal(requestedSeconds(prompt), seconds);
  }
  for (const [prompt, first] of [['30-second lo-fi', 'Intro'], ['cinematic score', 'Opening'], ['pop song', 'Intro'], ['synthwave', 'Intro']]) {
    const plan = samplePlanFor(prompt);
    assert.deepEqual(plan, samplePlanFor(prompt));
    assert.equal(planSchema.safeParse(plan).success, true);
    assert.equal(sectionName(plan.chunks[0].text), first);
    assert.equal(totalSeconds(plan), requestedSeconds(prompt));
  }
});

test('plan schema enforces section and total limits and applies style defaults', () => {
  const chunk = { text: '[Intro]', duration_ms: 3000 };
  assert.deepEqual(planSchema.parse({ chunks: [chunk] }).chunks[0].positive_styles, []);
  for (const plan of [{ chunks: [] }, { chunks: [{ ...chunk, duration_ms: 2999 }] }, { chunks: [{ ...chunk, text: '' }] }, { chunks: Array(30).fill({ ...chunk, duration_ms: 5000 }) }]) {
    assert.equal(planSchema.safeParse(plan).success, false);
  }
  assert.equal(planSchema.safeParse({ chunks: [{ ...chunk, duration_ms: 120000 }] }).success, true);
});

test('section helpers and preview WAV reflect arrangement timing', () => {
  const plan = { chunks: [newSection(' intro ', 3), newSection('bridge', 4)] };
  assert.equal(sectionName(plan.chunks[1].text), 'Bridge');
  assert.equal(sectionName('Unbracketed\nmore'), 'Unbracketed');
  assert.equal(totalSeconds(plan), 7);
  assert.equal(sectionStart(plan, 1), 3);
  assert.equal(clock(65.9), '1:05');
  assert.equal(clock(NaN), '0:00');
  assert.equal(samePlan(plan, structuredClone(plan)), true);
  assert.equal(samePlan(plan, { chunks: [plan.chunks[0]] }), false);
  const wav = previewAudio(plan);
  const view = new DataView(wav);
  assert.equal(Buffer.from(wav, 0, 4).toString(), 'RIFF');
  assert.equal(Buffer.from(wav, 8, 4).toString(), 'WAVE');
  assert.equal(view.getUint32(24, true), 22050);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 7 * 22050 * 2);
  assert.equal(wav.byteLength, 44 + 7 * 22050 * 2);
  assert.ok(Buffer.from(wav, 44).some((byte) => byte !== 0));
});

test('music API validates requests and reports missing configuration without network', async () => {
  const originalKey = process.env.ELEVENLABS_API_KEY;
  const originalFetch = global.fetch;
  delete process.env.ELEVENLABS_API_KEY;
  global.fetch = async () => { throw new Error('Unexpected network call'); };
  try {
    assert.deepEqual(await GET().json(), { live: false });
    for (const body of ['{', { action: 'plan', prompt: '  ' }, { action: 'compose', plan: { chunks: [] } }, { action: 'other' }]) {
      assert.equal((await POST(request(body))).status, 400);
    }
    for (const body of [{ action: 'plan', prompt: '30-second lo-fi' }, { action: 'compose', plan: { chunks: [newSection('intro', 3)] } }]) {
      const response = await POST(request(body));
      assert.equal(response.status, 503);
      assert.match((await response.json()).error, /not configured.*ELEVENLABS_API_KEY/);
    }
    process.env.ELEVENLABS_API_KEY = '  ';
    assert.deepEqual(await GET().json(), { live: false });
    assert.equal((await POST(request({ action: 'plan', prompt: 'pop' }))).status, 503);
  } finally {
    if (originalKey === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = originalKey;
    global.fetch = originalFetch;
  }
});

test('live API requests and upstream failures are handled using mocked fetch', async () => {
  const originalKey = process.env.ELEVENLABS_API_KEY;
  const originalFetch = global.fetch;
  process.env.ELEVENLABS_API_KEY = 'test-key';
  const plan = { chunks: [newSection('intro', 3)] };
  const calls = [];
  try {
    assert.deepEqual(await GET().json(), { live: true });
    global.fetch = async (url, options) => { calls.push([url, options]); return Response.json(plan); };
    const planned = await POST(request({ action: 'plan', prompt: '30-second pop' }));
    assert.deepEqual(await planned.json(), { plan, preview: false });
    assert.equal(calls[0][0].pathname, '/v1/music/plan');
    assert.equal(calls[0][1].headers['xi-api-key'], 'test-key');
    assert.deepEqual(JSON.parse(calls[0][1].body), { model_id: 'music_v2_5', prompt: '30-second pop', music_length_ms: 30000 });
    global.fetch = async (url, options) => { calls.push([url, options]); return new Response('audio'); };
    const audio = await POST(request({ action: 'compose', plan }));
    assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
    assert.equal(audio.headers.get('cache-control'), 'no-store');
    assert.equal(await audio.text(), 'audio');
    assert.equal(calls[1][0].searchParams.get('output_format'), 'mp3_44100_128');
    assert.deepEqual(JSON.parse(calls[1][1].body), { model_id: 'music_v2_5', composition_plan: plan });
    global.fetch = async () => new Response('', { status: 403 });
    assert.equal((await POST(request({ action: 'plan', prompt: 'pop' }))).status, 502);
    global.fetch = async () => Response.json({ chunks: [] });
    assert.match((await (await POST(request({ action: 'plan', prompt: 'pop' }))).json()).error, /unsupported arrangement/);
    global.fetch = async () => { throw new Error('offline'); };
    assert.match((await (await POST(request({ action: 'plan', prompt: 'pop' }))).json()).error, /Could not reach/);
  } finally {
    if (originalKey === undefined) delete process.env.ELEVENLABS_API_KEY; else process.env.ELEVENLABS_API_KEY = originalKey;
    global.fetch = originalFetch;
  }
});
