import { useEffect, useRef, useState } from 'react';
import { api, streamChat, getToken, getEmail, saveSession, clearSession } from './api.js';

function Login({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { const d = await api(`/auth/${mode}`, { method: 'POST', body: { email, password } }); saveSession(d.token, d.email); onAuth(d.email); }
    catch (err) { setError(err.message); }
  };
  return (
    <div className="login">
      <h1>Echo</h1>
      <p>A chat assistant with saved conversations.</p>
      <form onSubmit={submit}>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} required /></label>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button type="submit">{mode === 'login' ? 'Log in' : 'Create account'}</button>
          <button type="button" className="link" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
            {mode === 'login' ? 'Need an account? Register' : 'Have an account? Log in'}
          </button>
        </div>
      </form>
    </div>
  );
}

function Message({ m }) {
  const parts = m.content.split('```');
  return (
    <div className={`msg ${m.role}`}>
      {parts.map((p, i) => i % 2
        ? <pre key={i}><code>{p.replace(/^[\w+-]*\n/, '')}</code></pre>
        : p && <p key={i}>{p}</p>)}
      {m.role === 'assistant' && !m.content && <p className="typing">Thinking…</p>}
    </div>
  );
}

function Chat({ email, onLogout }) {
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [demo, setDemo] = useState(false);
  const [menu, setMenu] = useState(false);
  const abortRef = useRef(null);
  const endRef = useRef(null);

  const loadChats = () => api('/chats').then(setChats).catch((e) => { if (e.status === 401) onLogout(); });
  useEffect(() => { loadChats(); api('/status').then((s) => setDemo(s.demo)).catch(() => {}); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const open = async (id) => {
    setMenu(false); setError('');
    const c = await api(`/chats/${id}`);
    setActiveId(id); setMessages(c.messages);
  };
  const newChat = () => { setActiveId(null); setMessages([]); setError(''); setMenu(false); };
  const remove = async (id) => {
    if (!confirm('Delete this chat?')) return;
    await api(`/chats/${id}`, { method: 'DELETE' });
    if (id === activeId) newChat();
    loadChats();
  };
  const rename = async (c) => {
    const title = prompt('New title', c.title);
    if (title?.trim()) { await api(`/chats/${c._id}`, { method: 'PATCH', body: { title } }); loadChats(); }
  };

  const send = async () => {
    const content = input.trim();
    if (!content || streaming) return;
    setInput(''); setError(''); setStreaming(true);
    let id = activeId;
    try {
      if (!id) { const c = await api('/chats', { method: 'POST' }); id = c._id; setActiveId(id); }
      setMessages((m) => [...m, { role: 'user', content }, { role: 'assistant', content: '' }]);
      abortRef.current = new AbortController();
      await streamChat(id, content, {
        signal: abortRef.current.signal,
        onToken: (t) => setMessages((m) => { const c = [...m]; const last = c[c.length - 1]; c[c.length - 1] = { ...last, content: last.content + t }; return c; }),
        onDone: () => loadChats(),
      });
    } catch (e) {
      if (e.name !== 'AbortError') setError(e.message);
    } finally { setStreaming(false); loadChats(); }
  };
  const stop = () => abortRef.current?.abort();
  const onKey = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } };

  return (
    <div className="shell">
      <aside className={menu ? 'open' : ''}>
        <button className="newchat" onClick={newChat}>New chat</button>
        <ul>
          {chats.map((c) => (
            <li key={c._id} className={c._id === activeId ? 'active' : ''}>
              <button className="title" onClick={() => open(c._id)}>{c.title}</button>
              <button className="mini" onClick={() => rename(c)} aria-label="Rename chat">Rename</button>
              <button className="mini" onClick={() => remove(c._id)} aria-label="Delete chat">Delete</button>
            </li>
          ))}
        </ul>
        <div className="who">{email} <button className="link" onClick={onLogout}>Log out</button></div>
      </aside>
      <section className="main">
        <header><button className="burger" onClick={() => setMenu(!menu)} aria-label="Toggle chat list">Chats</button><h1>Echo</h1></header>
        {demo && <p className="banner">Demo mode: replies are canned. Add ANTHROPIC_API_KEY to server/.env for real AI replies.</p>}
        <div className="messages">
          {messages.length === 0 && <p className="hint">Ask anything to start a conversation.</p>}
          {messages.map((m, i) => <Message key={i} m={m} />)}
          <div ref={endRef} />
        </div>
        {error && <p className="error">{error}</p>}
        <div className="composer">
          <textarea rows="2" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={onKey} placeholder="Message Echo (Enter to send, Shift+Enter for a new line)" />
          {streaming ? <button onClick={stop}>Stop</button> : <button onClick={send} disabled={!input.trim()}>Send</button>}
        </div>
      </section>
    </div>
  );
}

export default function App() {
  const [email, setEmail] = useState(getToken() ? getEmail() : null);
  const logout = () => { clearSession(); setEmail(null); };
  return email ? <Chat email={email} onLogout={logout} /> : <Login onAuth={setEmail} />;
}
