// Logika stola Texas Hold'em No-Limit
const crypto = require('crypto');
const { bestHand, compare } = require('./hand');

const SUITS = 'shdc';
const RANKS = '23456789TJQKA';
const MAX_SEATS = 9;

function newDeck() {
  const d = [];
  for (const s of SUITS) for (const r of RANKS) d.push(r + s);
  for (let i = d.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

class Table {
  constructor(code, opts = {}) {
    this.code = code;
    this.sb = opts.sb ?? 10;
    this.bb = opts.bb ?? 20;
    this.startChips = opts.startChips ?? 1000;
    this.turnMs = opts.turnMs ?? 30000;
    this.nextHandMs = opts.nextHandMs ?? 6000;
    this.runoutMs = opts.runoutMs ?? 1200;
    this.onChange = opts.onChange || (() => {});
    this.timers = new Set();
    this.players = [];
    this.hostId = null;
    this.phase = 'waiting'; // waiting | preflop | flop | turn | river | showdown
    this.dealer = -1;
    this.board = [];
    this.deck = [];
    this.currentBet = 0;
    this.minRaise = this.bb;
    this.toAct = -1;
    this.turnDeadline = 0;
    this.turnTimer = null;
    this.results = null;
    this.handNo = 0;
    this.log = [];
    this.autoNext = true;
  }

  // ---------- pomocné ----------
  schedule(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); this.onChange(); }, ms);
    this.timers.add(t);
    return t;
  }
  destroy() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
  addLog(msg) { this.log.push(msg); if (this.log.length > 60) this.log.shift(); }
  get inHand() { return ['preflop', 'flop', 'turn', 'river'].includes(this.phase); }
  find(id) { return this.players.find((p) => p.id === id); }
  canAct(p) { return p && p.inHand && !p.folded && !p.allIn; }
  live() { return this.players.filter((p) => p.inHand && !p.folded); }

  nextIdx(from, pred) {
    const n = this.players.length;
    for (let k = 1; k <= n; k++) {
      const i = (from + k + n) % n;
      if (pred(this.players[i])) return i;
    }
    return -1;
  }

  // ---------- hráči ----------
  addPlayer(id, name) {
    const existing = this.find(id);
    if (existing) { existing.connected = true; existing.left = false; if (name) existing.name = name; return existing; }
    if (this.players.filter((p) => !p.left).length >= MAX_SEATS) throw new Error('Stôl je plný (max 9 hráčov).');
    const p = {
      id, name, chips: this.startChips, cards: [], bet: 0, total: 0,
      inHand: false, folded: false, allIn: false, acted: false,
      connected: true, left: false, showCards: false, lastAction: '',
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = id;
    this.addLog(`${name} si prisadol k stolu.`);
    return p;
  }

  removePlayer(id) {
    const p = this.find(id);
    if (!p) return;
    p.left = true;
    p.connected = false;
    this.addLog(`${p.name} odišiel od stola.`);
    if (this.inHand && p.inHand && !p.folded) {
      if (this.players[this.toAct] === p) this.act(id, 'fold');
      else { p.folded = true; this.afterAction(false); }
    }
    if (!this.inHand) this.cleanup();
    this.fixHost();
  }

  fixHost() {
    const host = this.find(this.hostId);
    if (!host || host.left || (!host.connected && this.players.some((p) => !p.left && p.connected))) {
      const next = this.players.find((p) => !p.left && p.connected) || this.players.find((p) => !p.left);
      this.hostId = next ? next.id : null;
    }
  }

  cleanup() {
    // rozdávajúci zostáva na najbližšom hráčovi pred pôvodnou pozíciou
    let kept = -1;
    this.players.forEach((p, i) => { if (!p.left && i <= this.dealer) kept++; });
    this.players = this.players.filter((p) => !p.left);
    this.dealer = this.dealer < 0 ? -1 : kept;
  }

  rebuy(id) {
    const p = this.find(id);
    if (!p || p.chips > 0 || (this.inHand && p.inHand)) return false;
    p.chips = this.startChips;
    this.addLog(`${p.name} si dokúpil ${this.startChips} žetónov.`);
    return true;
  }

  // ---------- priebeh hry ----------
  startHand() {
    if (this.inHand) return false;
    this.cleanup();
    const seated = this.players.filter((p) => p.chips > 0);
    if (seated.length < 2) { this.phase = 'waiting'; return false; }

    this.handNo++;
    this.deck = newDeck();
    this.board = [];
    this.results = null;
    for (const p of this.players) {
      Object.assign(p, { cards: [], bet: 0, total: 0, folded: false, allIn: false, acted: false, showCards: false, lastAction: '', handName: undefined });
      p.inHand = p.chips > 0;
    }
    const inHand = (p) => p.inHand;
    this.dealer = this.nextIdx(this.dealer, inHand);
    const headsUp = seated.length === 2;
    const sbIdx = headsUp ? this.dealer : this.nextIdx(this.dealer, inHand);
    const bbIdx = this.nextIdx(sbIdx, inHand);
    this.sbIdx = sbIdx; this.bbIdx = bbIdx;

    for (let r = 0; r < 2; r++) {
      let i = this.dealer;
      for (let k = 0; k < seated.length; k++) {
        i = this.nextIdx(i, inHand);
        this.players[i].cards.push(this.deck.pop());
      }
    }
    this.phase = 'preflop';
    this.addLog(`— Hra #${this.handNo} — rozdáva ${this.players[this.dealer].name}`);
    this.post(this.players[sbIdx], this.sb, 'malý blind');
    this.post(this.players[bbIdx], this.bb, 'veľký blind');
    this.currentBet = this.bb;
    this.minRaise = this.bb;
    this.setTurn(this.nextIdx(bbIdx, (p) => this.canAct(p)));
    if (this.toAct === -1 || this.roundDone()) this.endRound();
    return true;
  }

  post(p, amount, label) {
    const a = Math.min(amount, p.chips);
    this.put(p, a);
    p.lastAction = `${label} ${a}`;
    this.addLog(`${p.name}: ${label} ${a}`);
  }

  put(p, a) {
    p.chips -= a; p.bet += a; p.total += a;
    if (p.chips === 0) p.allIn = true;
  }

  setTurn(idx) {
    this.toAct = idx;
    if (this.turnTimer) { clearTimeout(this.turnTimer); this.timers.delete(this.turnTimer); this.turnTimer = null; }
    if (idx < 0) { this.turnDeadline = 0; return; }
    const p = this.players[idx];
    const ms = p.connected ? this.turnMs : Math.min(this.turnMs, 5000);
    this.turnDeadline = Date.now() + ms;
    const hand = this.handNo;
    this.turnTimer = this.schedule(() => {
      this.turnTimer = null;
      if (this.handNo !== hand || this.players[this.toAct] !== p || !this.inHand) return;
      const toCall = this.currentBet - p.bet;
      this.addLog(`${p.name} nestihol — automaticky ${toCall > 0 ? 'zložil' : 'čaká'}.`);
      this.act(p.id, toCall > 0 ? 'fold' : 'check');
    }, ms);
  }

  legal(id) {
    const p = this.find(id);
    if (!this.inHand || this.players[this.toAct] !== p) return null;
    const toCall = Math.min(this.currentBet - p.bet, p.chips);
    const maxTo = p.bet + p.chips;
    const minTo = Math.min(this.currentBet + this.minRaise, maxTo);
    return {
      fold: true,
      check: toCall === 0,
      call: toCall > 0 ? toCall : 0,
      raise: maxTo > this.currentBet ? { min: minTo, max: maxTo } : null,
    };
  }

  act(id, action, amount) {
    const p = this.find(id);
    const L = this.legal(id);
    if (!L) throw new Error('Nie si na ťahu.');
    switch (action) {
      case 'fold':
        p.folded = true; p.lastAction = 'Zložil';
        this.addLog(`${p.name} zložil.`);
        break;
      case 'check':
        if (!L.check) throw new Error('Nemôžeš čakať, musíš dorovnať.');
        p.lastAction = 'Čaká';
        this.addLog(`${p.name} čaká.`);
        break;
      case 'call': {
        if (!L.call) throw new Error('Nie je čo dorovnávať.');
        this.put(p, L.call);
        p.lastAction = p.allIn ? `All-in ${p.bet}` : `Dorovnal ${p.bet}`;
        this.addLog(`${p.name} dorovnal ${L.call}${p.allIn ? ' (all-in)' : ''}.`);
        break;
      }
      case 'allin':
      case 'raise': {
        if (!L.raise) {
          if (action === 'allin' && L.call) return this.act(id, 'call');
          throw new Error('Nemôžeš navýšiť.');
        }
        let to = action === 'allin' ? L.raise.max : Math.floor(Number(amount));
        if (!Number.isFinite(to)) throw new Error('Neplatná suma.');
        to = Math.max(L.raise.min, Math.min(L.raise.max, to));
        const raiseBy = to - this.currentBet;
        const wasBet = this.currentBet === 0;
        this.put(p, to - p.bet);
        if (raiseBy >= this.minRaise) {
          this.minRaise = raiseBy;
          // plné navýšenie znovu otvára akciu pre všetkých
          for (const o of this.players) if (o !== p) o.acted = false;
        } else {
          // neúplné all-in navýšenie: musia reagovať len tí, ktorí ešte nedorovnali
          for (const o of this.players) if (o !== p && o.bet < to) o.acted = false;
        }
        this.currentBet = to;
        const verb = wasBet ? 'vsadil' : 'navýšil na';
        p.lastAction = p.allIn ? `All-in ${to}` : `${wasBet ? 'Vsadil' : 'Navýšil na'} ${to}`;
        this.addLog(`${p.name} ${verb} ${to}${p.allIn ? ' (all-in)' : ''}.`);
        break;
      }
      default:
        throw new Error('Neznáma akcia.');
    }
    p.acted = true;
    this.afterAction(true);
  }

  roundDone() {
    const actors = this.players.filter((p) => this.canAct(p));
    if (actors.length === 0) return true;
    if (actors.length === 1 && actors[0].bet >= this.currentBet) return true;
    return actors.every((p) => p.acted && p.bet === this.currentBet);
  }

  afterAction(advanceTurn) {
    const live = this.live();
    if (live.length === 1) return this.winUncontested(live[0]);
    if (this.roundDone()) return this.endRound();
    if (advanceTurn || !this.canAct(this.players[this.toAct])) {
      this.setTurn(this.nextIdx(this.toAct, (p) => this.canAct(p)));
    }
  }

  endRound() {
    for (const p of this.players) { p.bet = 0; p.acted = false; }
    this.currentBet = 0;
    this.minRaise = this.bb;
    this.setTurn(-1);

    const order = ['preflop', 'flop', 'turn', 'river'];
    const next = order.indexOf(this.phase) + 1;
    if (next >= order.length) return this.showdown();

    this.deck.pop(); // spálená karta
    const n = this.phase === 'preflop' ? 3 : 1;
    for (let i = 0; i < n; i++) this.board.push(this.deck.pop());
    this.phase = order[next];
    const names = { flop: 'Flop', turn: 'Turn', river: 'River' };
    this.addLog(`${names[this.phase]}: ${this.board.join(' ')}`);
    for (const p of this.players) if (this.canAct(p)) p.lastAction = '';

    const actors = this.players.filter((p) => this.canAct(p));
    if (actors.length <= 1) {
      // všetci all-in -> dorozdávame automaticky
      for (const p of this.live()) p.showCards = true;
      const hand = this.handNo;
      this.schedule(() => { if (this.handNo === hand && this.inHand) this.endRound(); }, this.runoutMs);
      return;
    }
    this.setTurn(this.nextIdx(this.dealer, (p) => this.canAct(p)));
  }

  winUncontested(p) {
    const pot = this.players.reduce((s, x) => s + x.total, 0);
    p.chips += pot;
    this.addLog(`${p.name} vyhral ${pot} (ostatní zložili).`);
    this.finish([{ amount: pot, winners: [p.id], hand: null }]);
  }

  buildPots() {
    const contrib = this.players.filter((p) => p.total > 0);
    const levels = [...new Set(contrib.map((p) => p.total))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const lvl of levels) {
      let amount = 0;
      for (const p of contrib) amount += Math.max(0, Math.min(p.total, lvl) - prev);
      const eligible = this.live().filter((p) => p.total >= lvl).map((p) => p.id);
      const last = pots[pots.length - 1];
      if (eligible.length === 0 && last) last.amount += amount;
      else if (last && last.eligible.join() === eligible.join()) last.amount += amount;
      else pots.push({ amount, eligible });
      prev = lvl;
    }
    return pots;
  }

  showdown() {
    const live = this.live();
    const evals = {};
    for (const p of live) {
      evals[p.id] = bestHand([...p.cards, ...this.board]);
      p.showCards = true;
    }
    const results = [];
    for (const pot of this.buildPots()) {
      let best = null; let winners = [];
      for (const id of pot.eligible) {
        const c = best ? compare(evals[id].score, best) : 1;
        if (c > 0) { best = evals[id].score; winners = [id]; } else if (c === 0) winners.push(id);
      }
      // poradie od rozdávajúceho kvôli zvyšku pri delení
      winners.sort((a, b) => this.seatDist(a) - this.seatDist(b));
      const share = Math.floor(pot.amount / winners.length);
      let rest = pot.amount - share * winners.length;
      for (const id of winners) {
        const w = this.find(id);
        w.chips += share + (rest > 0 ? 1 : 0);
        if (rest > 0) rest--;
      }
      const names = winners.map((id) => this.find(id).name).join(', ');
      const handName = pot.eligible.length > 1 ? evals[winners[0]].name : null;
      this.addLog(`${names} ${winners.length > 1 ? 'delia' : 'vyhral'} ${pot.amount}${handName ? ` — ${handName}` : ' (vrátené)'}.`);
      results.push({ amount: pot.amount, winners, hand: handName, cards: handName ? evals[winners[0]].cards : null });
    }
    for (const p of live) p.handName = evals[p.id].name;
    this.finish(results);
  }

  seatDist(id) {
    const i = this.players.findIndex((p) => p.id === id);
    const n = this.players.length;
    return (i - this.dealer - 1 + n) % n;
  }

  finish(results) {
    this.results = results;
    this.phase = 'showdown';
    this.setTurn(-1);
    for (const p of this.players) if (p.inHand && p.chips === 0) this.addLog(`${p.name} prišiel o všetky žetóny.`);
    if (this.autoNext) {
      const hand = this.handNo;
      this.nextAt = Date.now() + this.nextHandMs;
      this.schedule(() => {
        if (this.handNo !== hand || this.inHand) return;
        if (!this.startHand()) { this.phase = 'waiting'; this.cleanup(); }
      }, this.nextHandMs);
    }
  }

  // ---------- pohľad pre konkrétneho hráča ----------
  view(viewerId) {
    const me = this.find(viewerId);
    return {
      code: this.code,
      phase: this.phase,
      handNo: this.handNo,
      board: this.board,
      pot: this.players.reduce((s, p) => s + p.total, 0),
      currentBet: this.currentBet,
      sb: this.sb, bb: this.bb,
      dealer: this.dealer,
      sbIdx: this.sbIdx, bbIdx: this.bbIdx,
      toAct: this.toAct,
      turnDeadline: this.turnDeadline,
      nextAt: this.phase === 'showdown' ? this.nextAt : 0,
      hostId: this.hostId,
      you: viewerId,
      legal: me ? this.legal(viewerId) : null,
      results: this.results,
      log: this.log.slice(-25),
      players: this.players.map((p) => ({
        id: p.id, name: p.name, chips: p.chips, bet: p.bet, total: p.total,
        inHand: p.inHand, folded: p.folded, allIn: p.allIn,
        connected: p.connected, left: p.left, lastAction: p.lastAction,
        handName: p.showCards ? p.handName : undefined,
        cards: p.id === viewerId || (p.showCards && !p.folded)
          ? p.cards
          : p.cards.map(() => '??'),
      })),
    };
  }
}

module.exports = { Table, newDeck };
