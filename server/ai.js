export const SYSTEM = 'You are Echo, a friendly and clear assistant. Keep answers concise. Put code inside Markdown code fences.';
export const isDemo = () => !process.env.ANTHROPIC_API_KEY;

// Yields text chunks. Real mode streams from the Anthropic Messages API; demo mode streams a canned reply so the app works without a key.
export async function* streamReply({ messages, signal }) {
  if (isDemo()) {
    const last = messages.at(-1)?.content ?? '';
    const text = `Demo mode: no ANTHROPIC_API_KEY is set, so this is a canned reply. You said: "${last.slice(0, 200)}"`;
    for (const part of text.split(/(\s+)/)) {
      if (signal?.aborted) return;
      await new Promise((r) => setTimeout(r, 35));
      yield part;
    }
    return;
  }
  const { default: Anthropic } = await import('@anthropic-ai/sdk'); // loaded only when a key is set
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment
  const stream = await client.messages.create(
    { model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 2048, system: SYSTEM, messages, stream: true },
    { signal },
  );
  for await (const ev of stream) {
    if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') yield ev.delta.text;
  }
}
