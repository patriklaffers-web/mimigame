const test = require('node:test');
const assert = require('node:assert');
const { bestHand, compare } = require('../src/hand');
const { Table } = require('../src/game');

const s = (cards) => bestHand(cards.split(' '));

test('kombinácie', () => {
  assert.equal(s('As Ks Qs Js Ts 2d 3c').name, 'Kráľovská postupka');
  assert.equal(s('5s 4s 3s 2s As Kd Kc').name, 'Postupka vo farbe');
  assert.equal(s('9h 9d 9s 9c 2d 3c 4h').name, 'Štvorica');
  assert.equal(s('9h 9d 9s 2c 2d 3c 4h').name, 'Full house');
  assert.equal(s('Ah 9h 7h 4h 2h Kd Kc').name, 'Farba');
  assert.equal(s('Ah 2d 3c 4s 5h Kd Qc').name, 'Postupka');
  assert.equal(s('7h 7d 7s Ac 2d 3c 9h').name, 'Trojica');
  assert.equal(s('7h 7d 9s 9c 2d 3c Kh').name, 'Dva páry');
  assert.equal(s('7h 7d 9s Jc 2d 3c Kh').name, 'Pár');
  assert.equal(s('7h 8d 9s Jc 2d 3c Kh').name, 'Vysoká karta');
  // kicker
  assert.ok(compare(s('Ah Ad Kc 7s 4d 3c 2h').score, s('As Ac Qc 7d 4h 3s 2d').score) > 0);
  // A-5 postupka je nižšia ako 2-6
  assert.ok(compare(s('Ah 2d 3c 4s 5h Jd Qc').score, s('6h 2d 3c 4s 5h Jd Qc').score) < 0);
});

function run(seed) {
  let x = seed;
  const rnd = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
  const t = new Table('T', { startChips: 200 + Math.floor(rnd() * 800), turnMs: 1e9, runoutMs: 0, nextHandMs: 0 });
  t.autoNext = false;
  t.schedule = (fn) => { t._q = t._q || []; t._q.push(fn); };
  const n = 2 + Math.floor(rnd() * 7);
  for (let i = 0; i < n; i++) t.addPlayer('p' + i, 'P' + i);
  const all = [...t.players];
  const total = () => all.reduce((a, p) => a + p.chips + (t.inHand && t.players.includes(p) ? p.total : 0), 0);
  const start = all.reduce((a, p) => a + p.chips, 0);
  for (let h = 0; h < 30; h++) {
    if (!t.startHand()) break;
    let guard = 0;
    while (t.inHand && guard++ < 500) {
      if (t.toAct < 0) { const q = t._q.splice(0).filter(Boolean); q.forEach((f) => f()); continue; }
      const p = t.players[t.toAct];
      const L = t.legal(p.id);
      const r = rnd();
      if (r < 0.15) t.act(p.id, 'fold');
      else if (r < 0.6) t.act(p.id, L.check ? 'check' : 'call');
      else if (r < 0.9 && L.raise) t.act(p.id, 'raise', L.raise.min + Math.floor(rnd() * (L.raise.max - L.raise.min + 1)));
      else if (L.raise) t.act(p.id, 'allin');
      else t.act(p.id, L.check ? 'check' : 'call');
      assert.equal(total(), start, 'žetóny počas hry');
      if (rnd() < 0.01 && t.inHand) t.removePlayer(t.players[Math.floor(rnd() * t.players.length)].id);
    }
    assert.ok(!t.inHand, 'hra skončila');
    t._q = [];
  }
  return t;
}

test('náhodné hry zachovávajú žetóny a končia', () => {
  for (let seed = 1; seed < 3000; seed++) {
    const t = run(seed);
    for (const p of t.players) assert.ok(p.chips >= 0);
  }
});

test('vedľajší bank: krátky all-in vyhrá len hlavný bank', () => {
  const t = new Table('T', { startChips: 500, turnMs: 1e9 });
  t.autoNext = false;
  t.schedule = () => {};
  ['a', 'b', 'c'].forEach((id) => t.addPlayer(id, id));
  t.find('a').chips = 100;
  t.startHand();
  // podvrhneme karty: a má esá, b kráľov, c smeti
  t.find('a').cards = ['Ah', 'Ad']; t.find('b').cards = ['Kh', 'Kd']; t.find('c').cards = ['2c', '7d'];
  t.deck = ['3s', '9c', '8h', '4d', 'Jc', '5s', 'Qs', '6h'].reverse().concat([]).reverse();
  while (t.inHand && t.toAct >= 0) {
    const p = t.players[t.toAct];
    t.act(p.id, t.legal(p.id).raise ? 'allin' : 'call');
  }
  while (t.inHand) t.endRound();
  assert.equal(t.find('a').chips, 300);
  assert.equal(t.find('b').chips, 800);
  assert.equal(t.find('c').chips, 0);
});

test('heads-up: rozdávajúci je malý blind a hrá prvý', () => {
  const t = new Table('T', { turnMs: 1e9 });
  t.schedule = () => {};
  t.addPlayer('a', 'a'); t.addPlayer('b', 'b');
  t.startHand();
  assert.equal(t.sbIdx, t.dealer);
  assert.equal(t.toAct, t.dealer);
  t.act(t.players[t.toAct].id, 'call');
  assert.equal(t.toAct, t.bbIdx); // BB má opciu
  t.act(t.players[t.toAct].id, 'check');
  assert.equal(t.phase, 'flop');
  assert.equal(t.toAct, t.bbIdx);
});
