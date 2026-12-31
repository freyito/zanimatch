'use strict';
// Règles du jeu, sans affichage : même logique que Board.cs et Game.cs, vérifiée coup par coup par mobile/parity.
// Une case = ligne * N + colonne. Les textes et dessins viennent de data.js, généré depuis le jeu Windows.
const N = 8, KINDS = 6, CELLS = N * N, STONE = -2, BOMB_FUSE = 8;
const NONE = 0, ROW = 1, COL = 2, RAINBOW = 3;
const ICE = 1, ROCK = 2, BOMB = 3;
const Rule = { None: 0, Ice: 1, Stones: 2, Bombs: 3, Gravity: 4, Conveyor: 5, Sulk: 6, Star: 7, Sprint: 8 };
const J = { Snowball: 6, Pyro: 7, HeadStart: 8, Feast: 9, LastChance: 10, Sneakers: 11, Stargazer: 12, Loyalty: 13, Streak: 14, Dice: 15,
  Collection: 16, Piggy: 17, IceCream: 18, Photo: 19, Trio: 20, Acrobat: 21, Disco: 22, Clover: 23, Ark: 24, Zoo: 25, Marathon: 26,
  Chest: 27, Phoenix: 28, Mirror: 29 };
const JOKERS = 30, RULES = 8, WHEEL_EVERY = 5, BOMB_COST = 3, SPECIAL_WORTH = 150;

const random = { int: n => Math.floor(Math.random() * n), unit: () => Math.random(), key: () => Math.random() };

const piece = (kind, special) => ({ kind, special: special || NONE, ice: false, fuse: 0 });
const fixed = p => p.ice || p.kind === STONE;
const adjacent = (a, b) => Math.abs((a / N | 0) - (b / N | 0)) + Math.abs(a % N - b % N) === 1;

// Une clé tirée par élément, dans l'ordre, comme OrderBy(x => rnd.Next()).
function shuffled(list, rnd) {
  return list.map(x => [rnd.key(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
}

class Board {
  constructor(rnd) {
    this.rnd = rnd; this.g = new Array(CELLS).fill(null); this.up = false; this.obstacle = 0; this.chance = 0;
    this.deal();
  }

  newPiece() { return piece(this.rnd.int(KINDS)); }

  static block(p, o) {
    if (o === ICE) p.ice = true;
    if (o === ROCK) p.kind = STONE;
    if (o === BOMB) p.fuse = BOMB_FUSE;
  }

  pick(wanted) { return shuffled(this.g.filter(wanted), this.rnd)[0]; }

  addObstacles(o, count, chance) {
    this.obstacle = o; this.chance = chance;
    for (let i = 0; i < count; i++) Board.block(this.pick(p => p.special === NONE && !fixed(p) && p.fuse === 0), o);
    if (!this.hasMove()) this.shuffle();
  }

  deal() {
    const g = this.g;
    const matches = i => {
      const k = g[i].kind;
      return (i % N >= 2 && g[i - 1].kind === k && g[i - 2].kind === k) || (i >= 2 * N && g[i - N].kind === k && g[i - 2 * N].kind === k);
    };
    do {
      for (let i = 0; i < CELLS; i++) do g[i] = this.newPiece(); while (matches(i));
    } while (!this.hasMove());
  }

  swap(a, b) { const t = this.g[a]; this.g[a] = this.g[b]; this.g[b] = t; }

  swapWorks(a, b) { return this.g[a].special === RAINBOW || this.g[b].special === RAINBOW || this.runs().length > 0; }

  runs() {
    const runs = [];
    const add = (start, stride) => {
      let first = 0;
      for (let i = 1; i <= N; i++) {
        const kind = this.g[start + first * stride].kind;
        if (i < N && kind >= 0 && this.g[start + i * stride].kind === kind) continue;
        if (i - first >= 3) { const run = []; for (let j = first; j < i; j++) run.push(start + j * stride); runs.push(run); }
        first = i;
      }
    };
    for (let line = 0; line < N; line++) { add(line * N, 1); add(line, N); }
    return runs;
  }

  // À appeler après swap : les pièces que l'échange aligne, ou les deux pièces échangées si l'une est une étoile.
  aligned(a, b) {
    const g = this.g;
    if (g[a].special === RAINBOW || g[b].special === RAINBOW) return [g[a], g[b]];
    return [...new Set([].concat(...this.runs()))].map(i => g[i]);
  }

  moves() {
    const moves = [], g = this.g;
    for (let i = 0; i < CELLS; i++)
      for (const j of [i + 1, i + N]) {
        if (j >= CELLS || !adjacent(i, j) || fixed(g[i]) || fixed(g[j])) continue;
        this.swap(i, j);
        if (this.swapWorks(i, j)) moves.push([i, j]);
        this.swap(i, j);
      }
    return moves;
  }

  hasMove() { return this.moves().length > 0; }

  // Retire les alignements. Renvoie null si le plateau est stable. a, b : cases échangées, ou -1 pendant une cascade.
  resolve(a, b) {
    const g = this.g, hit = new Set(), todo = [], used = new Set(), created = new Map();
    const clear = i => { if (g[i] && !hit.has(i)) { hit.add(i); todo.push(i); } };

    if (a >= 0)
      for (const [x, y] of [[a, b], [b, a]])
        if (g[x].special === RAINBOW) {
          const kind = g[y].kind;       // -1 : deux étoiles, tout le plateau part
          used.add(x);
          clear(x);
          for (let i = 0; i < CELLS; i++) if (kind < 0 || g[i].kind === kind) clear(i);
        }

    for (const run of this.runs().sort((x, y) => y.length - x.length)) {
      run.forEach(clear);
      if (run.length < 4) continue;
      const at = run.includes(a) ? a : run.includes(b) ? b : run[run.length >> 1];
      if (created.has(at)) continue;
      created.set(at, run.length >= 5 ? piece(-1, RAINBOW) : piece(g[at].kind, run[1] - run[0] === 1 ? ROW : COL));
    }

    while (todo.length) {
      const i = todo.shift(), special = g[i].special;
      if (special === ROW) for (let c = 0; c < N; c++) clear((i / N | 0) * N + c);
      else if (special === COL) for (let r = 0; r < N; r++) clear(r * N + i % N);
      else if (special === RAINBOW && !used.has(i)) {
        const kind = this.rnd.int(KINDS);
        for (let j = 0; j < CELLS; j++) if (g[j].kind === kind) clear(j);
      }
    }

    for (const i of [...hit])           // un groupe retiré casse les rochers voisins
      for (const j of [i - N, i - 1, i + 1, i + N])
        if (j >= 0 && j < CELLS && adjacent(i, j) && g[j].kind === STONE) hit.add(j);

    if (!hit.size) return null;
    const cleared = [];
    for (const i of hit) { cleared.push(g[i]); g[i] = null; }
    for (const [i, p] of created) g[i] = p;
    return { cleared, created };
  }

  // Fait tomber les pièces, vers le bas ou vers le haut, et complète par le bord opposé.
  drop() {
    const falls = [], g = this.g, row = r => this.up ? N - 1 - r : r;
    for (let c = 0; c < N; c++) {
      let to = N - 1;
      for (let r = N - 1; r >= 0; r--) {
        const p = g[row(r) * N + c];
        if (!p) continue;
        if (r !== to) {
          g[row(to) * N + c] = p;
          g[row(r) * N + c] = null;
          falls.push({ piece: p, from: row(r), to: row(to) * N + c });
        }
        to--;
      }
      const missing = to + 1;
      for (; to >= 0; to--) {
        const p = g[row(to) * N + c] = this.newPiece();
        if (this.rnd.unit() < this.chance) Board.block(p, this.obstacle);
        falls.push({ piece: p, from: row(to - missing), to: row(to) * N + c });
      }
    }
    return falls;
  }

  shift(row) { for (let c = N - 1; c > 0; c--) this.swap(row * N + c, row * N + c - 1); }

  shuffle() {
    for (let tries = 0; tries < 100; tries++) {
      for (let i = CELLS - 1; i > 0; i--) this.swap(i, this.rnd.int(i + 1));
      if (!this.runs().length && this.hasMove()) return;
    }
    this.deal();
  }
}

class Game {
  constructor(rnd) {
    this.rnd = rnd; this.jokers = []; this.rule = Rule.None; this.pendingJoker = this.pendingWheel = false;
    this.start(1);
  }

  static goalOf(level) {
    return Math.min(2e9, Math.round(2000 * Math.pow(1.3, Math.min(level, 10) - 1) * Math.pow(1.2, Math.max(0, level - 10)) / 50) * 50);
  }

  get goal() { return Game.goalOf(this.level); }
  get won() { return this.score >= this.goal; }
  get lost() { return !this.won && this.movesLeft === 0; }

  // 0 si absent, 2 si la Méchante Reine le copie.
  copies(joker) {
    const at = this.jokers.indexOf(joker);
    return at < 0 ? 0 : this.jokers[at + 1] === J.Mirror ? 2 : 1;
  }

  start(level) {
    this.level = level;
    this.score = this.chips = this.conveyorRow = this.played = this.streak = this.specials = this.rescues = this.longest = 0;
    this.mult = 1;
    this.seen = new Set();
    this.movesLeft = 25 + 3 * this.copies(J.Sneakers) - (this.rule === Rule.Sprint ? 10 : this.rule === Rule.Conveyor ? 6 : 0);
    this.target = this.rnd.int(KINDS);
    this.board = new Board(this.rnd);
    for (let i = 0; i < 2 * this.copies(J.Chest); i++) this.board.pick(p => p.special === NONE).special = i % 2 === 0 ? ROW : COL;
    if (this.rule === Rule.Ice) this.board.addObstacles(ICE, 9, .05);
    if (this.rule === Rule.Stones) this.board.addObstacles(ROCK, 7, .035);
    if (this.rule === Rule.Bombs) this.board.addObstacles(BOMB, 2, .03);
  }

  bonus(acted, joker, value) {
    const copies = value === 0 ? 0 : this.copies(joker);
    if (copies > 0) acted.push(joker);
    if (copies > 1) acted.push(J.Mirror);
    return copies * value;
  }

  // beginMove et count renvoient les jokers qui ont agi.
  beginMove() {
    this.movesLeft--; this.played++; this.longest = 0; this.seen.clear(); this.chips = 0; this.mult = 1;
    const a = [];
    this.mult += this.bonus(a, J.HeadStart, 1);
    this.mult += this.bonus(a, J.Streak, this.streak);
    this.mult += this.bonus(a, J.Dice, this.rnd.int(5));
    this.mult += this.bonus(a, J.Collection, this.jokers.length >> 2);
    this.mult += this.bonus(a, J.Disco, this.specials >> 1);
    this.chips += this.bonus(a, J.Piggy, 3 * this.movesLeft);
    this.chips += this.bonus(a, J.IceCream, Math.max(0, 105 - 5 * this.played));
    return a;
  }

  worth(p) {
    if (this.rule === Rule.Sulk && p.kind === this.target) return 0;
    return this.rule === Rule.Star && p.kind === this.target ? 40 : 10;
  }

  count(step, chain) {
    const a = [], cleared = step.cleared, removed = cleared.length;
    const basic = cleared.reduce((sum, p) => sum + this.worth(p), 0);
    const species = [...new Set(cleared.map(p => p.kind))].filter(k => k >= 0);
    this.longest = chain;
    species.forEach(k => this.seen.add(k));
    this.specials += step.created.size;

    this.chips += basic;
    for (const k of species)
      if (this.rule !== Rule.Sulk || k !== this.target) this.chips += this.bonus(a, k, 15 * cleared.filter(p => p.kind === k).length);
    this.chips += this.bonus(a, J.Stargazer, 60 * step.created.size);
    this.chips += this.bonus(a, J.Photo, chain === 1 ? basic : 0);
    this.chips += this.bonus(a, J.Trio, removed === 3 ? 25 : 0);

    if (chain > 1) this.mult += 1 + this.bonus(a, J.Snowball, 1);
    this.mult += this.bonus(a, J.Pyro, 2 * cleared.filter(p => p.special !== NONE).length);
    this.mult += this.bonus(a, J.Feast, removed >= 6 ? 2 : 0);
    this.mult += this.bonus(a, J.Ark, species.length >= 2 ? 1 : 0);
    return a;
  }

  // Le coup qui rapporte le plus tout de suite, jokers et mécanique compris. Ne prévoit pas les réactions en chaîne.
  bestMove() {
    const { chips, mult, longest, specials, seen, board } = this;
    let best = null, top = -1;
    this.seen = new Set();
    for (const move of board.moves()) {
      const before = board.g.slice();
      board.swap(move[0], move[1]);
      const group = board.aligned(move[0], move[1]), step = board.resolve(move[0], move[1]);
      this.chips = 0;
      this.mult = 1;
      this.count(step, 1);
      // Une pièce spéciale servira plus tard, et une bombe à 1 exploserait à la fin de ce coup.
      let value = this.chips * this.mult + Math.floor(this.goal * BOMB_COST / 25) * step.cleared.filter(p => p.fuse === 1).length;
      for (const p of step.created.values()) value += SPECIAL_WORTH * (p.special === RAINBOW ? 2 : 1);
      board.g = before;
      if (value <= top) continue;
      top = value;
      best = { move, group };
    }
    Object.assign(this, { chips, mult, longest, specials, seen });
    return best;
  }

  // Multiplications de fin de coup, une par une pour pouvoir les montrer. -1 : effet du Sprint.
  *finish() {
    const times = [
      [J.Loyalty, this.played % 6 === 0 ? 4 : 1], [J.Marathon, this.longest >= 4 ? 2 : 1], [J.Zoo, this.seen.size === KINDS ? 3 : 1],
      [J.Clover, this.rnd.int(4) === 0 ? 2 : 1], [J.LastChance, this.movesLeft < 5 ? 2 : 1], [J.Acrobat, this.movesLeft === 0 ? 3 : 1]];
    for (const [joker, by] of times)
      for (let i = 0; by > 1 && i < this.copies(joker); i++) { this.mult *= by; yield i === 0 ? joker : J.Mirror; }
    if (this.rule !== Rule.Sprint) return;
    this.mult *= 2;
    yield -1;
  }

  bank() {
    const total = Math.min(2e9 - this.score, this.chips * this.mult);
    this.score += total;
    return total;
  }

  // Prépare le coup suivant. Renvoie les bombes qui explosent.
  endMove() {
    this.streak = this.longest > 1 ? this.streak + 1 : 0;
    if (this.rule === Rule.Gravity) this.board.up = !this.board.up;
    this.conveyorRow = (this.conveyorRow + 1) % N;
    if (this.rule === Rule.Star) this.target = this.rnd.int(KINDS);
    const exploded = this.board.g.filter(p => p.fuse > 0 && --p.fuse === 0);
    this.movesLeft = Math.max(0, this.movesLeft - BOMB_COST * exploded.length);
    return exploded;
  }

  rescue() {
    if (!this.lost || this.score < Math.floor(this.goal / 2) || this.rescues >= this.copies(J.Phoenix)) return false;
    this.rescues++;
    this.movesLeft = 5;
    return true;
  }

  win() {
    this.pendingWheel = this.level % WHEEL_EVERY === 0;
    this.level++;
    this.pendingJoker = this.offers().length > 0;
  }

  spin() {
    const old = this.rule;
    do this.rule = 1 + this.rnd.int(RULES); while (this.rule === old);
    this.pendingWheel = false;
  }

  offers() {
    const left = [];
    for (let i = 0; i < JOKERS; i++) if (!this.jokers.includes(i)) left.push(i);
    return shuffled(left, this.rnd).slice(0, 3);
  }
}

// Même format que le jeu Windows : niveau;joker à choisir;son;jokers;mécanique;roue à tourner. null si illisible.
function readSave(text) {
  const m = /^(\d+);([01]);([01]);((?:\d+(?:,\d+)*)?);([0-8]);([01])$/.exec(text || '');
  if (!m) return null;
  const jokers = m[4] ? m[4].split(',').map(Number) : [], level = Number(m[1]);
  if (level < 1 || level > 1e6 || new Set(jokers).size !== jokers.length || jokers.some(j => j >= JOKERS)) return null;
  return { level, pendingJoker: m[2] === '1', sound: m[3] === '1', jokers, rule: Number(m[5]), pendingWheel: m[6] === '1' };
}

function writeSave(game, sound) {
  return [game.level, +game.pendingJoker, +sound, game.jokers.join(','), game.rule, +game.pendingWheel].join(';');
}

if (typeof module !== 'undefined') module.exports = { Board, Game, Rule, readSave, writeSave, piece };
