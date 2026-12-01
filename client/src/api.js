export const getToken = () => localStorage.getItem('echo_token');
export const getEmail = () => localStorage.getItem('echo_email');
export const saveSession = (token, email) => { localStorage.setItem('echo_token', token); localStorage.setItem('echo_email', email); };
export const clearSession = () => { localStorage.removeItem('echo_token'); localStorage.removeItem('echo_email'); };

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const t = getToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}

// Sends a message and reads the reply as it streams in (Server-Sent Events over fetch).
export async function streamChat(id, content, { onToken, onDone, signal }) {
  const res = await fetch(`/api/chats/${id}/messages`, {
    method: 'POST', signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw Object.assign(new Error(d.error || 'Request failed'), { status: res.status });
  }
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const parts = buf.split('\n\n');
    buf = parts.pop();
    for (const p of parts) {
      if (!p.startsWith('data: ')) continue;
      const ev = JSON.parse(p.slice(6));
      if (ev.error) throw new Error(ev.error);
      if (ev.t) onToken(ev.t);
      if (ev.done) onDone?.(ev);
    }
  }
}
