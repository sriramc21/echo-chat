// Turn stored messages into a valid API conversation: merge repeated roles, drop empties, keep the last N, start with a user turn.
export function toApiMessages(stored, limit = 30) {
  const out = [];
  for (const m of stored) {
    const content = String(m.content ?? '').trim();
    if (!content || !['user', 'assistant'].includes(m.role)) continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += '\n\n' + content;
    else out.push({ role: m.role, content });
  }
  const recent = out.slice(-limit);
  while (recent.length && recent[0].role !== 'user') recent.shift();
  return recent;
}
