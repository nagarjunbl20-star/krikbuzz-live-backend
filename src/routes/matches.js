import { Router } from 'express';
import { pool } from '../db/index.js';
import { computeScorecard } from '../engine/scorecard.js';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const { rows: matches } = await pool.query('SELECT * FROM matches ORDER BY id ASC');
    const results = [];
    for (const m of matches) {
      const { rows: balls } = await pool.query(
        'SELECT * FROM balls WHERE match_id = $1 ORDER BY seq ASC',
        [m.id]
      );
      results.push({
        ...m,
        scorecard: computeScorecard(balls),
      });
    }
    return res.json({ matches: results });
  } catch {
    return res.status(500).json({ error: 'Failed to load matches' });
  }
});

router.get('/:id/balls', async (req, res) => {
  const matchId = req.params.id;
  const since = Number.parseInt(req.query.since ?? '0', 10) || 0;
  try {
    const { rows } = await pool.query(
      `SELECT seq, match_id, innings, over_num, ball_in_over, is_legal,
              runs_bat, extras_type, extras_runs, is_wicket, wicket_kind,
              batter, bowler, commentary, created_at
       FROM balls
       WHERE match_id = $1 AND seq > $2
       ORDER BY seq ASC`,
      [matchId, since]
    );
    return res.json({ balls: rows });
  } catch {
    return res.status(500).json({ error: 'Failed to load balls' });
  }
});

export default router;
