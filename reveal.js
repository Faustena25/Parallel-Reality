/* Reveal screen: verdict request, flip cards, count-up, share card. Uses globals from app.js. */
let lastShareText = '';

async function requestVerdict(trustedId) {
  if (state.busy) return;
  state.busy = true;
  setError('play-error');
  const chips = document.querySelectorAll('#trust-chips .chip');
  chips.forEach((c) => { c.disabled = true; });
  $('loading-text').textContent = 'The truth is being unsealed...';
  show('screen-loading');
  try {
    const v = await api('/api/verdict', { sessionId: state.sessionId, trustedId });
    renderReveal(v);
    show('screen-reveal');
    countUp($('score-num'), finalScore(v), 1800);
  } catch (err) {
    show('screen-play');
    setError('play-error', err.message);
    chips.forEach((c) => { c.disabled = false; });
  } finally {
    state.busy = false;
  }
}

const finalScore = (v) => Math.min(100, v.clarity_score + state.bonus);
const scoreBreak = (v) => (state.bonus ? `${v.clarity_score} + ${state.bonus} bonus = ${finalScore(v)}` : '');

function countUp(node, target, ms) {
  const start = performance.now();
  node.textContent = '0';
  const tick = (now) => {
    const t = Math.min(1, (now - start) / ms);
    node.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function renderReveal(v) {
  $('advice').textContent = v.advice;

  $('flips').replaceChildren(...v.results.map((r, i) => {
    const front = el('div', { class: 'face front' }, [
      el('div', { class: 'emoji', text: r.emoji }),
      el('h3', { text: r.name }),
      el('p', { class: 'path', text: r.path }),
      el('p', { class: 'tap', text: 'Tap to reveal the truth' })
    ]);
    const back = el('div', { class: 'face back' }, [
      r.trusted ? el('span', { class: 'tag', text: 'YOUR CHOICE' }) : null,
      el('h3', { text: `${r.emoji} ${r.name}` }),
      el('h4', { text: 'Hidden regret' }),
      el('p', { text: r.hidden_regret }),
      el('h4', { text: 'Lies told' }),
      el('ul', {}, r.lies_told.map((l) => el('li', { text: l }))),
      el('h4', { text: 'Final confidence' }),
      el('p', { text: `${r.confidence}/100` })
    ]);
    const card = el('button', { class: 'flip', type: 'button', style: { '--c': r.color }, 'aria-label': `Reveal ${r.name}` },
      [el('div', { class: 'flip-inner' }, [front, back])]);
    card.addEventListener('click', () => card.classList.toggle('flipped'));
    // Auto-flip in sequence for drama; users can still toggle them.
    setTimeout(() => card.classList.add('flipped'), 1800 + i * 900);
    return card;
  }));

  const trusted = v.results.find((r) => r.trusted);
  $('score-break').textContent = $('share-break').textContent = scoreBreak(v);
  $('share-score').textContent = `${finalScore(v)}/100 Clarity`;
  $('share-trust').textContent = trusted ? `I trusted ${trusted.emoji} ${trusted.name}` : '';
  $('share-advice').textContent = `“${v.advice}”`;
  $('share-card').style.borderColor = trusted ? trusted.color : '';
  $('share-card').style.boxShadow = trusted ? `0 0 30px ${trusted.color}` : '';
  $('share-msg').textContent = '';

  lastShareText =
    `Parallel Yous: The Trial\n` +
    `Clarity Score: ${finalScore(v)}/100${state.bonus ? ` (${scoreBreak(v)})` : ''}\n` +
    (trusted ? `I trusted: ${trusted.emoji} ${trusted.name}\n` : '') +
    `"${v.advice}"`;
}

$('copy-btn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(lastShareText);
    $('share-msg').textContent = 'Copied to clipboard!';
  } catch (_) {
    $('share-msg').textContent = 'Could not copy. Select the card text manually.';
  }
});

/* Draw the share card onto a canvas and download it as PNG. */
$('save-btn').addEventListener('click', () => {
  const W = 800, H = 500;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const border = $('share-card').style.borderColor || '#8a5cff';
  const grad = ctx.createRadialGradient(240, 0, 40, 400, 250, 520);
  grad.addColorStop(0, '#2a1260'); grad.addColorStop(1, '#0a0620');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = border; ctx.lineWidth = 6; ctx.strokeRect(12, 12, W - 24, H - 24);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9a96c4'; ctx.font = 'bold 22px sans-serif';
  ctx.fillText('PARALLEL YOUS: THE TRIAL', W / 2, 70);
  ctx.fillStyle = '#00f0ff'; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 24; ctx.font = 'bold 84px sans-serif';
  ctx.fillText($('share-score').textContent, W / 2, 180);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#9a96c4'; ctx.font = 'bold 22px sans-serif';
  ctx.fillText($('share-break').textContent, W / 2, 215);
  ctx.fillStyle = '#e8e6ff'; ctx.font = 'bold 32px sans-serif';
  ctx.fillText($('share-trust').textContent, W / 2, 245);
  ctx.font = 'italic 24px sans-serif';
  wrapText(ctx, $('share-advice').textContent, W / 2, 305, W - 140, 34);
  ctx.fillStyle = '#9a96c4'; ctx.font = '18px sans-serif';
  ctx.fillText('Can you see through your own futures?', W / 2, H - 36);
  const a = document.createElement('a');
  a.download = 'parallel-yous-result.png';
  a.href = canvas.toDataURL('image/png');
  a.click();
});

function wrapText(ctx, text, x, y, maxW, lineH) {
  let line = '';
  for (const word of text.split(/\s+/)) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      line = word; y += lineH;
    } else line = test;
  }
  ctx.fillText(line, x, y);
}

$('again-btn').addEventListener('click', () => {
  state.sessionId = null;
  state.universes = [];
  state.selectedId = null;
  state.bonus = 0;
  updateBonus();
  closeTTT();
  $('decision').value = '';
  $('about').value = '';
  setError('start-error');
  show('screen-start');
});
