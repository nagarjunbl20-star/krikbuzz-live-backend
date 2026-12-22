export const VALID_BUCKETS = ['0-5', '6-10', '11+'];

export function runsToBucket(totalRuns) {
  if (totalRuns <= 5) return '0-5';
  if (totalRuns <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualBucket) {
  if (predictedBucket === actualBucket) return 10;
  const pIdx = VALID_BUCKETS.indexOf(predictedBucket);
  const aIdx = VALID_BUCKETS.indexOf(actualBucket);
  if (pIdx !== -1 && aIdx !== -1 && Math.abs(pIdx - aIdx) === 1) return 3;
  return 0;
}

export async function scoreCompletedOver(client, matchId, innings, overNum) {
  const { rows } = await client.query(
    `SELECT COALESCE(SUM(runs_bat + extras_runs), 0) AS over_runs
     FROM balls
     WHERE match_id = $1 AND innings = $2 AND over_num = $3`,
    [matchId, innings, overNum]
  );
  const overRuns = Number(rows[0]?.over_runs || 0);
  const actualBucket = runsToBucket(overRuns);

  const preds = await client.query(
    `SELECT id, bucket FROM predictions
     WHERE match_id = $1 AND innings = $2 AND over_num = $3 AND points_awarded IS NULL`,
    [matchId, innings, overNum]
  );

  for (const pred of preds.rows) {
    const pts = scorePrediction(pred.bucket, actualBucket);
    await client.query(
      `UPDATE predictions SET points_awarded = $1, scored_at = NOW() WHERE id = $2`,
      [pts, pred.id]
    );
  }
}
