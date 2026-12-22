export function formatOvers(legalBalls) {
  const completedOvers = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${completedOvers}.${rem}`;
}

export function computeScorecard(balls) {
  const byInnings = new Map();

  for (const b of balls) {
    const inn = b.innings;
    if (!byInnings.has(inn)) {
      byInnings.set(inn, {
        innings: inn,
        runs: 0,
        wickets: 0,
        legalBalls: 0,
        overs: '0.0',
        runRate: 0,
        batters: {},
        bowlers: {},
      });
    }
    const s = byInnings.get(inn);
    const totalRunsOnBall = (b.runs_bat || 0) + (b.extras_runs || 0);
    s.runs += totalRunsOnBall;
    if (b.is_wicket) s.wickets += 1;
    if (b.is_legal) s.legalBalls += 1;

    // Batter stats
    if (!s.batters[b.batter]) {
      s.batters[b.batter] = { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
    }
    const bat = s.batters[b.batter];
    bat.runs += b.runs_bat || 0;
    if (b.is_legal || b.extras_type === 'nb') bat.balls += 1;
    if (b.runs_bat === 4) bat.fours += 1;
    if (b.runs_bat === 6) bat.sixes += 1;
    if (b.is_wicket) bat.out = true;

    // Bowler stats
    if (!s.bowlers[b.bowler]) {
      s.bowlers[b.bowler] = { name: b.bowler, runsConceded: 0, wickets: 0, legalBalls: 0 };
    }
    const bowl = s.bowlers[b.bowler];
    bowl.runsConceded += totalRunsOnBall;
    if (b.is_wicket && b.wicket_kind !== 'run_out') bowl.wickets += 1;
    if (b.is_legal) bowl.legalBalls += 1;
  }

  const inningsList = [...byInnings.values()].map((s) => ({
    ...s,
    overs: formatOvers(s.legalBalls),
    runRate: s.legalBalls > 0 ? Number(((s.runs / s.legalBalls) * 6).toFixed(2)) : 0,
  }));

  const current = inningsList[inningsList.length - 1] || {
    innings: 1,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    overs: '0.0',
    runRate: 0,
    batters: {},
    bowlers: {},
  };

  return {
    current,
    innings: inningsList,
  };
}

export function buildMatchFactsForAI(match, balls) {
  const scorecard = computeScorecard(balls);
  const allBatters = {};
  const allBowlers = {};

  for (const inn of scorecard.innings) {
    for (const [name, stat] of Object.entries(inn.batters)) {
      if (!allBatters[name]) allBatters[name] = { name, runs: 0, balls: 0, fours: 0, sixes: 0 };
      allBatters[name].runs += stat.runs;
      allBatters[name].balls += stat.balls;
      allBatters[name].fours += stat.fours;
      allBatters[name].sixes += stat.sixes;
    }
    for (const [name, stat] of Object.entries(inn.bowlers)) {
      if (!allBowlers[name]) allBowlers[name] = { name, runsConceded: 0, wickets: 0, legalBalls: 0 };
      allBowlers[name].runsConceded += stat.runsConceded;
      allBowlers[name].wickets += stat.wickets;
      allBowlers[name].legalBalls += stat.legalBalls;
    }
  }

  const topScorer = Object.values(allBatters).sort((a, b) => b.runs - a.runs)[0] || null;
  const bestBowler = Object.values(allBowlers).sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0] || null;

  return {
    matchId: match.id,
    title: match.title,
    teamA: match.team_a,
    teamB: match.team_b,
    totalDeliveriesRecorded: balls.length,
    currentInnings: scorecard.current.innings,
    currentScore: `${scorecard.current.runs}/${scorecard.current.wickets}`,
    currentOvers: scorecard.current.overs,
    currentRunRate: scorecard.current.runRate,
    topScorer,
    bestBowler,
    batters: Object.values(allBatters).sort((a, b) => b.runs - a.runs),
    bowlers: Object.values(allBowlers).sort((a, b) => b.wickets - a.wickets),
    last5Balls: balls.slice(-5).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      over: b.over_num,
      ballInOver: b.ball_in_over,
      runsBat: b.runs_bat,
      extrasType: b.extras_type,
      extrasRuns: b.extras_runs,
      isWicket: b.is_wicket,
      batter: b.batter,
      bowler: b.bowler,
    })),
  };
}
