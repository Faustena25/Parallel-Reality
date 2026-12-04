const express = require('express');
const { HttpError, cleanText, clamp } = require('../lib/util');
const { callJson } = require('../lib/claude');
const { COLLISION_SYSTEM, VERDICT_SYSTEM } = require('../lib/prompts');
const { getSession, withLock, nameOf, transcriptOf } = require('../lib/session');

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const str = (v, max) => cleanText(typeof v === 'string' ? v : '', max);
const normName = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');

/** Replace any internal ids (u1/u2/u3) in model text with the matching self name. */
function scrubIds(session, text) {
  return session.selves.reduce(
    (out, u) => out.replace(new RegExp(`\\b${u.id}\\b`, 'gi'), () => u.name),
    text
  );
}

/* Collision: two selves cross-examine each other (costs 1 question) */
router.post('/collision', wrap(async (req, res) => {
  const { sessionId, a, b } = req.body || {};
  const session = getSession(sessionId);
  const A = session.selves.find((u) => u.id === a);
  const B = session.selves.find((u) => u.id === b);
  if (!A || !B || A.id === B.id) throw new HttpError(400, 'Pick two different selves.');
  if (session.questionsLeft < 1) throw new HttpError(400, 'No questions left for a collision.');

  const describe = (label, u) =>
    `${label} = ${u.name} (${u.personality}). Path: ${u.path}.\n` +
    `  Public story: ${u.public_story}\n` +
    `  Hidden regret (never state outright): ${u.hidden_regret}\n` +
    `  Spin topics: ${u.spin_topics.join('; ')}`;

  const speakers = [A.id, B.id, A.id];
  const out = await withLock(session, () =>
    callJson(
      {
        system: COLLISION_SYSTEM,
        user: `THE DECISION: ${session.decision}\nABOUT THE PERSON: ${session.about}\n\n${describe('A', A)}\n\n${describe('B', B)}`,
        maxTokens: 1000
      },
      (data) => {
        const turns = Array.isArray(data.turns) ? data.turns : [];
        if (turns.length < 3) throw new Error('Expected 3 turns');
        return {
          turns: turns.slice(0, 3).map((t, i) => {
            const text = str(t && t.text, 600);
            if (!text) throw new Error('Empty turn');
            return { speaker: speakers[i], text };
          }),
          exposed: str(data.exposed, 300),
          dropA: clamp(data.drop_a, 0, 30),
          dropB: clamp(data.drop_b, 0, 30)
        };
      }
    )
  );

  A.confidence = Math.max(0, A.confidence - out.dropA);
  B.confidence = Math.max(0, B.confidence - out.dropB);
  session.collisions.push({ ids: [A.id, B.id], turns: out.turns, exposed: out.exposed });
  if (out.exposed) {
    A.spinNotes.push(`Collision with ${B.name}: ${out.exposed}`);
    B.spinNotes.push(`Collision with ${A.name}: ${out.exposed}`);
  }
  session.questionsLeft -= 1;

  res.json({
    turns: out.turns,
    exposed: out.exposed,
    drops: { [A.id]: out.dropA, [B.id]: out.dropB },
    confidences: { [A.id]: A.confidence, [B.id]: B.confidence },
    questionsLeft: session.questionsLeft
  });
}));

/* Verdict: reveal everything */
router.post('/verdict', wrap(async (req, res) => {
  const { sessionId, trustedId } = req.body || {};
  const session = getSession(sessionId);
  if (session.questionsLeft > 0) throw new HttpError(400, 'You still have questions left.');
  if (!session.selves.some((u) => u.id === trustedId)) throw new HttpError(400, 'Pick one of the three futures.');
  if (session.verdict) return res.json(session.verdict);

  const trusted = session.selves.find((u) => u.id === trustedId);
  const dossier = session.selves.map((u) => [
    `SELF NAME: ${u.name} (${u.path})`,
    `  Public story: ${u.public_story}`,
    `  Hidden regret: ${u.hidden_regret}`,
    `  Spin topics: ${u.spin_topics.join('; ')}`,
    `  Final confidence: ${u.confidence}/100`,
    `  Private spin notes: ${u.spinNotes.length ? u.spinNotes.join(' | ') : '(none)'}`,
    `  Transcript:\n${transcriptOf(u).split('\n').map((l) => '    ' + l).join('\n')}`
  ].join('\n')).join('\n\n');

  const collisions = session.collisions.length
    ? session.collisions.map((c) =>
        c.turns.map((t) => `${nameOf(session, t.speaker)}: ${t.text}`).join('\n') +
        (c.exposed ? `\n(Exposed: ${c.exposed})` : '')).join('\n---\n')
    : '(no collisions used)';

  const judged = await withLock(session, () =>
    callJson(
      {
        system: VERDICT_SYSTEM,
        user: `THE DECISION: ${session.decision}\nABOUT THE PERSON: ${session.about}\n\nTHE USER TRUSTS: ${trusted.name}\n\nRefer to the selves only by their names, never by ids or codes.\n\n${dossier}\n\nCOLLISIONS:\n${collisions}`,
        maxTokens: 1500
      },
      (data) => {
        const advice = scrubIds(session, str(data.advice, 400));
        if (!advice) throw new Error('Missing advice');
        const lies = {};
        for (const r of Array.isArray(data.results) ? data.results : []) {
          const self = r && session.selves.find((u) => normName(u.name) === normName(r.name) || u.id === normName(r.id));
          if (self && Array.isArray(r.lies_told)) {
            lies[self.id] = r.lies_told.map((l) => scrubIds(session, str(l, 300))).filter(Boolean).slice(0, 5);
          }
        }
        return { lies, score: clamp(data.clarity_score, 0, 100), advice };
      }
    )
  );

  session.verdict = {
    results: session.selves.map((u) => ({
      id: u.id,
      name: u.name,
      emoji: u.emoji,
      color: u.color,
      path: u.path,
      confidence: u.confidence,
      trusted: u.id === trustedId,
      hidden_regret: u.hidden_regret, // taken from server memory, not from the model
      lies_told: judged.lies[u.id] && judged.lies[u.id].length
        ? judged.lies[u.id]
        : [`Their story about "${u.spin_topics[0]}" was spun.`]
    })),
    clarity_score: judged.score,
    advice: judged.advice
  };
  res.json(session.verdict);
}));

module.exports = router;
