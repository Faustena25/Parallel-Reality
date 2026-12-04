const crypto = require('crypto');
const express = require('express');
const { HttpError, cleanText, clamp } = require('../lib/util');
const { callJson } = require('../lib/claude');
const { UNIVERSES_SYSTEM, ASK_SYSTEM } = require('../lib/prompts');
const {
  sessions, getSession, withLock, publicSelf, transcriptOf, collisionsText
} = require('../lib/session');

const TOTAL_QUESTIONS = 7;
const FALLBACK_COLORS = ['#00f0ff', '#ff2bd6', '#b6ff00'];

const router = express.Router();
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
const str = (v, max) => cleanText(typeof v === 'string' ? v : '', max);

function validateUniverses(data) {
  const list = Array.isArray(data.universes) ? data.universes : null;
  if (!list || list.length < 3) throw new Error('Expected 3 universes');
  const picked = list.slice(0, 3).map((u, i) => {
    u = u || {};
    const out = {
      name: str(u.name, 60),
      path: str(u.path, 140),
      emoji: str(u.emoji, 8) || '🌌',
      color: str(u.color, 7).toLowerCase(),
      personality: str(u.personality, 160),
      public_story: str(u.public_story, 600),
      hidden_regret: str(u.hidden_regret, 500),
      spin_topics: (Array.isArray(u.spin_topics) ? u.spin_topics : [])
        .map((t) => str(t, 80)).filter(Boolean).slice(0, 2)
    };
    if (!out.name || !out.path || !out.personality || !out.public_story ||
        !out.hidden_regret || !out.spin_topics.length) {
      throw new Error(`Universe ${i} is missing fields`);
    }
    return out;
  });
  // Each universe needs its own valid neon colour.
  const seen = new Set();
  picked.forEach((u, i) => {
    if (!/^#[0-9a-f]{6}$/.test(u.color) || seen.has(u.color)) u.color = FALLBACK_COLORS[i];
    seen.add(u.color);
  });
  return picked;
}

/* Create the three future selves */
router.post('/universes', wrap(async (req, res) => {
  const decision = cleanText(req.body && req.body.decision, 500);
  const about = cleanText(req.body && req.body.about, 1000);
  if (decision.length < 5) throw new HttpError(400, 'Describe your decision in a few more words.');
  if (about.length < 5) throw new HttpError(400, 'Tell us a little about yourself.');

  const selves = await callJson(
    {
      system: UNIVERSES_SYSTEM,
      user: `<decision>${decision}</decision>\n<about_me>${about}</about_me>`,
      maxTokens: 2000
    },
    validateUniverses
  );

  const id = crypto.randomUUID();
  const session = {
    last: Date.now(),
    busy: false,
    decision,
    about,
    questionsLeft: TOTAL_QUESTIONS,
    collisions: [],
    verdict: null,
    selves: selves.map((u, i) => ({ ...u, id: `u${i + 1}`, confidence: 100, history: [], spinNotes: [] }))
  };
  sessions.set(id, session);

  // Only public fields leave the server here.
  res.json({
    sessionId: id,
    totalQuestions: TOTAL_QUESTIONS,
    questionsLeft: session.questionsLeft,
    universes: session.selves.map(publicSelf)
  });
}));

/* Ask one self a question */
router.post('/ask', wrap(async (req, res) => {
  const { sessionId, universeId } = req.body || {};
  const session = getSession(sessionId);
  const self = session.selves.find((u) => u.id === universeId);
  if (!self) throw new HttpError(400, 'Unknown universe.');
  const question = cleanText(req.body.question, 400);
  if (!question) throw new HttpError(400, 'Ask a question first.');
  if (session.questionsLeft < 1) throw new HttpError(400, 'No questions left. Time to choose who you trust.');

  const result = await withLock(session, async () => {
    const user = [
      `THE DECISION: ${session.decision}`,
      `ABOUT THE PERSON: ${session.about}`,
      `YOU ARE: ${self.name} (${self.personality}). Path chosen: ${self.path}.`,
      `YOUR PUBLIC STORY: ${self.public_story}`,
      `YOUR HIDDEN REGRET (never state outright): ${self.hidden_regret}`,
      `YOUR SPIN TOPICS: ${self.spin_topics.join('; ')}`,
      `USER'S CURRENT CONFIDENCE IN YOU: ${self.confidence}/100`,
      `CONVERSATION SO FAR:\n${transcriptOf(self)}`,
      `COLLISIONS YOU WERE IN:\n${collisionsText(session, self.id)}`,
      `<question>${question}</question>`
    ].join('\n\n');

    return callJson({ system: ASK_SYSTEM, user, maxTokens: 700 }, (data) => {
      const reply = str(data.reply, 1200);
      if (!reply) throw new Error('Empty reply');
      const slipped = data.slipped === true;
      let drop = clamp(data.confidence_drop, 0, 30);
      if (slipped && drop < 10) drop = 10;
      return { reply, drop, slipped, note: str(data.spin_note, 300) };
    });
  });

  self.confidence = Math.max(0, self.confidence - result.drop);
  self.history.push({ q: question, reply: result.reply });
  if (result.note) self.spinNotes.push(result.note);
  session.questionsLeft -= 1;

  res.json({
    reply: result.reply,
    confidence_drop: result.drop,
    slipped: result.slipped,
    confidence: self.confidence,
    questionsLeft: session.questionsLeft
  });
}));

module.exports = router;
