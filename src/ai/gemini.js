import { config } from '../config.js';

const ABUSIVE_PATTERN = /\b(idiot|stupid|dumb|kill|hate|abuse|trash|loser|slur_placeholder)\b/i;

async function callGemini(systemInstruction, userPrompt) {
  if (!config.geminiApiKey) return null;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${config.geminiApiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 200 },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API error ${res.status}`);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

export async function generateBallCommentary(ball) {
  const fallback = ball.is_wicket
    ? `WICKET! ${ball.bowler} dismisses ${ball.batter} on ${ball.over_num}.${ball.ball_in_over}.`
    : ball.extras_type
    ? `${ball.bowler} bowls a ${ball.extras_type} (${ball.extras_runs} extra run${ball.extras_runs === 1 ? '' : 's'}).`
    : `${ball.batter} scores ${ball.runs_bat} run${ball.runs_bat === 1 ? '' : 's'} off ${ball.bowler}.`;

  if (!config.geminiApiKey) return fallback;

  try {
    const text = await callGemini(
      'You are a crisp cricket commentator. Output exactly ONE sentence based ONLY on the JSON ball data. Do not invent history, crowd details, or any stats not in the JSON.',
      JSON.stringify({
        over: ball.over_num,
        ballInOver: ball.ball_in_over,
        batter: ball.batter,
        bowler: ball.bowler,
        runsBat: ball.runs_bat,
        extrasType: ball.extras_type,
        extrasRuns: ball.extras_runs,
        isWicket: ball.is_wicket,
        wicketKind: ball.wicket_kind,
      })
    );
    return text || fallback;
  } catch {
    return fallback;
  }
}

export async function moderateChatMessage(text) {
  if (ABUSIVE_PATTERN.test(text)) {
    return { allowed: false, reason: 'Message contains abusive or disrespectful language.' };
  }
  if (!config.geminiApiKey) {
    return { allowed: true };
  }

  try {
    const reply = await callGemini(
      'You moderate live cricket fan chat. Reply ONLY with "ALLOW" or "BLOCK". Block hate speech, harassment, slurs, threats, or explicit abuse. Allow normal sports banter.',
      text
    );
    if (reply && reply.toUpperCase().includes('BLOCK')) {
      return { allowed: false, reason: 'Flagged by AI moderation.' };
    }
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function answerMatchQuestion(question, facts) {
  if (!config.geminiApiKey) {
    return deterministicAnswer(question, facts);
  }

  try {
    const text = await callGemini(
      'Answer the fan question about this cricket match using ONLY the provided JSON facts. Never invent any numbers, names, or historical stats. If the data cannot answer the question, reply exactly: "I do not have enough data from this match to answer that."',
      JSON.stringify({ question, facts })
    );
    return text || deterministicAnswer(question, facts);
  } catch {
    return deterministicAnswer(question, facts);
  }
}

function deterministicAnswer(question, facts) {
  const q = question.toLowerCase();
  if (q.includes('top scorer') || q.includes('most runs') || q.includes('highest')) {
    if (!facts.topScorer) return 'I do not have enough data from this match to answer that.';
    return `${facts.topScorer.name} is the top scorer with ${facts.topScorer.runs} runs off ${facts.topScorer.balls} balls.`;
  }
  if (q.includes('bowler') || q.includes('wicket')) {
    if (!facts.bestBowler) return 'I do not have enough data from this match to answer that.';
    return `${facts.bestBowler.name} leads with ${facts.bestBowler.wickets} wicket(s) for ${facts.bestBowler.runsConceded} runs.`;
  }
  if (q.includes('score') || q.includes('run rate')) {
    return `Current score is ${facts.currentScore} in ${facts.currentOvers} overs (run rate ${facts.currentRunRate}).`;
  }
  return 'I do not have enough data from this match to answer that.';
}
