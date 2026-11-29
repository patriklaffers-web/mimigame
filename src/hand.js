// Vyhodnotenie pokrových kombinácií (Texas Hold'em, 7 kariet -> najlepších 5)
const RANKS = '23456789TJQKA';
const NAMES = [
  'Vysoká karta', 'Pár', 'Dva páry', 'Trojica', 'Postupka',
  'Farba', 'Full house', 'Štvorica', 'Postupka vo farbe',
];

const rankVal = (c) => RANKS.indexOf(c[0]) + 2;

function eval5(cards) {
  const vals = cards.map(rankVal).sort((a, b) => b - a);
  const flush = cards.every((c) => c[1] === cards[0][1]);
  const uniq = [...new Set(vals)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (vals[0] - vals[4] === 4) straightHigh = vals[0];
    else if (vals[0] === 14 && vals[1] === 5) straightHigh = 5; // A-2-3-4-5
  }
  const counts = {};
  for (const v of vals) counts[v] = (counts[v] || 0) + 1;
  const g = Object.entries(counts)
    .map(([v, c]) => ({ v: +v, c }))
    .sort((a, b) => b.c - a.c || b.v - a.v);
  const gv = g.map((x) => x.v);

  if (straightHigh && flush) return [8, straightHigh];
  if (g[0].c === 4) return [7, ...gv];
  if (g[0].c === 3 && g[1].c === 2) return [6, ...gv];
  if (flush) return [5, ...vals];
  if (straightHigh) return [4, straightHigh];
  if (g[0].c === 3) return [3, ...gv];
  if (g[0].c === 2 && g[1].c === 2) return [2, ...gv];
  if (g[0].c === 2) return [1, ...gv];
  return [0, ...vals];
}

function compare(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}

function bestHand(cards) {
  let best = null;
  let bestCards = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const five = [cards[a], cards[b], cards[c], cards[d], cards[e]];
            const s = eval5(five);
            if (!best || compare(s, best) > 0) { best = s; bestCards = five; }
          }
  let name = NAMES[best[0]];
  if (best[0] === 8 && best[1] === 14) name = 'Kráľovská postupka';
  return { score: best, name, cards: bestCards };
}

module.exports = { bestHand, compare, eval5 };
