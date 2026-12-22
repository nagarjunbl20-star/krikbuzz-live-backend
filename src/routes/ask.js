import { Router } from 'express';
import { pool } from '../db/index.js';
import { buildMatchFactsForAI } from '../engine/scorecard.js';
import { answerMatchQuestion } from '../ai/gemini.js';

const router = Router();

router.post('/:id/ask', async (req, res) => {
  const matchId = req.params.id;
  const question = String(req.body?.question || '').trim();
  if (!question) {
    return res.status(400).json({ error: 'question is required' });
  }

  try {
    const matchRes = await pool.query('SELECT * FROM matches WHERE id = $1', [matchId]);
    if (matchRes.rowCount === 0) {
      return res.status(404).json({ error: 'Match not found' });
    }
    const ballsRes = await pool.query(
      'SELECT * FROM balls WHERE match_id = $1 ORDER BY seq ASC',
      [matchId]
    );
    const facts = buildMatchFactsForAI(matchRes.rows[0], ballsRes.rows);
    const answer = await answerMatchQuestion(question, facts);
    return res.json({ answer });
  } catch {
    return res.status(500).json({ error: 'Failed to answer question' });
  }
});

export default router;
