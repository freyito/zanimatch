'use strict';
const $ = id => document.getElementById(id);
const SPECIES = ['les rats', 'les poissons', 'les lions', 'les grenouilles', 'les éléphants', 'les chats'];
const CHEERS = ['Super !', 'Génial !', 'Incroyable !', 'Phénoménal !', 'LÉGENDAIRE !'];
const COLORS = ['#6C7A8F', '#FF8A2B', '#F2A93B', '#4FA33A', '#8CA2D6', '#E23E74', '#FFD23F', '#8B8580'];
const still = matchMedia('(prefers-reduced-motion: reduce)');
const ms = t => still.matches ? 1 : t;
const pace = chain => Math.max(.6, 1.06 - .06 * chain);
const big = n => Math.round(n).toLocaleString('fr-FR');
const wait = t => new Promise(r => setTimeout(r, t));

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

// Chaque dessin devient une image : le téléphone ne le calcule qu'une fois.
const url = svg => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
const art = { animals: DATA.animals.map(url), jokers: DATA.jokers.map(j => url(j.art)) };
for (const part of ['star', 'stone', 'rocket', 'ice', 'bomb', 'bombLow']) art[part] = url(DATA[part]);
function image(src, alt) {
  const i = el('img');
  i.src = src;
  i.alt = alt || '';
  i.draggable = false;
  return i;
}

const game = new Game(random), views = new Map(), tiles = new Map();
let busy = false, selected = -1, shown = 0;

// --- Affichage ---

const board = $('board'), cursor = el('div'), belt = el('div');
cursor.id = 'cursor';
belt.id = 'belt';
const place = (row, col) => `translate(${col * 100}%, ${row * 100}%)`;

function paint(p) {
  const zoom = views.get(p).firstChild;
  zoom.textContent = '';
  zoom.append(image(p.kind === STONE ? art.stone : p.kind < 0 ? art.star : art.animals[p.kind]));
  if (p.special === ROW || p.special === COL) {
    const r = image(art.rocket);
    if (p.special === COL) r.style.transform = 'rotate(90deg)';
    zoom.append(r);
  }
  if (p.ice) zoom.append(image(art.ice));
  if (p.fuse > 0) zoom.append(image(p.fuse <= 3 ? art.bombLow : art.bomb), el('b', '', p.fuse));
}

function addView(p, row, col) {
  const v = el('div', 'piece');
  v.append(el('div'));
  v.style.transform = place(row, col);
  v.row = row;
  v.col = col;
  views.set(p, v);
  paint(p);
  board.append(v);
  return v;
}

function redraw() {
  board.textContent = '';
  views.clear();
  board.append(belt);
  game.board.g.forEach((p, i) => addView(p, i / N | 0, i % N));
  board.append(cursor);
  showCursor();
}

function showCursor() {
  cursor.hidden = selected < 0;
  if (selected >= 0) cursor.style.transform = place(selected / N | 0, selected % N);
}

function ruleStatus() {
  const r = game.rule, info = DATA.rules[r];
  const text = r === Rule.Gravity ? 'le prochain coup fait tomber les animaux vers le ' + (game.board.up ? 'haut ↑' : 'bas ↓')
    : r === Rule.Sulk ? SPECIES[game.target] + ' ne rapportent aucun point'
    : r === Rule.Star ? SPECIES[game.target] + ' valent 4 fois plus pour ce coup' : info.text;
  return info.name + ' : ' + text;
}

function hud() {
  $('level').textContent = 'Niv. ' + game.level;
  $('points').textContent = big(shown) + ' / ' + big(game.goal);
  $('fill').style.transform = `scaleX(${Math.min(1, shown / game.goal)})`;
  $('moves').textContent = game.movesLeft + (game.movesLeft > 1 ? ' coups' : ' coup');
  $('chips').textContent = big(game.chips);
  $('mult').textContent = big(game.mult);
  $('rule').hidden = game.rule === Rule.None;
  if (game.rule !== Rule.None) {
    $('rule').textContent = ruleStatus();
    $('rule').style.background = DATA.rules[game.rule].color;
  }
  belt.hidden = game.rule !== Rule.Conveyor;
  belt.style.transform = `translateY(${game.conveyorRow * 100}%)`;
}

function fit() {
  const space = $('space'), size = Math.floor(Math.min(space.clientWidth, space.clientHeight)), stage = $('stage');
  if (size < 50) return;
  stage.style.width = stage.style.height = size + 'px';
  stage.style.fontSize = (size - 12) / 560 * 28 + 'px';       // chiffre des bombes : 560 = largeur du plateau d'origine
  const fx = $('fx'), scale = Math.min(devicePixelRatio || 1, 2);
  fx.style.width = fx.style.height = size - 12 + 'px';
  fx.width = fx.height = (size - 12) * scale;
}

// --- Jokers ---

function showJokers() {
  const strip = $('strip'), n = game.jokers.length, columns = n <= 14 ? 7 : 10;
  strip.textContent = '';
  tiles.clear();
  $('tip').hidden = true;
  if (!n) strip.textContent = 'Chaque niveau gagné vous donne un joker.';
  const size = Math.min(52, Math.floor(strip.clientWidth / columns));
  strip.style.padding = `0 ${Math.max(0, Math.floor((strip.clientWidth - size * columns) / 2))}px`;
  for (const id of game.jokers) {
    const t = image(art.jokers[id], DATA.jokers[id].name + ' : ' + DATA.jokers[id].text);
    t.dataset.id = id;
    t.style.width = t.style.height = size + 'px';
    strip.append(t);
    tiles.set(id, t);
  }
}

function jokerText(id, story) {
  const j = DATA.jokers[id], box = el('div');
  box.append(el('b', '', j.name), el('span', '', j.text));
  if (story) box.append(el('br'), el('i', '', j.story));
  return box;
}

// Toucher un joker montre son effet ; glisser le doigt passe de l'un à l'autre.
let tipped = -1;
function describe(e) {
  const at = document.elementFromPoint(e.clientX, e.clientY), id = at && at.dataset.id;
  if (id === undefined || id === null || !$('strip').contains(at)) return;
  if (Number(id) === tipped && !$('tip').hidden) { if (e.type === 'pointerdown') $('tip').hidden = true; return; }
  tipped = Number(id);
  const tip = $('tip'), strip = $('strip');
  tip.textContent = '';
  tip.append(image(art.jokers[tipped]), jokerText(tipped, true));
  tip.style.top = strip.offsetTop + strip.offsetHeight + 6 + 'px';
  tip.hidden = false;
  punch(at, 1.25);
}
$('strip').addEventListener('pointerdown', e => { if (e.target.hasPointerCapture && e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId); describe(e); });
$('strip').addEventListener('pointermove', e => { if (e.buttons) describe(e); });
document.addEventListener('pointerdown', e => { if (!$('strip').contains(e.target)) $('tip').hidden = true; });

// --- Sauvegarde et écrans ---

function store() {
  try { localStorage.setItem('zanimatch', writeSave(game, Sound.enabled)); }
  catch (e) { console.warn('sauvegarde', e); }
}

function modal(title, content, buttons) {
  const card = $('card');
  card.textContent = '';
  card.append(el('h2', '', title), ...content);
  for (const [text, action] of buttons) {
    const b = el('button', '', text);
    b.onclick = action;
    card.append(b);
  }
  $('modal').hidden = false;
}

function startLevel(n) {
  game.start(n);
  shown = 0;
  selected = -1;
  resetHint();
  $('heat').style.opacity = 0;
  $('modal').hidden = true;
  hud();
  showJokers();
  redraw();
  fit();
}

function offerJokers(title) {
  modal(title + '\nChoisissez un joker :', game.offers().map(id => {
    const b = el('button', 'offer');
    b.append(image(art.jokers[id]), jokerText(id));
    b.onclick = () => {
      if (!game.pendingJoker) return;
      game.jokers.push(id);
      game.pendingJoker = false;
      if (game.pendingWheel) { showJokers(); fit(); showWheel(); } else startLevel(game.level);
      store();
      Sound.joker();
      punch(tiles.get(id), 1.6);
    };
    return b;
  }), []);
}

function wheelSvg() {
  const r = 142, half = Math.PI / 8, x = r * Math.sin(half), y = r * Math.cos(half);
  const parts = DATA.rules.slice(1).map((rule, i) => `<g transform="rotate(${(i + .5) * 45} 150 162)">
    <path d="M150,162L${150 - x},${162 - y}A${r},${r} 0 0 1 ${150 + x},${162 - y}Z" fill="${rule.color}" stroke="#fff" stroke-width="2"/>
    <text x="150" y="86" font-size="32">${rule.icon}</text><text x="150" y="44" font-size="12.5">${rule.name}</text></g>`).join('');
  return `<svg id="wheel" viewBox="0 0 300 312" text-anchor="middle" fill="#fff" font-weight="700"><circle cx="150" cy="162" r="148" fill="#4A2140"/>
    <g id="spin">${parts}</g><circle cx="150" cy="162" r="20" fill="#fff" stroke="#4A2140" stroke-width="5"/>
    <path d="M132,2L168,2L150,38Z" fill="#FFC933" stroke="#4A2140" stroke-width="3"/></svg>`;
}

function showWheel() {
  const box = el('div');
  box.innerHTML = wheelSvg();
  modal('Une nouvelle mécanique\npour les ' + WHEEL_EVERY + ' prochains niveaux', [box], [['Tourner la roue', spinWheel]]);
}

async function spinWheel() {
  if (!game.pendingWheel) return;
  busy = true;
  game.spin();
  store();              // avant l'animation : fermer le jeu ne permet pas de relancer la roue
  const button = $('card').lastChild;
  button.style.visibility = 'hidden';
  const goal = 360 * 6 - (game.rule - .5) * 45, time = ms(3800), begin = performance.now();
  await new Promise(done => {
    let slice = 0;
    (function turn() {
      const t = Math.min(1, (performance.now() - begin) / time), angle = goal * (1 - Math.pow(1 - t, 3));
      $('spin').setAttribute('transform', `rotate(${angle} 150 162)`);
      if (Math.floor(angle / 45) !== slice) { slice = Math.floor(angle / 45); Sound.tick(2); }
      t < 1 ? requestAnimationFrame(turn) : done();
    })();
  });
  busy = false;
  const rule = DATA.rules[game.rule], title = $('card').firstChild;
  title.textContent = rule.name + '\n' + rule.text;
  button.textContent = "C'est parti";
  button.style.visibility = '';
  button.onclick = () => startLevel(game.level);
  Sound.win();
  punch(title, 1.2);
}

function showHome() {
  if (busy) return;
  resetHint();
  const home = $('home'), box = el('div');
  const row = items => {
    const r = el('div', 'row');
    items.forEach((e, i) => {
      r.append(e);
      if (!still.matches) e.animate([{ translate: '0 -100vh' }, { translate: '0 0' }], { duration: 450 + 60 * i, easing: 'cubic-bezier(.3,1.35,.6,1)' });
    });
    return r;
  };
  const colors = ['#2465B0', '#C92A44', '#B45309', '#2F7D4F', '#7A2FA0'];
  box.append(
    row([J.Snowball, J.Acrobat, J.Mirror, J.Pyro].map(id => image(art.jokers[id]))),
    row([...'ZANIMATCH'].map((c, i) => {
      const l = el('div', 'letter', c);
      l.style.background = colors[i % 5];
      l.style.transform = `rotate(${i % 2 ? 5 : -5}deg)`;
      return l;
    })),
    row(art.animals.map(a => image(a))),
    el('p', '', 'Alignez les animaux, recrutez les méchants.'));
  const button = (text, action) => { const b = el('button', '', text); b.onclick = action; box.append(b); };
  button(game.level > 1 ? 'Continuer au niveau ' + game.level : 'Jouer', () => { home.hidden = true; Sound.select(); });
  if (game.level > 1) button('Nouvelle partie', askRestart);
  // Dans Safari, la partie est séparée de celle de l'application installée : autant le dire avant de jouer.
  if (navigator.standalone === false && navigator.maxTouchPoints > 0)
    box.append(el('p', '', "Pour installer le jeu : Partager, puis « Sur l'écran d'accueil ». Votre progression commencera dans l'application installée."));
  home.textContent = '';
  home.append(box);
  home.hidden = false;
}

function askRestart() {
  const box = $('home').firstChild;
  box.textContent = '';
  box.append(el('p', '', 'Recommencer au niveau 1 ? Vos jokers, la mécanique en cours et votre progression seront perdus.'));
  for (const [text, action] of [['Garder ma partie', showHome], ['Tout recommencer', restart]]) {
    const b = el('button', '', text);
    b.onclick = action;
    box.append(b);
  }
}

function restart() {
  game.jokers = [];
  game.pendingJoker = game.pendingWheel = false;
  game.rule = Rule.None;
  startLevel(1);
  store();
  $('home').hidden = true;
}

// Bouton retour d'Android : vrai si le jeu l'a utilisé, faux pour quitter.
window.goBack = () => {
  if (!$('home').hidden) return false;
  showHome();
  return true;
};

// --- Commandes tactiles ---

let press = null;
function cellAt(e) {
  const r = board.getBoundingClientRect(), c = Math.floor((e.clientX - r.left) / r.width * N), l = Math.floor((e.clientY - r.top) / r.height * N);
  return c < 0 || l < 0 || c >= N || l >= N ? -1 : l * N + c;
}

board.addEventListener('pointerdown', e => {
  if (press || busy) return;
  const cell = cellAt(e);
  if (cell >= 0) press = { id: e.pointerId, cell, x: e.clientX, y: e.clientY };
});

// Il suffit de glisser d'un tiers de case dans une direction.
addEventListener('pointermove', e => {
  if (!press || e.pointerId !== press.id) return;
  const dx = e.clientX - press.x, dy = e.clientY - press.y, from = press.cell;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < board.clientWidth / N / 3) return;
  press = null;
  const to = Math.abs(dx) > Math.abs(dy) ? from + Math.sign(dx) : from + N * Math.sign(dy);
  if (to >= 0 && to < CELLS && adjacent(from, to)) playMove(from, to);
});
addEventListener('pointerup', e => {
  if (!press || e.pointerId !== press.id) return;
  const cell = press.cell;
  press = null;
  choose(cell);
});
addEventListener('pointercancel', () => { press = null; });
addEventListener('contextmenu', e => e.preventDefault());

function refuse(i) { Sound.refuse(); punch(views.get(game.board.g[i]).firstChild, .85); }

function choose(i) {
  if (busy) return;
  if (fixed(game.board.g[i])) { selected = -1; showCursor(); refuse(i); return; }
  if (selected >= 0 && adjacent(selected, i)) { playMove(selected, i); return; }
  selected = selected === i ? -1 : i;
  Sound.select();
  punch(views.get(game.board.g[i]).firstChild, 1.12);
  showCursor();
}

// --- Indice : le meilleur coup, après 5 secondes sans rien faire ---

let idle = 0, hinted = [];

// Efface l'indice et relance l'attente.
function resetHint() {
  clearTimeout(idle);
  for (const h of hinted) { h.view.classList.remove('hint'); h.motion.cancel(); }
  hinted = [];
  idle = setTimeout(showHint, 5000);
}

function showHint() {
  if (busy || document.hidden || !$('modal').hidden || !$('home').hidden) { resetHint(); return; }
  const hint = game.bestMove(), g = game.board.g;
  if (!hint) return;
  let [a, b] = hint.move;
  if (!hint.group.includes(g[a])) [a, b] = [b, a];
  for (const p of hint.group) {
    // La pièce à déplacer penche vers sa destination.
    const view = views.get(p), lean = p === g[a] ? `translate(${(b % N - a % N) * 28}%, ${((b / N | 0) - (a / N | 0)) * 28}%) ` : '';
    view.classList.add('hint');
    const motion = view.firstChild.animate([{ transform: 'none' }, { transform: lean + 'scale(1.1)' }],
      { duration: still.matches ? 0 : 450, iterations: still.matches ? 1 : Infinity, direction: 'alternate', easing: 'ease-in-out' });
    hinted.push({ view, motion });
  }
}
addEventListener('pointerdown', resetHint, true);

// --- Déroulement d'un coup ---

async function playMove(a, b) {
  if (busy || !$('modal').hidden || !$('home').hidden) return;
  for (const i of [a, b]) if (fixed(game.board.g[i])) { selected = -1; showCursor(); refuse(i); return; }
  busy = true;
  resetHint();
  selected = -1;
  showCursor();
  try {
    game.board.swap(a, b);
    Sound.swap();
    await slideSwap(a, b);
    if (!game.board.swapWorks(a, b)) {
      game.board.swap(a, b);
      Sound.refuse();
      await slideSwap(a, b);
      return;
    }
    game.beginMove().forEach(id => punch(tiles.get(id), 1.3));
    hud();
    let chain = await cascade(a, b, 0);
    if (game.rule === Rule.Conveyor) {
      await convey();
      chain = await cascade(-1, -1, chain);
    }
    for (const id of game.finish()) {
      hud();
      if (id >= 0) punch(tiles.get(id), 1.7);
      punch($('mult'), 1.5);
      Sound.joker();
      await wait(ms(280));
    }
    await tally(game.bank(), chain);
    $('heat').style.opacity = 0;
    if (!game.won) explode(game.endMove());
    if (game.rescue()) {
      banner(DATA.jokers[J.Phoenix].name + ' : +5 coups', 280, 280, 44, '#FFD23F');
      punch(tiles.get(J.Phoenix), 1.8);
      Sound.star();
    }
    hud();
    if (game.won) winLevel();
    else if (game.lost) {
      Sound.lose();
      modal('Plus de coups.\nIl manquait ' + big(game.goal - game.score) + ' points.', [], [['Réessayer', () => startLevel(game.level)]]);
    } else if (!game.board.hasMove()) { game.board.shuffle(); redraw(); }
  } finally { busy = false; resetHint(); }
}

async function cascade(a, b, chain) {
  for (let step = game.board.resolve(a, b); step; step = game.board.resolve(-1, -1)) {
    const before = game.mult, acted = game.count(step, ++chain);
    hud();
    celebrate(step, chain, acted, game.mult > before);
    await clear(step, chain);
    await dropAll(game.board.drop(), chain);
  }
  return chain;
}

function move(v, row, col, time, easing, fromRow, fromCol) {
  const start = place(fromRow === undefined ? v.row : fromRow, fromCol === undefined ? v.col : fromCol);
  v.row = row;
  v.col = col;
  v.style.transform = place(row, col);
  v.animate([{ transform: start }, { transform: place(row, col) }], { duration: time, easing });
}

async function slideSwap(a, b) {
  const time = ms(170);
  for (const i of [a, b]) move(views.get(game.board.g[i]), i / N | 0, i % N, time, 'ease-out');
  await wait(time + 10);
}

async function convey() {
  const row = game.conveyorRow, time = ms(260);
  game.board.shift(row);
  Sound.swap();
  for (let c = 0; c < N; c++) move(views.get(game.board.g[row * N + c]), row, c, time, 'ease-out', row, c - 1);
  await wait(time + 20);
}

async function clear(step, chain) {
  const time = ms(240 * pace(chain)), gone = step.cleared.map(p => views.get(p));
  for (const v of gone) {
    v.style.zIndex = 5;
    v.firstChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(0)' }], { duration: time, easing: 'cubic-bezier(.5,-.6,.8,.5)', fill: 'forwards' });
  }
  await wait(time);
  gone.forEach(v => v.remove());
  step.cleared.forEach(p => views.delete(p));
  for (const [i, p] of step.created) punch(addView(p, i / N | 0, i % N).firstChild, 1.7);
}

async function dropAll(falls, chain) {
  let longest = 0;
  for (const f of falls) {
    const col = f.to % N, row = f.to / N | 0, v = views.get(f.piece) || addView(f.piece, f.from, col);
    const time = ms((140 + 45 * Math.abs(row - f.from)) * pace(chain));
    longest = Math.max(longest, time);
    move(v, row, col, time, 'ease-in');
  }
  await wait(longest);
  Sound.land();
  if (!still.matches)
    for (const f of falls) views.get(f.piece).firstChild.animate([{ transform: 'scaleY(.8)' }, { transform: 'scaleY(1)' }], { duration: 220, easing: 'cubic-bezier(.3,1.9,.6,1)' });
  await wait(ms(110 * pace(chain)));
}

function winLevel() {
  const title = 'Niveau ' + game.level + ' réussi !';
  Sound.win();
  game.win();
  store();
  if (game.pendingJoker) offerJokers(title);
  else if (game.pendingWheel) showWheel();
  else modal(title, [], [['Niveau suivant', () => startLevel(game.level)]]);
}

// --- Effets : tout monte avec la longueur de la réaction en chaîne ---

// Coordonnées sur un plateau de 560 x 560, comme le jeu Windows.
const middle = p => { const v = views.get(p); return { x: v.col * 70 + 35, y: v.row * 70 + 35 }; };

function celebrate(step, chain, acted, multUp) {
  const removed = step.cleared.length, exploded = step.cleared.filter(p => p.special !== NONE);
  Sound.pop(chain, removed);
  if (exploded.some(p => p.special === RAINBOW)) Sound.star(); else if (exploded.length) Sound.rocket();
  if (step.cleared.some(fixed)) Sound.crack();
  punch($('chips'), 1.15);
  if (multUp) punch($('mult'), Math.min(1.25 + .08 * chain, 1.8));
  acted.forEach(id => punch(tiles.get(id), 1.45));
  $('heat').style.opacity = Math.min(.16 * (chain - 1), .8);

  const at = step.cleared.map(middle), x = at.reduce((s, p) => s + p.x, 0) / removed, y = at.reduce((s, p) => s + p.y, 0) / removed;
  if (chain > 1) banner(CHEERS[Math.min(chain - 2, 4)], x, y, Math.min(34 + 6 * chain, 64), chain > 4 ? '#FFD23F' : '#FFFFFF');
  if (still.matches) return;
  const each = removed > 20 ? 5 : Math.min(6 + 2 * chain, 14);
  step.cleared.forEach((p, i) => burst(at[i].x, at[i].y, p.kind, each, 170 + 30 * Math.min(chain, 8)));
  for (const p of exploded) {
    const m = middle(p);
    if (p.special === RAINBOW) wave(m.x, m.y, 420); else addBit({ ...m, life: .4, color: '#fff', beam: p.special });
  }
  if (chain > 1) wave(x, y, 70 + 35 * Math.min(chain, 8));
  if (chain > 1 || exploded.length) shake(Math.min(3 + 2 * chain + 3 * exploded.length, 16));
}

function explode(bombs) {
  for (const p of views.keys()) if (p.fuse > 0 || bombs.includes(p)) paint(p);
  if (!bombs.length) return;
  Sound.boom();
  const first = middle(bombs[0]);
  banner('-' + BOMB_COST * bombs.length + ' coups', first.x, first.y, 48, '#FF8A8A');
  if (still.matches) return;
  for (const p of bombs) { const m = middle(p); burst(m.x, m.y, 1, 24, 380); wave(m.x, m.y, 160); }
  shake(16);
}

async function tally(total, chain) {
  const from = shown, ticks = still.matches ? 1 : Math.min(4 + 2 * chain, 16);
  banner('+' + big(total), 280, 280, Math.min(40 + 8 * chain, 84), '#FFD23F');
  for (let i = 1; i <= ticks; i++) {
    shown = from + Math.floor(total * i / ticks);
    hud();
    Sound.tick(i);
    await wait(ms(32));
  }
  if (chain < 2) return;
  Sound.total(chain);
  punch($('points'), 1.35);
  if (!still.matches) shake(Math.min(2 * chain, 14));
}

function punch(e, size) {
  if (e && !still.matches) e.animate([{ transform: `scale(${size})` }, { transform: 'scale(1)' }], { duration: 320, easing: 'cubic-bezier(.3,1.6,.6,1)' });
}

function shake(force) {
  const k = board.clientWidth / 560, frames = [];
  for (let i = 0; i <= 8; i++) {
    const f = i ? force * k * (8 - i) / 8 : 0;
    frames.push({ transform: `translate(${i % 2 ? -f : f}px, ${(i >> 1) % 2 ? -f : f}px)` });
  }
  $('stage').animate(frames, 320);
}

function banner(words, x, y, size, color) {
  const t = el('div', 'banner', words), stage = $('stage'), k = board.clientWidth / 560;
  t.style.color = color;
  t.style.fontSize = Math.max(20, size * k * 1.15) + 'px';
  stage.append(t);
  const room = stage.clientWidth;
  if (t.offsetWidth > room) t.style.fontSize = parseFloat(t.style.fontSize) * room / t.offsetWidth + 'px';
  t.style.left = Math.max(0, Math.min(x * k + 6 - t.offsetWidth / 2, room - t.offsetWidth)) + 'px';
  t.style.top = Math.max(0, Math.min(y * k + 6 - t.offsetHeight / 2, room - t.offsetHeight)) + 'px';
  t.animate(still.matches ? [{ opacity: 1 }, { opacity: 1 }] : [{ transform: 'scale(1.7)', opacity: 1 }, { transform: 'scale(1)', opacity: 1, offset: .3 }, { transform: 'translateY(-24px)', opacity: 0 }], 850).onfinish = () => t.remove();
}

let bits = [], last = 0;
function addBit(b) {
  if (bits.length >= 300) return;
  b.age = 0;
  bits.push(b);
  if (bits.length === 1) { last = performance.now(); requestAnimationFrame(drawBits); }
}
const wave = (x, y, radius) => addBit({ x, y, radius, life: .5, color: '#fff' });
function burst(x, y, kind, count, power) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * 2 * Math.PI, speed = power * (.35 + Math.random());
    addBit({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - power * .4, life: .45 + Math.random() * .4, size: 4 + Math.random() * 6,
      color: kind === STONE ? COLORS[7] : COLORS[kind < 0 ? Math.floor(Math.random() * 7) : kind] });
  }
}

function drawBits(now) {
  const fx = $('fx'), c = fx.getContext('2d'), dt = Math.max(0, Math.min(.05, (now - last) / 1000));
  last = now;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, fx.width, fx.height);
  c.scale(fx.width / 560, fx.width / 560);
  for (const b of bits) b.age += dt;
  bits = bits.filter(b => b.age < b.life);
  for (const b of bits) {
    const left = 1 - b.age / b.life;
    c.globalAlpha = b.size ? 1 : left * .85;
    c.fillStyle = c.strokeStyle = b.color;
    if (b.beam) {
      const half = 29 * left;
      b.beam === ROW ? c.fillRect(0, b.y - half, 560, 2 * half) : c.fillRect(b.x - half, 0, 2 * half, 560);
      continue;
    }
    c.beginPath();
    if (b.size) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.vy += 900 * dt;
      c.arc(b.x, b.y, b.size * left, 0, 7);
      c.fill();
    } else {
      c.lineWidth = 12 * left + 1;
      c.arc(b.x, b.y, b.radius * (1 - left * left), 0, 7);
      c.stroke();
    }
  }
  if (bits.length) requestAnimationFrame(drawBits);
}

// --- Démarrage ---

function showSound() {
  $('sound').textContent = Sound.enabled ? '🔊' : '🔇';
  $('sound').setAttribute('aria-label', Sound.enabled ? 'Couper le son' : 'Remettre le son');
}
$('sound').onclick = () => { Sound.enabled = !Sound.enabled; showSound(); Sound.joker(); store(); };
$('toHome').onclick = showHome;

let saved = null;
try {
  const text = localStorage.getItem('zanimatch');
  saved = readSave(text);
  if (text && !saved) localStorage.setItem('zanimatch.bad', text);
} catch (e) { console.warn('sauvegarde', e); }
if (saved) {
  game.jokers = saved.jokers;
  game.rule = saved.rule;
  game.pendingJoker = saved.pendingJoker;
  game.pendingWheel = saved.pendingWheel;
  Sound.enabled = saved.sound;
}
showSound();
startLevel(saved ? saved.level : 1);
if (game.pendingJoker) offerJokers('Niveau ' + (game.level - 1) + ' réussi !');
else if (game.pendingWheel) showWheel();
showHome();
new ResizeObserver(fit).observe($('space'));
addEventListener('resize', showJokers);
// Site web seulement : garde le jeu en mémoire pour y jouer hors ligne.
if ('serviceWorker' in navigator && location.protocol.startsWith('http'))
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('hors ligne', e));
