/* Tic-Tac-Toe bonus round after each answered question. Uses globals from app.js. */
const BONUS_MAX = 25, BONUS_WIN = 5, TTT_SECONDS = 120;
const TTT_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
let ttt = null;

function updateBonus() { $('bonus-badge').textContent = 'Bonus: +' + state.bonus; }

function tttResult(b) {
  for (const [a, c, d] of TTT_LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return b.every(Boolean) ? 'draw' : null;
}

function closeTTT() {
  if (!ttt) return;
  clearInterval(ttt.iv); clearTimeout(ttt.to);
  ttt = null;
  $('ttt').classList.add('hidden');
}

function tttDraw() {
  $('ttt-board').replaceChildren(...ttt.board.map((v, i) => {
    const cell = el('button', { class: 'ttt-cell ' + v, type: 'button', text: v });
    cell.disabled = ttt.over || ttt.lock || !!v;
    cell.addEventListener('click', () => tttMove(i));
    return cell;
  }));
}

function tttEnd(res) {
  ttt.over = true;
  clearInterval(ttt.iv);
  if (res === 'X') {
    const before = state.bonus;
    state.bonus = Math.min(BONUS_MAX, before + BONUS_WIN);
    updateBonus();
    if (state.bonus > before) {
      const f = $('clarity-flash');
      f.classList.remove('show'); void f.offsetWidth; f.classList.add('show');
    }
    $('ttt-msg').textContent = state.bonus > before ? 'You win!' : 'You win! Bonus is maxed.';
  } else {
    $('ttt-msg').textContent = res === 'draw' ? 'Draw. No bonus.' : 'You lost. No bonus.';
  }
  tttDraw();
  ttt.to = setTimeout(closeTTT, 1300);
}

function tttMove(i) {
  if (!ttt || ttt.over || ttt.lock || ttt.board[i]) return;
  ttt.board[i] = 'X';
  let res = tttResult(ttt.board);
  if (res) return tttEnd(res);
  ttt.lock = true;
  tttDraw();
  ttt.to = setTimeout(() => {
    if (!ttt) return;
    const free = ttt.board.map((v, k) => (v ? -1 : k)).filter((k) => k >= 0);
    ttt.board[free[Math.floor(Math.random() * free.length)]] = 'O';
    ttt.lock = false;
    res = tttResult(ttt.board);
    if (res) tttEnd(res); else tttDraw();
  }, 450);
}

function tttTick() {
  const m = Math.floor(ttt.left / 60), s = String(ttt.left % 60).padStart(2, '0');
  $('ttt-time').textContent = `${m}:${s}`;
}

function openTTT() {
  if (ttt) return;
  ttt = { board: Array(9).fill(''), left: TTT_SECONDS, over: false, lock: false };
  $('ttt-msg').textContent = 'You are X. Your move.';
  tttTick(); tttDraw();
  $('ttt').classList.remove('hidden');
  ttt.iv = setInterval(() => {
    ttt.left -= 1;
    tttTick();
    if (ttt.left <= 0) closeTTT(); // timeout: no bonus
  }, 1000);
}

$('ttt-skip').addEventListener('click', closeTTT);
