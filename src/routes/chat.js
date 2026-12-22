import { Router } from 'express';
import { pool } from '../db/index.js';
import { requireAuth } from '../auth/middleware.js';
import { moderateChatMessage } from '../ai/gemini.js';
import { broadcastToMatch } from '../ws/hub.js';

const router = Router();

// Sliding window rate limiter: 5 messages per 10 seconds per user
const WINDOW_MS = 10_000;
const MAX_MSGS = 5;
const userTimestamps = new Map();

function checkRateLimit(userId) {
  const now = Date.now();
  const prev = (userTimestamps.get(userId) || []).filter((t) => now - t < WINDOW_MS);
  if (prev.length >= MAX_MSGS) {
    userTimestamps.set(userId, prev);
    return false;
  }
  prev.push(now);
  userTimestamps.set(userId, prev);
  return true;
}

router.post('/:id/chat', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  const text = String(req.body?.text || '').trim();
  if (!text) {
    return res.status(400).json({ error: 'text is required' });
  }
  if (text.length > 500) {
    return res.status(400).json({ error: 'text must be 500 characters or fewer' });
  }
  if (!checkRateLimit(req.user.id)) {
    return res.status(429).json({ error: 'Rate limit exceeded: max 5 messages per 10 seconds' });
  }

  const mod = await moderateChatMessage(text);
  if (!mod.allowed) {
    return res.status(422).json({ error: mod.reason || 'Message rejected by moderation' });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO chat_messages (match_id, user_id, text)
       VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, text, created_at`,
      [matchId, req.user.id, text]
    );
    const message = {
      ...rows[0],
      user_name: req.user.name,
    };
    broadcastToMatch(matchId, { type: 'chat', ...message });
    return res.status(201).json({ message });
  } catch {
    return res.status(500).json({ error: 'Failed to send chat message' });
  }
});

export default router;
