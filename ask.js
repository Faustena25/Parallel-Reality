/* Asking, collisions and the trust choice. Uses globals from app.js / play.js. */
async function ask() {
  const u = byId(state.selectedId);
  const question = $('question').value.trim();
  if (!u || !question || state.busy || state.questionsLeft < 1) return;
  state.busy = true;
  setError('play-error');
  updateAskControls();
  addMsg(el('div', { class: 'msg user', text: question }));
  $('question').value = '';
  const thinking = addMsg(el('div', { class: 'msg self thinking', style: { '--c': u.color } }, [el('div', { class: 'who', text: `${u.emoji} ${u.name}` })]));
  try {
    const r = await api('/api/ask', { sessionId: state.sessionId, universeId: u.id, question });
    thinking.remove();
    const msg = el('div', { class: 'msg self' + (r.slipped ? ' slipped' : ''), style: { '--c': u.color } }, [
      el('div', { class: 'who', text: `${u.emoji} ${u.name}` }),
      el('div', { text: r.reply })
    ]);
    if (r.confidence_drop > 0) msg.appendChild(el('span', { class: 'drop', text: `Confidence −${r.confidence_drop}` }));
    addMsg(msg);
    setConfidence(u.id, r.confidence);
    state.questionsLeft = r.questionsLeft;
    if (r.slipped) flashCrack(u.id);
    setTimeout(openTTT, 800);
  } catch (err) {
    thinking.remove();
    $('question').value = question; // give the question back; nothing was spent
    setError('play-error', err.message);
  } finally {
    state.busy = false;
    afterSpend();
  }
}

$('ask-btn').addEventListener('click', ask);
$('question').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ask(); } });

/* Collision */
$('collision-btn').addEventListener('click', () => {
  if (state.questionsLeft < 1 || state.busy) return;
  state.collisionPick = [];
  setError('play-error');
  const chips = state.universes.map((u) => {
    const chip = el('button', { class: 'chip', type: 'button', style: { '--c': u.color }, text: `${u.emoji} ${u.name}` });
    chip.addEventListener('click', () => {
      const i = state.collisionPick.indexOf(u.id);
      if (i >= 0) state.collisionPick.splice(i, 1);
      else if (state.collisionPick.length < 2) state.collisionPick.push(u.id);
      document.querySelectorAll('#collision-chips .chip').forEach((c, idx) => {
        c.classList.toggle('on', state.collisionPick.includes(state.universes[idx].id));
      });
      $('collision-go').disabled = state.collisionPick.length !== 2;
    });
    return chip;
  });
  $('collision-chips').replaceChildren(...chips);
  $('collision-go').disabled = true;
  showPanel('collision-box');
});

$('collision-cancel').addEventListener('click', () => showPanel('ask-box'));

$('collision-go').addEventListener('click', async () => {
  if (state.collisionPick.length !== 2 || state.busy) return;
  const [a, b] = state.collisionPick;
  state.busy = true;
  $('collision-go').disabled = true;
  setError('play-error');
  const A = byId(a), B = byId(b);
  const wait = addMsg(el('div', { class: 'msg system', text: `⚡ ${A.name} and ${B.name} collide...` }));
  try {
    const r = await api('/api/collision', { sessionId: state.sessionId, a, b });
    wait.remove();
    addMsg(el('div', { class: 'msg system', text: `⚡ COLLISION: ${A.name} vs ${B.name}` }));
    for (const t of r.turns) {
      const u = byId(t.speaker);
      addMsg(el('div', { class: 'msg self collision', style: { '--c': u.color } }, [
        el('div', { class: 'who', text: `${u.emoji} ${u.name}` }),
        el('div', { text: t.text })
      ]));
      await new Promise((res) => setTimeout(res, 700));
    }
    if (r.exposed) addMsg(el('div', { class: 'msg system', text: 'Exposed: ' + r.exposed }));
    for (const [id, conf] of Object.entries(r.confidences)) setConfidence(id, conf);
    state.questionsLeft = r.questionsLeft;
    if (Object.values(r.drops).some((d) => d >= 15)) flashCrack(a);
    if (state.questionsLeft > 0) showPanel('ask-box');
  } catch (err) {
    wait.remove();
    setError('play-error', err.message);
  } finally {
    state.busy = false;
    afterSpend();
  }
});

/* Trust choice -> verdict (requestVerdict lives in reveal.js) */
function renderTrustChips() {
  $('trust-chips').replaceChildren(...state.universes.map((u) => {
    const chip = el('button', { class: 'chip', type: 'button', style: { '--c': u.color }, text: `${u.emoji} ${u.name}` });
    chip.addEventListener('click', () => requestVerdict(u.id));
    return chip;
  }));
}
