/* Parallel Yous: The Trial - shared helpers + start screen. */
const $ = (id) => document.getElementById(id);

const state = {
  sessionId: null,
  universes: [],
  selectedId: null,
  questionsLeft: 7,
  total: 7,
  busy: false,
  bonus: 0,
  collisionPick: []
};

/* ---------- helpers ---------- */
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'style') Object.entries(v).forEach(([p, val]) => node.style.setProperty(p, val));
    else node.setAttribute(k, v);
  }
  [].concat(children).forEach((c) => c && node.appendChild(c));
  return node;
}

function show(screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === screenId));
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function api(path, body) {
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (_) {
    throw new Error('Network error. Is the server running?');
  }
  let data = null;
  try { data = await res.json(); } catch (_) { /* non-JSON response */ }
  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status}).`);
  return data;
}

const byId = (id) => state.universes.find((u) => u.id === id);

function setError(id, msg) { $(id).textContent = msg || ''; }

/* ---------- start ---------- */
const LOADING_LINES = [
  'Reality is splitting...',
  'Summoning your future selves...',
  'Teaching them to spin the truth...',
  'Hiding their regrets...'
];

$('start-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (state.busy) return;
  setError('start-error');
  const decision = $('decision').value.trim();
  const about = $('about').value.trim();
  if (decision.length < 5 || about.length < 5) {
    return setError('start-error', 'Please fill in both fields with a few words.');
  }
  state.busy = true;
  $('loading-text').textContent = LOADING_LINES[0];
  show('screen-loading');
  let i = 0;
  const ticker = setInterval(() => { $('loading-text').textContent = LOADING_LINES[++i % LOADING_LINES.length]; }, 2500);
  try {
    const data = await api('/api/universes', { decision, about });
    state.sessionId = data.sessionId;
    state.universes = data.universes;
    state.total = data.totalQuestions;
    state.questionsLeft = data.questionsLeft;
    state.selectedId = null;
    initPlay();
    show('screen-play');
  } catch (err) {
    show('screen-start');
    setError('start-error', err.message);
  } finally {
    clearInterval(ticker);
    state.busy = false;
  }
});
