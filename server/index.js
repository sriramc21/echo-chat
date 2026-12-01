import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, Chat } from './models.js';
import { streamReply, isDemo } from './ai.js';
import { toApiMessages } from './chatutil.js';

if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
  console.error('Missing MONGO_URI or JWT_SECRET. Copy server/.env.example to server/.env and fill it in.');
  process.exit(1);
}
const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '50kb' }));

const h = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const hits = new Map();
const limiter = (windowMs, max) => (req, res, next) => {
  const key = req.ip + req.path, now = Date.now();
  const rec = (hits.get(key) || []).filter((t) => now - t < windowMs);
  rec.push(now); hits.set(key, rec);
  if (rec.length > max) return res.status(429).json({ error: 'Too many requests. Wait a moment and try again.' });
  next();
};
const sign = (u) => jwt.sign({ id: String(u._id) }, process.env.JWT_SECRET, { expiresIn: '7d' });
const emailOk = (e) => typeof e === 'string' && /^\S+@\S+\.\S+$/.test(e);
function requireAuth(req, res, next) {
  try { req.user = jwt.verify((req.headers.authorization || '').replace(/^Bearer /, ''), process.env.JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in again.' }); }
}

// ---------- auth ----------
app.post('/api/auth/register', limiter(60_000, 10), h(async (req, res) => {
  const { email, password } = req.body || {};
  if (!emailOk(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (typeof password !== 'string' || password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (await User.findOne({ email: email.toLowerCase() })) return res.status(409).json({ error: 'That email is already registered. Log in instead.' });
  const user = await User.create({ email, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: sign(user), email: user.email });
}));
app.post('/api/auth/login', limiter(60_000, 10), h(async (req, res) => {
  const { email, password } = req.body || {};
  const user = emailOk(email) && typeof password === 'string' ? await User.findOne({ email: email.toLowerCase() }) : null;
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) return res.status(401).json({ error: 'Wrong email or password.' });
  res.json({ token: sign(user), email: user.email });
}));

app.get('/api/status', (_req, res) => res.json({ demo: isDemo() }));

// ---------- chats (each user only sees their own) ----------
const findChat = async (req, res) => {
  const chat = mongoose.isValidObjectId(req.params.id) ? await Chat.findOne({ _id: req.params.id, owner: req.user.id }) : null;
  if (!chat) res.status(404).json({ error: 'Chat not found.' });
  return chat;
};

app.get('/api/chats', requireAuth, h(async (req, res) =>
  res.json(await Chat.find({ owner: req.user.id }).select('title updatedAt').sort({ updatedAt: -1 }).limit(100))));
app.post('/api/chats', requireAuth, h(async (req, res) => res.status(201).json(await Chat.create({ owner: req.user.id }))));
app.get('/api/chats/:id', requireAuth, h(async (req, res) => { const c = await findChat(req, res); if (c) res.json(c); }));
app.patch('/api/chats/:id', requireAuth, h(async (req, res) => {
  const c = await findChat(req, res); if (!c) return;
  const title = String(req.body?.title || '').trim().slice(0, 80);
  if (!title) return res.status(400).json({ error: 'Title cannot be empty.' });
  c.title = title; await c.save(); res.json({ _id: c._id, title: c.title });
}));
app.delete('/api/chats/:id', requireAuth, h(async (req, res) => {
  if (mongoose.isValidObjectId(req.params.id)) await Chat.deleteOne({ _id: req.params.id, owner: req.user.id });
  res.status(204).end();
}));

// ---------- send a message: reply streams back as Server-Sent Events ----------
app.post('/api/chats/:id/messages', requireAuth, limiter(60_000, 30), h(async (req, res) => {
  const content = typeof req.body?.content === 'string' ? req.body.content.trim() : '';
  if (!content) return res.status(400).json({ error: 'Type a message first.' });
  if (content.length > 4000) return res.status(400).json({ error: 'Message too long (max 4000 characters).' });
  const chat = await findChat(req, res); if (!chat) return;
  if (chat.messages.length >= 200) return res.status(400).json({ error: 'This chat is full. Start a new chat.' });

  chat.messages.push({ role: 'user', content });
  if (chat.title === 'New chat') chat.title = content.slice(0, 40);
  await chat.save();

  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); }); // user pressed Stop or left

  let reply = '';
  try {
    for await (const t of streamReply({ messages: toApiMessages(chat.messages), signal: ac.signal })) { reply += t; send({ t }); }
  } catch (e) {
    if (!ac.signal.aborted) { console.error('AI error:', e.message); send({ error: 'The AI service had a problem. Try again.' }); }
  }
  if (reply) { chat.messages.push({ role: 'assistant', content: reply }); await chat.save(); }
  if (!res.writableEnded) { send({ done: true, title: chat.title }); res.end(); }
}));

// ---------- production: serve the built client ----------
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_q, res) => res.sendFile(path.join(dist, 'index.html')));
}
app.use((err, _req, res, _next) => {
  console.error(err);
  if (res.headersSent) return res.end();
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = process.env.PORT || 5000;
mongoose.connect(process.env.MONGO_URI)
  .then(() => app.listen(PORT, () => console.log(`Echo API on :${PORT}${isDemo() ? ' (demo mode: no ANTHROPIC_API_KEY)' : ''}`)))
  .catch((e) => { console.error('MongoDB connection failed:', e.message); process.exit(1); });
