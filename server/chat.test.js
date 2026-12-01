import test from 'node:test';
import assert from 'node:assert/strict';
import { toApiMessages } from './chatutil.js';
import { streamReply } from './ai.js';

test('merges repeated roles and drops empties', () => {
  const out = toApiMessages([{ role: 'user', content: 'a' }, { role: 'user', content: 'b' }, { role: 'assistant', content: '  ' }, { role: 'assistant', content: 'c' }]);
  assert.deepEqual(out, [{ role: 'user', content: 'a\n\nb' }, { role: 'assistant', content: 'c' }]);
});
test('starts with a user turn and respects the limit', () => {
  const msgs = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }));
  const out = toApiMessages(msgs, 5);
  assert.equal(out[0].role, 'user'); assert.ok(out.length <= 5);
});
test('demo mode streams a reply that echoes the question', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  let text = '';
  for await (const t of streamReply({ messages: [{ role: 'user', content: 'hello there' }] })) text += t;
  assert.ok(text.includes('hello there') && text.startsWith('Demo mode'));
});
test('demo stream stops when aborted', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const ac = new AbortController(); let n = 0;
  for await (const _ of streamReply({ messages: [{ role: 'user', content: 'x' }], signal: ac.signal })) { if (++n === 2) ac.abort(); }
  assert.ok(n < 10);
});
