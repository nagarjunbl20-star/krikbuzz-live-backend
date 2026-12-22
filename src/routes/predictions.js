import { Router } from 'express';
import { pool } from '../db/index.js';
import { requireAuth } from '../auth/middleware.js';
import { VALID_BUCKETS } from '../engine/predictions.js';

const router = Router();

router.post('/:id/predictions', requireAuth, async (req, res) => {
  const matchId = req.params.id;
  const { innings, over, bucket } = req.body || {};

  if (!Number.isInteger(innings) || !Number.isInteger(over) || !VALID_BUCKETS.includes(bucket)) {
    return res.status(400).json({
      error: 'innings (int), over (int), and bucket (0-5 | 6-10 | 11+) are required',
    });
  }

  try {
    // Lock predictions as soon as the first delivery of that over is recorded
    const started = await pool.query(
      `SELECT 1 FROM balls WHERE match_id = $1 AND innings = $2 AND over_num = $3 LIMIT 1`,
      [matchId, innings, over]
    );
    if (started.rowCount > 0) {
      return res.status(409).json({ error: 'Predictions are locked: this over has already started' });
    }

    const { rows } = await pool.query(
      `INSERT INTO predictions (match_id, user_id, innings, over_num, bucket)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, match_id, user_id, innings, over_num AS over, bucket, points_awarded, created_at`,
      [matchId, req.user.id, innings, over, bucket]
    );
    return res.status(201).json({ prediction: rows[0] });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'You already submitted a prediction for this over' });
    }
    return res.status(500).json({ error: 'Failed to submit prediction' });
  }
});

router.get('/:id/leaderboard', async (req, res) => {
  const matchId = req.params.id;
  try {
    const { rows } = await pool.query(
      `SELECT u.id AS user_id,
              u.name,
              COALESCE(SUM(p.points_awarded), 0)::int AS points,
              COUNT(p.id)::int AS predictions_count
       FROM users u
       LEFT JOIN predictions p ON p.user_id = u.id AND p.match_id = $1
       GROUP BY u.id, u.name
       HAVING COUNT(p.id) > 0
       ORDER BY points DESC, u.name ASC`,
      [matchId]
    );
    return res.json({ leaderboard: rows });
  } catch {
    return res.status(500).json({ error: 'Failed to load leaderboard' });
  }
});

export default router;
