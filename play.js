/* Play screen: cards, counter, controls. Uses globals from app.js. */
function initPlay() {
  $('feed').replaceChildren(el('p', { class: 'hint', text: 'Pick a future, then ask it anything about the choice you made.' }));
  $('q-total').textContent = state.total;
  setError('play-error');
  state.bonus = 0;
  updateBonus();
  renderCards();
  updateCounter(false);
  showPanel('ask-box');
  updateAskControls();
}

/* Cartoon characters: neon colour comes from CSS var --c, costume + accessory vary by slot. */
const COSTUMES = ['#2a6bff', '#ff8a2b', '#b24bff'];
const ACCESSORIES = [
  '<rect x="34" y="0" width="32" height="16" rx="2" fill="#222"/><rect x="26" y="14" width="48" height="5" rx="2" fill="#222"/>',
  '<circle cx="40" cy="41" r="9" fill="none" stroke="#111" stroke-width="3"/><circle cx="60" cy="41" r="9" fill="none" stroke="#111" stroke-width="3"/><path d="M49 41h2" stroke="#111" stroke-width="3"/>',
  '<path d="M50 14V4" stroke="#222" stroke-width="3"/><circle cx="50" cy="4" r="4" class="c-neon"/>'
];

function charNode(i) {
  const n = i % 3;
  const box = el('div', { class: 'char', style: { '--d': [1.4, 1.9, 2.5][n] + 's' } });
  box.innerHTML = '<svg viewBox="0 0 100 120" aria-hidden="true">' +
    `<rect x="24" y="72" width="52" height="42" rx="18" fill="${COSTUMES[n]}"/>` +
    '<rect x="40" y="86" width="20" height="5" rx="2" class="c-neon"/>' +
    '<circle cx="50" cy="42" r="28" class="c-head"/>' + ACCESSORIES[n] +
    '<circle cx="40" cy="41" r="4" fill="#111"/><circle cx="60" cy="41" r="4" fill="#111"/>' +
    '<path d="M40 54Q50 63 60 54" fill="none" stroke="#111" stroke-width="3" stroke-linecap="round"/></svg>';
  return box;
}

function renderCards() {
  $('cards').replaceChildren(...state.universes.map((u, i) => {
    const card = el('button', { class: 'ucard', type: 'button', 'data-id': u.id, style: { '--c': u.color } }, [
      charNode(i),
      el('h3', { text: u.name }),
      el('p', { class: 'path', text: 'Path: ' + u.path }),
      el('p', { class: 'pers', text: u.personality }),
      el('p', { class: 'story', text: '“' + u.public_story + '”' }),
      el('div', { class: 'conf-label' }, [el('span', { text: 'Confidence' }), el('span', { class: 'conf-num', text: String(u.confidence) })]),
      el('div', { class: 'conf-bar' }, [el('div', { class: 'conf-fill' })])
    ]);
    card.addEventListener('click', () => selectSelf(u.id));
    return card;
  }));
}

function setConfidence(id, value) {
  const u = byId(id);
  if (u) u.confidence = value;
  const card = document.querySelector(`.ucard[data-id="${id}"]`);
  if (!card) return;
  card.querySelector('.conf-fill').style.width = value + '%';
  card.querySelector('.conf-num').textContent = value;
}

function selectSelf(id) {
  if (state.questionsLeft < 1) return;
  state.selectedId = id;
  document.querySelectorAll('.ucard').forEach((c) => c.classList.toggle('selected', c.dataset.id === id));
  updateAskControls();
  if (window.matchMedia('(min-width: 761px)').matches) $('question').focus();
}

function updateAskControls() {
  const u = byId(state.selectedId);
  const canAsk = !!u && state.questionsLeft > 0 && !state.busy;
  $('question').disabled = !canAsk;
  $('ask-btn').disabled = !canAsk;
  $('collision-btn').disabled = state.questionsLeft < 1 || state.busy;
  const label = $('target-label');
  label.textContent = u ? `Asking ${u.emoji} ${u.name}` : 'Select a future above';
  label.style.color = u ? u.color : '';
}

function updateCounter(bump = true) {
  $('q-left').textContent = state.questionsLeft;
  const c = document.querySelector('.counter');
  c.classList.toggle('low', state.questionsLeft <= 2);
  if (bump) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
}

function showPanel(name) {
  ['ask-box', 'collision-box', 'verdict-box'].forEach((p) => $(p).classList.toggle('hidden', p !== name));
}

function addMsg(node) {
  const feed = $('feed');
  const hint = feed.querySelector('.hint');
  if (hint) hint.remove();
  feed.appendChild(node);
  feed.scrollTop = feed.scrollHeight;
  return node;
}

function flashCrack(id) {
  const crack = $('crack');
  crack.classList.remove('show');
  void crack.offsetWidth;
  crack.classList.add('show');
  setTimeout(() => crack.classList.remove('show'), 950);
  const card = document.querySelector(`.ucard[data-id="${id}"]`);
  if (card) { card.classList.add('shake'); setTimeout(() => card.classList.remove('shake'), 600); }
  if (navigator.vibrate) navigator.vibrate(150);
}

function afterSpend() {
  updateCounter();
  if (state.questionsLeft < 1) {
    document.querySelectorAll('.ucard').forEach((c) => c.classList.remove('selected'));
    state.selectedId = null;
    renderTrustChips();
    showPanel('verdict-box');
    addMsg(el('div', { class: 'msg system', text: 'No questions left. The trial is over. Choose who you trust.' }));
  } else {
    updateAskControls();
  }
}
