'use strict';
// Último Gol — servidor. Serve os arquivos de /public e controla salas, física, placar e cronômetro.
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/* ---------- arquivos estáticos ---------- */
const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { p = '/'; }
  if (p === '/health') { res.writeHead(200); return res.end('ok'); }
  if (p === '/' || !path.extname(p)) p = '/index.html';
  const file = path.join(PUB, path.normalize(p));
  if (!file.startsWith(PUB + path.sep)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Não encontrado'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});
const io = new Server(server);

/* ---------- regras ---------- */
const DT = 1 / 60;           // passo da física (60 Hz)
const DURATION = Number(process.env.UG_DURATION) || 90; // segundos de partida
const BASE_HW = 480, BASE_HH = 290; // meia largura / meia altura do campo inicial
const SHRINK = 0.9, MIN_SCALE = 0.6; // a cada gol o campo fica 10% menor, até 60%
const GOAL_HALF = 70;        // meia abertura do gol
const PR = 18, BR = 11;      // raio do jogador e da bola
const P_SPEED = 230;         // velocidade máxima do jogador
const REACH = PR + BR + 14;  // alcance do chute
const KICK_MIN = 300, KICK_MAX = 860, CHARGE_TIME = 0.9; // força do chute e tempo para carga total
const BALL_MAX = 1000;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const rooms = new Map();
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const r1 = v => Math.round(v * 10) / 10;
const cleanName = n => String(n || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 14) || 'Jogador';
function newCode() {
  let c;
  do { c = Array.from({ length: 4 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join(''); } while (rooms.has(c));
  return c;
}

function roomInfo(r) {
  const g = r.game;
  return {
    code: r.code, host: r.host, phase: g ? g.phase : 'lobby',
    players: r.players.map(p => ({ id: p.id, name: p.name, team: p.team, playing: !!(g && g.pl[p.id]) })),
  };
}
const pushRoom = r => io.to(r.code).emit('room', roomInfo(r));

// Deixa os times com o mesmo número de jogadores (2 → 1x1, 4 → 2x2).
function balance(r) {
  const n = r.players.length;
  if (n !== 2 && n !== 4) return false;
  for (const t of [0, 1]) {
    let mine = r.players.filter(p => p.team === t);
    while (mine.length > n / 2) { mine.pop().team = 1 - t; mine = r.players.filter(p => p.team === t); }
  }
  return true;
}

function dims(g) {
  const hw = BASE_HW * g.scale, hh = BASE_HH * g.scale;
  return { hw, hh, gh: Math.min(GOAL_HALF, hh * 0.42) };
}

function newGame(r) {
  if (!balance(r)) return false;
  const g = { scale: 1, score: [0, 0], time: DURATION, sudden: false, phase: 'ready', pt: 3, over: false,
    winner: null, last: null, touch: null, tick: 0, ball: { x: 0, y: 0, vx: 0, vy: 0 }, pl: {} };
  for (const p of r.players) g.pl[p.id] = { id: p.id, team: p.team, x: 0, y: 0, vx: 0, vy: 0, ix: 0, iy: 0, k: false, rel: false, kt: 0, cd: 0 };
  kickoff(g);
  r.game = g;
  pushRoom(r);
  return true;
}

function kickoff(g) {
  const { hw, hh } = dims(g), b = g.ball;
  b.x = b.y = b.vx = b.vy = 0;
  g.touch = null;
  for (const t of [0, 1]) {
    const side = t === 0 ? -1 : 1; // vermelho começa à esquerda e ataca para a direita
    const team = Object.values(g.pl).filter(p => p.team === t);
    team.forEach((p, i) => {
      if (team.length === 1) { p.x = side * hw * 0.5; p.y = 0; }
      else { p.x = side * hw * (i ? 0.62 : 0.3); p.y = (i ? 1 : -1) * hh * 0.35; }
      p.vx = p.vy = 0; p.kt = 0; p.rel = false;
    });
  }
}

function nameOf(r, id) { const p = r.players.find(q => q.id === id); return p ? p.name : ''; }

function scoreGoal(r, team) {
  const g = r.game;
  g.score[team]++;
  const scorer = g.pl[g.touch];
  g.last = { team, name: scorer ? nameOf(r, scorer.id) : '', own: !!(scorer && scorer.team !== team) };
  g.phase = 'goal';
  g.pt = 2;
  g.ball.vx *= 0.15; g.ball.vy *= 0.15;
  if (g.sudden) { g.over = true; g.winner = team; }
  io.to(r.code).emit('fx', 'goal');
}

function finish(r) {
  const g = r.game;
  g.phase = 'over';
  if (g.winner === null) g.winner = g.score[0] > g.score[1] ? 0 : 1;
  pushRoom(r);
  io.to(r.code).emit('fx', 'end');
}

// Bola nas paredes. Devolve true se saiu gol.
function walls(r, hw, hh, gh) {
  const b = r.game.ball;
  if (b.y < -hh + BR) { b.y = -hh + BR; b.vy = Math.abs(b.vy) * 0.85; }
  if (b.y > hh - BR) { b.y = hh - BR; b.vy = -Math.abs(b.vy) * 0.85; }
  if (Math.abs(b.y) < gh) { // na boca do gol: passou da linha, é gol
    if (b.x < -hw) { scoreGoal(r, 1); return true; }
    if (b.x > hw) { scoreGoal(r, 0); return true; }
  } else {
    if (b.x < -hw + BR) { b.x = -hw + BR; b.vx = Math.abs(b.vx) * 0.85; }
    if (b.x > hw - BR) { b.x = hw - BR; b.vx = -Math.abs(b.vx) * 0.85; }
  }
  return false;
}

function physics(r, dt) {
  const g = r.game, b = g.ball, { hw, hh, gh } = dims(g), ps = Object.values(g.pl);
  for (const p of ps) {
    if (p.cd > 0) p.cd -= dt;
    if (p.k) p.kt = Math.min(CHARGE_TIME, p.kt + dt);
    const sp = P_SPEED * (p.k ? 0.7 : 1), a = Math.min(1, 12 * dt);
    p.vx += (p.ix * sp - p.vx) * a;
    p.vy += (p.iy * sp - p.vy) * a;
    p.x = clamp(p.x + p.vx * dt, -hw + PR, hw - PR);
    p.y = clamp(p.y + p.vy * dt, -hh + PR, hh - PR);
    if (p.rel) { // soltou o botão: chuta com a força acumulada
      p.rel = false;
      const dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < REACH && p.cd <= 0) {
        const pw = KICK_MIN + (KICK_MAX - KICK_MIN) * (p.kt / CHARGE_TIME);
        b.vx = (dx / d) * pw + p.vx * 0.3;
        b.vy = (dy / d) * pw + p.vy * 0.3;
        p.cd = 0.25; g.touch = p.id;
        io.to(r.code).emit('fx', 'kick');
      }
      p.kt = 0;
    }
  }
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const a = ps[i], c = ps[j];
    let dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
    if (d < 2 * PR) {
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      const o = (2 * PR - d) / 2;
      a.x -= (dx / d) * o; a.y -= (dy / d) * o; c.x += (dx / d) * o; c.y += (dy / d) * o;
    }
  }
  const steps = 3;
  for (let s = 0; s < steps; s++) {
    const h = dt / steps;
    b.x += b.vx * h; b.y += b.vy * h;
    for (const p of ps) {
      let dx = b.x - p.x, dy = b.y - p.y, d = Math.hypot(dx, dy);
      const m = PR + BR;
      if (d < m) {
        if (d < 0.01) { dx = 1; dy = 0; d = 1; }
        const nx = dx / d, ny = dy / d;
        b.x = p.x + nx * m; b.y = p.y + ny * m;
        const vr = (b.vx - p.vx) * nx + (b.vy - p.vy) * ny;
        if (vr < 0) { b.vx -= 1.4 * vr * nx; b.vy -= 1.4 * vr * ny; }
        g.touch = p.id;
      }
    }
    if (walls(r, hw, hh, gh)) return;
  }
  const f = Math.exp(-0.8 * dt);
  b.vx *= f; b.vy *= f;
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > BALL_MAX) { b.vx *= BALL_MAX / sp; b.vy *= BALL_MAX / sp; }
}

function snapshot(g) {
  const d = dims(g);
  return {
    ph: g.phase, pt: Math.ceil(g.pt), t: Math.ceil(g.time), sd: g.sudden, sc: g.score,
    hw: r1(d.hw), hh: r1(d.hh), gh: r1(d.gh), b: [r1(g.ball.x), r1(g.ball.y)],
    p: Object.values(g.pl).map(p => [p.id, r1(p.x), r1(p.y), p.team, +(p.kt / CHARGE_TIME).toFixed(2)]),
    last: g.last, win: g.winner,
  };
}

function step(r) {
  const g = r.game;
  if (g.phase === 'ready') {
    g.pt -= DT;
    if (g.pt <= 0) { g.phase = 'play'; io.to(r.code).emit('fx', 'whistle'); }
  } else if (g.phase === 'goal') {
    g.pt -= DT;
    if (g.pt <= 0) {
      if (g.over) finish(r);
      else { g.scale = Math.max(MIN_SCALE, g.scale * SHRINK); kickoff(g); g.phase = 'ready'; g.pt = 2; }
    }
  } else if (g.phase === 'play') {
    g.time -= DT;
    if (g.time <= 0) {
      g.time = 0;
      if (g.score[0] !== g.score[1]) finish(r);
      else if (!g.sudden) { g.sudden = true; io.to(r.code).emit('fx', 'sudden'); }
    }
    if (g.phase === 'play') physics(r, DT);
  }
  if (++g.tick % 2 === 0) io.to(r.code).volatile.emit('state', snapshot(g)); // 30 envios por segundo
}

setInterval(() => { for (const r of rooms.values()) if (r.game) step(r); }, 1000 * DT);

/* ---------- conexões ---------- */
io.on('connection', sock => {
  let room = null;
  const me = () => room && room.players.find(p => p.id === sock.id);
  const isHost = () => room && room.host === sock.id;

  function addMe(name) {
    const reds = room.players.filter(p => p.team === 0).length;
    room.players.push({ id: sock.id, name: cleanName(name), team: reds <= room.players.length - reds ? 0 : 1 });
    sock.join(room.code);
    pushRoom(room);
  }

  function leave() {
    if (!room) return;
    const r = room, i = r.players.findIndex(p => p.id === sock.id);
    const who = i >= 0 ? r.players[i].name : '';
    if (i >= 0) r.players.splice(i, 1);
    sock.leave(r.code);
    room = null;
    if (!r.players.length) { rooms.delete(r.code); return; }
    if (r.host === sock.id) r.host = r.players[0].id;
    if (r.game && r.game.pl[sock.id] && r.game.phase !== 'over') {
      r.game = null;
      io.to(r.code).emit('notice', `${who} saiu. A partida foi encerrada.`);
    } else if (r.game && r.game.pl[sock.id]) {
      delete r.game.pl[sock.id];
    }
    pushRoom(r);
  }

  sock.on('create', (d, ack) => {
    if (typeof ack !== 'function') return;
    leave();
    room = { code: newCode(), host: sock.id, players: [], game: null };
    rooms.set(room.code, room);
    addMe(d && d.name);
    ack({ ok: true, code: room.code });
  });

  sock.on('join', (d, ack) => {
    if (typeof ack !== 'function') return;
    const r = rooms.get(String((d && d.code) || '').toUpperCase().trim());
    if (!r) return ack({ ok: false, err: 'Sala não encontrada. Confira o link ou crie uma nova.' });
    if (room === r) return ack({ ok: true, code: r.code });
    if (r.players.length >= 4) return ack({ ok: false, err: 'Essa sala já está cheia (máximo de 4).' });
    leave();
    room = r;
    addMe(d.name);
    ack({ ok: true, code: r.code });
  });

  sock.on('team', () => {
    const p = me();
    if (!p || room.game) return;
    p.team = 1 - p.team;
    pushRoom(room);
  });

  sock.on('shuffle', () => {
    if (!isHost() || room.game) return;
    const ps = [...room.players].sort(() => Math.random() - 0.5);
    ps.forEach((p, i) => { p.team = i % 2; });
    pushRoom(room);
  });

  sock.on('start', () => { if (isHost() && !room.game) newGame(room); });

  sock.on('rematch', () => {
    if (!isHost() || !room.game || room.game.phase !== 'over') return;
    if (!newGame(room)) sock.emit('notice', 'A revanche precisa de 2 ou 4 jogadores na sala.');
  });

  sock.on('lobby', () => {
    if (!isHost() || !room.game || room.game.phase !== 'over') return;
    room.game = null;
    pushRoom(room);
  });

  sock.on('input', d => {
    const p = room && room.game && room.game.pl[sock.id];
    if (!p || !d) return;
    let x = Number(d.x) || 0, y = Number(d.y) || 0;
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    p.ix = x; p.iy = y;
    const k = !!d.k;
    if (p.k && !k) p.rel = true;
    p.k = k;
  });

  sock.on('leave', leave);
  sock.on('disconnect', leave);
});

server.listen(PORT, () => {
  console.log(`\n⚽ Último Gol rodando em http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) {
    if (a.family === 'IPv4' && !a.internal) console.log(`   Na mesma rede (celular): http://${a.address}:${PORT}`);
  }
  console.log('');
});
