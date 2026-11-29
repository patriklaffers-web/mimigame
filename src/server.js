// HTTP + WebSocket server pre poker
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const { Table } = require('./game');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, '..', 'public');
const tables = new Map(); // kód -> { table, sockets: Map<playerId, Set<ws>> }

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  const file = url === '/' || !path.extname(url) ? 'index.html' : path.basename(url);
  const full = path.join(PUBLIC, file);
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Nenájdené'); }
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    res.writeHead(200, { 'Content-Type': types[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
});

function makeCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let c;
  do { c = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); }
  while (tables.has(c));
  return c;
}

function broadcast(room) {
  for (const [pid, set] of room.sockets) {
    const msg = JSON.stringify({ t: 'state', state: room.table.view(pid) });
    for (const ws of set) if (ws.readyState === 1) ws.send(msg);
  }
}

function createRoom(opts) {
  const code = makeCode();
  const room = { sockets: new Map(), emptySince: 0 };
  room.table = new Table(code, { ...opts, onChange: () => broadcast(room) });
  tables.set(code, room);
  return room;
}

const clean = (s, n) => String(s || '').replace(/[<>]/g, '').trim().slice(0, n);
const num = (v, def, min, max) => { const x = Math.floor(Number(v)); return Number.isFinite(x) ? Math.max(min, Math.min(max, x)) : def; };

const wss = new WebSocketServer({ server });
wss.on('connection', (ws) => {
  let room = null;
  let pid = null;
  const send = (o) => ws.readyState === 1 && ws.send(JSON.stringify(o));

  ws.on('message', (raw) => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    try {
      if (m.t === 'create' || m.t === 'join') {
        const name = clean(m.name, 16);
        const token = clean(m.token, 64);
        if (!name) throw new Error('Zadaj meno.');
        if (!token) throw new Error('Chýba identifikátor.');
        let r;
        if (m.t === 'create') {
          const bb = num(m.bb, 20, 2, 10000);
          r = createRoom({ bb, sb: Math.max(1, Math.floor(bb / 2)), startChips: num(m.chips, 1000, bb * 10, 1000000) });
        } else {
          r = tables.get(clean(m.code, 8).toUpperCase());
          if (!r) throw new Error('Stôl s týmto kódom neexistuje.');
        }
        if (room && room !== r) leave();
        room = r; pid = token;
        room.table.addPlayer(pid, name);
        if (!room.sockets.has(pid)) room.sockets.set(pid, new Set());
        room.sockets.get(pid).add(ws);
        room.table.fixHost();
        send({ t: 'joined', code: room.table.code });
        broadcast(room);
        return;
      }
      if (!room) throw new Error('Nie si pri stole.');
      const T = room.table;
      switch (m.t) {
        case 'start':
          if (T.hostId !== pid) throw new Error('Hru spúšťa len zakladateľ stola.');
          if (!T.startHand()) throw new Error('Potrebujete aspoň 2 hráčov so žetónmi.');
          break;
        case 'act':
          T.act(pid, String(m.action), m.amount);
          break;
        case 'rebuy':
          if (!T.rebuy(pid)) throw new Error('Dokúpiť sa dá len bez žetónov a mimo rozohranej hry.');
          break;
        case 'chat': {
          const text = clean(m.text, 200);
          const p = T.find(pid);
          if (text && p) T.addLog(`💬 ${p.name}: ${text}`);
          break;
        }
        case 'leave':
          leave();
          send({ t: 'left' });
          return;
        default:
          return;
      }
      broadcast(room);
    } catch (e) {
      send({ t: 'error', msg: e.message });
    }
  });

  function leave() {
    if (!room) return;
    const set = room.sockets.get(pid);
    if (set) { set.delete(ws); if (!set.size) room.sockets.delete(pid); }
    room.table.removePlayer(pid);
    broadcast(room);
    room = null; pid = null;
  }

  ws.on('close', () => {
    if (!room) return;
    const set = room.sockets.get(pid);
    if (set) { set.delete(ws); if (set.size) return; room.sockets.delete(pid); }
    const p = room.table.find(pid);
    if (p) { p.connected = false; room.table.fixHost(); }
    broadcast(room);
  });
});

// upratovanie: stoly bez pripojených hráčov zmažeme po 30 min
setInterval(() => {
  const now = Date.now();
  for (const [code, room] of tables) {
    if (room.sockets.size) { room.emptySince = 0; continue; }
    if (!room.emptySince) room.emptySince = now;
    else if (now - room.emptySince > 30 * 60 * 1000) { room.table.destroy(); tables.delete(code); }
  }
}, 60 * 1000).unref();

// ping, aby sa mŕtve spojenia zavreli
setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) { ws.terminate(); continue; }
    ws.isAlive = false; ws.ping();
  }
}, 25000).unref();
wss.on('connection', (ws) => { ws.isAlive = true; ws.on('pong', () => { ws.isAlive = true; }); });

server.listen(PORT, () => console.log(`Poker beží na http://localhost:${PORT}`));
