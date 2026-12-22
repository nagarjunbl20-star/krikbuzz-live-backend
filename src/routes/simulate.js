import { Router } from 'express';
import { requireAuth, requireAdmin } from '../auth/middleware.js';
import { emitNextBall } from '../engine/simulator.js';

const router = Router();

router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
  const matchId = req.params.id;
  try {
    const ball = await emitNextBall(matchId, req.body?.ball || null);
    return res.status(201).json({ ball });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Simulation failed' });
  }
});

export default router;
