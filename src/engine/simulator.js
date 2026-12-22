import { pool } from '../db/index.js';
import { config } from '../config.js';
import { broadcastToMatch } from '../ws/hub.js';
import { scoreCompletedOver } from './predictions.js';
import { generateBallCommentary } from '../ai/gemini.js';

const TEAM_A_BATTERS = ['R. Sharma', 'V. Kohli', 'S. Gill', 'S. Yadav', 'H. Pandya', 'R. Jadeja'];
const TEAM_B_BATTERS = ['T. Head', 'D. Warner', 'M. Marsh', 'G. Maxwell', 'S. Smith', 'M. Stoinis'];
const TEAM_A_BOWLERS = ['J. Bumrah', 'M. Shami', 'M. Siraj', 'K. Yadav', 'H. Pandya'];
const TEAM_B_BOWLERS = ['P. Cummins', 'M. Starc', 'J. Hazlewood', 'A. Zampa', 'G. Maxwell'];

const OUTCOMES = [
  { runsBat: 0, extrasType: null, extrasRuns: 0, isWicket: false, isLegal: true, weight: 28 },
  { runsBat: 1, extrasType: null, extrasRuns: 0, isWicket: false, isLegal: true, weight: 30 },
  { runsBat: 2, extrasType: null, extrasRuns: 0, isWicket: false, isLegal: true, weight: 12 },
  { runsBat: 4, extrasType: null, extrasRuns: 0, isWicket: false, isLegal: true, weight: 12 },
  { runsBat: 6, extrasType: null, extrasRuns: 0, isWicket: false, isLegal: true, weight: 6 },
  { runsBat: 0, extrasType: 'wd', extrasRuns: 1, isWicket: false, isLegal: false, weight: 4 },
  { runsBat: 0, extrasType: 'nb', extrasRuns: 1, isWicket: false, isLegal: false, weight: 2 },
  { runsBat: 0, extrasType: null, extrasRuns: 0, isWicket: true, isLegal: true, weight: 6 },
];

function pickOutcome() {
  const total = OUTCOMES.reduce((sum, o) => sum + o.weight, 0);
  let r = Math.random() * total;
  for (const o of OUTCOMES) {
    r -= o.weight;
    if (r <= 0) return o;
  }
  return OUTCOMES[0];
}

export async function emitNextBall(matchId = 'demo', override = null) {
  const client = await pool.connect();
  let insertedBall;
  try {
    await client.query('BEGIN');

    const matchRes = await client.query(
      'SELECT * FROM matches WHERE id = $1 FOR UPDATE',
      [matchId]
    );
    if (matchRes.rowCount === 0) {
      await client.query('ROLLBACK');
      throw new Error(`Match ${matchId} not found`);
    }
    const match = matchRes.rows[0];
    const maxBallsPerInnings = match.total_overs_per_innings * 6;

    // Inspect current innings state
    const lastRes = await client.query(
      `SELECT innings,
              COUNT(*) FILTER (WHERE is_legal) AS legal_balls,
              COUNT(*) FILTER (WHERE is_wicket) AS wickets
       FROM balls
       WHERE match_id = $1 AND innings = $2
       GROUP BY innings`,
      [matchId, match.current_innings]
    );

    let innings = match.current_innings;
    let legalBalls = Number(lastRes.rows[0]?.legal_balls || 0);
    let wickets = Number(lastRes.rows[0]?.wickets || 0);

    // Roll over innings or loop the demo match forever
    if (legalBalls >= maxBallsPerInnings || wickets >= 10) {
      if (innings === 1) {
        innings = 2;
        legalBalls = 0;
        wickets = 0;
        await client.query('UPDATE matches SET current_innings = 2 WHERE id = $1', [matchId]);
      } else {
        // Loop forever for the demo match: reset balls/predictions for a fresh replay
        await client.query('DELETE FROM balls WHERE match_id = $1', [matchId]);
        await client.query('DELETE FROM predictions WHERE match_id = $1', [matchId]);
        await client.query('UPDATE matches SET current_innings = 1, last_seq = 0 WHERE id = $1', [matchId]);
        innings = 1;
        legalBalls = 0;
        wickets = 0;
        match.last_seq = 0;
      }
    }

    const nextSeq = match.last_seq + 1;
    const outcome = override || pickOutcome();
    const isLegal = outcome.isLegal !== undefined ? Boolean(outcome.isLegal) : true;
    const overNum = Math.floor(legalBalls / 6);
    const ballInOver = (legalBalls % 6) + (isLegal ? 1 : 0);

    const batters = innings === 1 ? TEAM_A_BATTERS : TEAM_B_BATTERS;
    const bowlers = innings === 1 ? TEAM_B_BOWLERS : TEAM_A_BOWLERS;
    const batter = override?.batter || batters[Math.min(wickets, batters.length - 1)];
    const bowler = override?.bowler || bowlers[overNum % bowlers.length];
    const wicketKind = outcome.isWicket ? (override?.wicketKind || 'caught') : null;

    const ins = await client.query(
      `INSERT INTO balls (
         match_id, seq, innings, over_num, ball_in_over, is_legal,
         runs_bat, extras_type, extras_runs, is_wicket, wicket_kind, batter, bowler
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        matchId,
        nextSeq,
        innings,
        overNum,
        ballInOver || 1,
        isLegal,
        outcome.runsBat || 0,
        outcome.extrasType || null,
        outcome.extrasRuns || 0,
        Boolean(outcome.isWicket),
        wicketKind,
        batter,
        bowler,
      ]
    );
    insertedBall = ins.rows[0];

    await client.query(
      'UPDATE matches SET last_seq = $1, updated_at = NOW() WHERE id = $2',
      [nextSeq, matchId]
    );

    // If this legal ball finished an over, score predictions for that over
    if (isLegal && (legalBalls + 1) % 6 === 0) {
      await scoreCompletedOver(client, matchId, innings, overNum);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  // Broadcast immediately without waiting for AI commentary
  broadcastToMatch(matchId, { type: 'ball', ...insertedBall });

  // Non-blocking AI commentary patch
  generateBallCommentary(insertedBall)
    .then(async (commentary) => {
      await pool.query('UPDATE balls SET commentary = $1 WHERE id = $2', [
        commentary,
        insertedBall.id,
      ]);
      broadcastToMatch(matchId, {
        type: 'commentary',
        matchId,
        seq: insertedBall.seq,
        commentary,
      });
    })
    .catch(() => {});

  return insertedBall;
}

let timer = null;

export function startDemoSimulator() {
  if (!config.simulatorEnabled || timer) return;
  const interval = Math.min(Math.max(config.simulatorIntervalMs, 1000), 3000);
  timer = setInterval(() => {
    emitNextBall('demo').catch((err) => {
      console.error('Demo simulator tick error:', err.message);
    });
  }, interval);
  console.log(`Demo match simulator started (${interval}ms interval)`);
}

export function stopDemoSimulator() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
