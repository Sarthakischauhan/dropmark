const test = require('node:test');
const assert = require('node:assert/strict');
const { registerHooks } = require('node:module');

registerHooks({ resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !specifier.endsWith('.ts') && !context.parentURL?.includes('/node_modules/')) {
    try { return nextResolve(`${specifier}.ts`, context); } catch (error) {
      if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    }
  }
  return nextResolve(specifier, context);
} });

const { POST } = require('../app/api/chat/route.ts');
const request = (body) => new Request('http://localhost/api/chat', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
const valid = { id: 'thread', message: { id: 'message', role: 'user', parts: [{ type: 'text', text: 'play' }] }, provider: 'ignored', model: 'ignored' };

test('chat validates adapter input and bounds body without calling a provider', async () => {
  assert.equal((await POST(request('{'))).status, 400);
  assert.equal((await POST(request({ ...valid, message: { role: 'assistant', parts: [] } }))).status, 400);
  assert.equal((await POST(request({ ...valid, message: { role: 'user', parts: [{ type: 'text', text: 'x'.repeat(2001) }] } }))).status, 400);
  assert.equal((await POST(request('x'.repeat(8193)))).status, 413);
  const key = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  try { assert.equal((await POST(request(valid))).status, 503); }
  finally { if (key !== undefined) process.env.ANTHROPIC_API_KEY = key; }
});
