// Último Gol — cliente: telas, desenho do campo, controles e som.
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const sock = io();
  const TEAM = ['Vermelho', 'Azul'], COL = ['#ff5a3c', '#3d8bff'];
  let room = null, myCode = '', snaps = [], cur = null, rot = false, zoom = 0, banner = '', bannerUntil = 0;

  /* ---------- utilidades ---------- */
  function show(id) { for (const s of ['home', 'lobby', 'game']) $(s).hidden = s !== id; }
  let toastT;
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800); }
  const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
  const nick = () => { const n = $('nick').value.trim().slice(0, 14); store.set('ug-nick', n); return n || 'Jogador'; };
  const inviteLink = code => `${location.origin}/?sala=${code}`;

  /* ---------- tela inicial ---------- */
  const want = (new URLSearchParams(location.search).get('sala') || '').toUpperCase().slice(0, 4);
  $('nick').value = store.get('ug-nick');
  if (want) { $('joinBtn').hidden = false; $('joinCode').textContent = want; $('createBtn').textContent = 'Criar outra sala'; $('createBtn').classList.remove('pri'); }
  $('createBtn').onclick = () => { audio(); sock.emit('create', { name: nick() }, enter); };
  $('joinBtn').onclick = () => join(want);
  $('codeBtn').onclick = () => join($('codeIn').value.trim().toUpperCase());
  $('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') join($('codeIn').value.trim().toUpperCase()); });
  function join(code) { audio(); if (code.length !== 4) { $('homeErr').textContent = 'O código tem 4 letras.'; return; } sock.emit('join', { code, name: nick() }, enter); }
  function enter(res) {
    if (!res || !res.ok) { $('homeErr').textContent = (res && res.err) || 'Não deu para entrar agora.'; show('home'); return; }
    $('homeErr').textContent = '';
    myCode = res.code;
    history.replaceState(null, '', `?sala=${res.code}`);
  }

  // Se a conexão cair e voltar, entra de novo na mesma sala.
  sock.on('connect', () => { if (myCode) sock.emit('join', { code: myCode, name: nick() }, enter); });
  sock.on('disconnect', () => { if (myCode) toast('Conexão perdida. Tentando voltar…'); });

  /* ---------- sala ---------- */
  sock.on('room', r => {
    room = r;
    const host = r.host === sock.id, n = r.players.length;
    $('lCode').textContent = r.code;
    $('link').value = inviteLink(r.code);
    $('waBtn').href = 'https://wa.me/?text=' + encodeURIComponent(`Bora um Último Gol? Entra na minha sala: ${inviteLink(r.code)}`);
    for (const t of [0, 1]) {
      const ul = $('t' + t); ul.textContent = '';
      const list = r.players.filter(p => p.team === t);
      for (const p of list) {
        const li = document.createElement('li'); li.textContent = p.name;
        const tags = [p.id === sock.id && 'você', p.id === r.host && 'anfitrião'].filter(Boolean);
        if (tags.length) { const s = document.createElement('small'); s.textContent = ` (${tags.join(', ')})`; li.append(s); }
        ul.append(li);
      }
      if (!list.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'ninguém ainda'; ul.append(li); }
    }
    $('hostBox').hidden = !host;
    $('startBtn').disabled = !(n === 2 || n === 4);
    $('startBtn').textContent = n === 4 ? 'Começar 2x2' : 'Começar 1x1';
    $('lMsg').textContent = n === 1 ? 'Mande o link para a turma entrar.'
      : n === 3 ? 'Com 3 pessoas não fecha time: chame mais uma para o 2x2 ou alguém sai para o 1x1.'
      : host ? 'Os times são equilibrados automaticamente ao começar.' : 'Esperando o anfitrião começar a partida.';

    if (r.phase === 'lobby') { show('lobby'); $('end').hidden = true; snaps = []; cur = null; }
    else {
      show('game');
      const over = r.phase === 'over';
      $('end').hidden = !over;
      if (over) showEnd(host, n);
    }
    $('touch').hidden = !(touchDevice && r.phase !== 'lobby' && r.players.some(p => p.id === sock.id && p.playing));
  });
  $('copyBtn').onclick = async () => {
    const v = $('link').value;
    try { await navigator.clipboard.writeText(v); } catch { $('link').select(); document.execCommand && document.execCommand('copy'); }
    toast('Link copiado. É só colar no grupo!');
  };
  $('swapBtn').onclick = () => sock.emit('team');
  $('shufBtn').onclick = () => sock.emit('shuffle');
  $('startBtn').onclick = () => { audio(); sock.emit('start'); };
  $('remBtn').onclick = () => { audio(); sock.emit('rematch'); };
  $('lobBtn').onclick = () => sock.emit('lobby');
  $('exitBtn').onclick = () => { sock.emit('leave'); myCode = ''; room = null; history.replaceState(null, '', '/'); $('joinBtn').hidden = true; $('createBtn').textContent = 'Criar sala'; $('createBtn').classList.add('pri'); show('home'); };
  sock.on('notice', m => toast(m));

  function showEnd(host, n) {
    const s = cur || { sc: [0, 0], win: null };
    const w = s.win != null ? s.win : (s.sc[0] > s.sc[1] ? 0 : 1);
    const mine = room.players.find(p => p.id === sock.id);
    const playing = mine && mine.playing;
    $('endT').textContent = playing ? (mine.team === w ? 'Vitória!' : 'Derrota') + ` — ${TEAM[w]}` : `${TEAM[w]} venceu`;
    $('endT').style.color = COL[w];
    $('endS').textContent = `${s.sc[0]} × ${s.sc[1]}`;
    $('remBtn').hidden = $('lobBtn').hidden = !host;
    $('remBtn').disabled = !(n === 2 || n === 4);
    $('endMsg').textContent = host ? (n === 2 || n === 4 ? '' : 'A revanche precisa de 2 ou 4 pessoas na sala.') : 'Esperando o anfitrião chamar a revanche.';
  }

  /* ---------- estado do jogo ---------- */
  sock.on('state', s => {
    snaps.push({ t: performance.now(), s });
    if (snaps.length > 40) snaps.shift();
    const prev = cur; cur = s;
    $('s0').textContent = s.sc[0]; $('s1').textContent = s.sc[1];
    const clock = $('clock');
    if (s.sd) { clock.textContent = 'GOL DE OURO'; clock.className = 'gold'; }
    else { clock.textContent = `${Math.floor(s.t / 60)}:${String(s.t % 60).padStart(2, '0')}`; clock.className = ''; }
    if (s.ph === 'over' && (!prev || prev.ph !== 'over') && room) showEnd(room.host === sock.id, room.players.length);
    let b = '';
    if (s.ph === 'ready') b = String(s.pt);
    else if (s.ph === 'goal' && s.last) {
      const who = s.last.name ? (s.last.own ? `Gol contra de ${s.last.name}` : s.last.name) : '';
      b = `<span style="color:${COL[s.last.team]}">GOL!</span><small></small>`;
      setBanner(b, who);
      return;
    } else if (performance.now() < bannerUntil) return;
    setBanner(b);
  });
  function setBanner(html, sub) {
    if (html === banner && !sub) return;
    banner = html; $('banner').innerHTML = html; // html fixo, nunca com texto do usuário
    const small = $('banner').querySelector('small'); if (small) small.textContent = sub || '';
  }
  sock.on('fx', k => {
    if (k === 'kick') play('kick');
    else if (k === 'goal') play('goal');
    else if (k === 'whistle') play('whistle');
    else if (k === 'end') play('end');
    else if (k === 'sudden') { play('whistle'); bannerUntil = performance.now() + 2200; setBanner('<span style="color:#ffe14d">Gol de ouro!</span><small></small>', 'Quem marcar primeiro vence'); }
  });

  function interp() {
    const rt = performance.now() - 90;
    let a = null, b = null;
    for (let i = snaps.length - 1; i >= 0; i--) if (snaps[i].t <= rt) { a = snaps[i]; b = snaps[i + 1] || a; break; }
    if (!a) return snaps[0].s;
    const k = b === a ? 0 : Math.min(1, (rt - a.t) / (b.t - a.t));
    const A = a.s, B = b.s, L = (x, y) => x + (y - x) * k;
    const old = new Map(A.p.map(p => [p[0], p]));
    return { ...B, hw: L(A.hw, B.hw), hh: L(A.hh, B.hh), gh: L(A.gh, B.gh), b: [L(A.b[0], B.b[0]), L(A.b[1], B.b[1])],
      p: B.p.map(q => { const o = old.get(q[0]) || q; return [q[0], L(o[1], q[1]), L(o[2], q[2]), q[3], q[4]]; }) };
  }

  /* ---------- desenho ---------- */
  const cv = $('cv'), ctx = cv.getContext('2d');
  let VW = 0, VH = 0, DPR = 1;
  function resize() { DPR = Math.min(2, window.devicePixelRatio || 1); VW = innerWidth; VH = innerHeight; cv.width = VW * DPR; cv.height = VH * DPR; }
  addEventListener('resize', resize); resize();

  function draw() {
    requestAnimationFrame(draw);
    if (!snaps.length || $('game').hidden) return;
    const s = interp(), { hw, hh, gh } = s;
    rot = VH > VW * 1.05;
    const top = 64, availW = VW - 16, availH = VH - top - 12;
    const fw = (hw + 48) * 2, fh = (hh + 22) * 2;
    const target = rot ? Math.min(availW / fh, availH / fw) : Math.min(availW / fw, availH / fh);
    zoom = zoom ? zoom + (target - zoom) * 0.06 : target;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#0b2215'; ctx.fillRect(0, 0, VW, VH);
    ctx.translate(VW / 2, top + availH / 2);
    if (rot) ctx.rotate(-Math.PI / 2);
    ctx.scale(zoom, zoom);
    const M = ctx.getTransform();

    // muro em volta (é nele que a bola tabela)
    ctx.fillStyle = '#20262b'; ctx.fillRect(-hw - 12, -hh - 12, hw * 2 + 24, hh * 2 + 24);
    // gramado listrado
    const bands = 12, bw = (hw * 2) / bands;
    for (let i = 0; i < bands; i++) { ctx.fillStyle = i % 2 ? '#2f8f4a' : '#2a8343'; ctx.fillRect(-hw + i * bw, -hh, bw + 0.5, hh * 2); }
    // linhas
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 3;
    ctx.strokeRect(-hw + 4, -hh + 4, hw * 2 - 8, hh * 2 - 8);
    ctx.beginPath(); ctx.moveTo(0, -hh + 4); ctx.lineTo(0, hh - 4); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, Math.min(70, hh * 0.3), 0, 7); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
    const bx = Math.min(110, hw * 0.24), by = gh * 1.9;
    for (const sd of [-1, 1]) { ctx.strokeRect(sd > 0 ? hw - 4 - bx : -hw + 4, -by, bx, by * 2); }
    // gols (vermelho defende a esquerda, azul a direita)
    for (const [sd, t] of [[-1, 0], [1, 1]]) {
      const x0 = sd < 0 ? -hw - 40 : hw;
      ctx.fillStyle = t ? 'rgba(61,139,255,.28)' : 'rgba(255,90,60,.28)'; ctx.fillRect(x0, -gh, 40, gh * 2);
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); for (let y = -gh; y <= gh; y += 10) { ctx.moveTo(x0, y); ctx.lineTo(x0 + 40, y); } for (let x = 0; x <= 40; x += 10) { ctx.moveTo(x0 + x, -gh); ctx.lineTo(x0 + x, gh); } ctx.stroke();
      ctx.fillStyle = '#fff'; for (const y of [-gh, gh]) { ctx.beginPath(); ctx.arc(sd * hw, y, 6, 0, 7); ctx.fill(); }
    }
    // jogadores
    for (const [id, x, y, t, ch] of s.p) {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(x + 4, y + 5, 18, 0, 7); ctx.fill();
      ctx.fillStyle = COL[t]; ctx.beginPath(); ctx.arc(x, y, 18, 0, 7); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
      if (id === sock.id) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 25, 0, 7); ctx.stroke(); }
      if (ch > 0) { ctx.strokeStyle = '#ffe14d'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(x, y, 31, -Math.PI / 2, -Math.PI / 2 + ch * Math.PI * 2); ctx.stroke(); }
    }
    // bola
    const [qx, qy] = s.b;
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(qx + 3, qy + 4, 11, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(qx, qy, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = '#1b1b1b'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(qx, qy, 4, 0, 7); ctx.fill();

    // nomes sempre na horizontal da tela
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.font = '700 13px Rubik, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    for (const [id, x, y] of s.p) {
      const pt = M.transformPoint(new DOMPoint(x, y)), px = pt.x / DPR, py = pt.y / DPR - 32 * zoom - 4;
      const p = room && room.players.find(q => q.id === id);
      const name = p ? p.name : '';
      ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.strokeText(name, px, py);
      ctx.fillStyle = id === sock.id ? '#ffe14d' : '#fff'; ctx.fillText(name, px, py);
      if (id === sock.id) $('kickBtn').style.setProperty('--c', s.p.find(q => q[0] === id)[4]);
    }
  }
  requestAnimationFrame(draw);

  /* ---------- controles ---------- */
  const touchDevice = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  const keys = {}, stick = { x: 0, y: 0 };
  let kTouch = false, lastSent = '';
  const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || !KEYS.includes(e.code)) return;
    e.preventDefault(); if (!keys[e.code]) { keys[e.code] = true; audio(); sendInput(); }
  });
  addEventListener('keyup', e => { if (KEYS.includes(e.code)) { keys[e.code] = false; sendInput(); } });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; kTouch = false; stick.x = stick.y = 0; sendInput(); });

  function getInput() {
    let sx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + stick.x;
    let sy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + stick.y;
    const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }
    // com o campo girado (celular em pé), converte a direção da tela para a do campo
    const wx = rot ? -sy : sx, wy = rot ? sx : sy;
    return { x: +wx.toFixed(2), y: +wy.toFixed(2), k: !!(keys.Space || kTouch) };
  }
  function sendInput() {
    if (!room || room.phase === 'lobby') return;
    const i = getInput(), s = JSON.stringify(i);
    if (s !== lastSent) { lastSent = s; sock.emit('input', i); }
  }
  setInterval(sendInput, 50);

  // joystick: toque e arraste em qualquer ponto da tela (menos no botão de chute)
  const pad = $('touch'), st = $('stick'), knob = st.firstElementChild, R = 55;
  let sid = null, ox = 0, oy = 0;
  pad.addEventListener('pointerdown', e => {
    if (e.target.id === 'kickBtn' || sid !== null) return;
    audio(); sid = e.pointerId; ox = e.clientX; oy = e.clientY;
    st.style.left = ox + 'px'; st.style.top = oy + 'px'; st.hidden = false; knob.style.transform = '';
    try { pad.setPointerCapture(sid); } catch {}
  });
  pad.addEventListener('pointermove', e => {
    if (e.pointerId !== sid) return;
    let dx = e.clientX - ox, dy = e.clientY - oy; const l = Math.hypot(dx, dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    knob.style.transform = `translate(${dx}px,${dy}px)`;
    const m = Math.hypot(dx, dy) / R;
    stick.x = m < 0.15 ? 0 : dx / R; stick.y = m < 0.15 ? 0 : dy / R;
    sendInput();
  });
  const endStick = e => { if (e.pointerId !== sid) return; sid = null; st.hidden = true; stick.x = stick.y = 0; sendInput(); };
  pad.addEventListener('pointerup', endStick); pad.addEventListener('pointercancel', endStick);
  const kb = $('kickBtn');
  kb.addEventListener('pointerdown', e => { e.preventDefault(); audio(); kTouch = true; try { kb.setPointerCapture(e.pointerId); } catch {} sendInput(); });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) kb.addEventListener(ev, () => { if (kTouch) { kTouch = false; sendInput(); } });
  kb.addEventListener('contextmenu', e => e.preventDefault());

  /* ---------- som ---------- */
  let ac = null;
  function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); } catch {} }
  function tone(f, d, type, v, to) {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d);
  }
  function noise(d, v) {
    const n = Math.floor(ac.sampleRate * d), b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0);
    for (let i = 0; i < n; i++) c[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * i / n);
    const s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 900; g.gain.value = v; s.buffer = b;
    s.connect(f).connect(g).connect(ac.destination); s.start();
  }
  function play(k) {
    if (!ac) return;
    try {
      if (k === 'kick') tone(160, 0.12, 'triangle', 0.25, 60);
      else if (k === 'whistle') tone(2400, 0.35, 'square', 0.04, 2300);
      else if (k === 'goal') { noise(1.6, 0.5); tone(2400, 0.25, 'square', 0.04); }
      else if (k === 'end') { tone(2400, 0.3, 'square', 0.04); setTimeout(() => tone(2400, 0.3, 'square', 0.04), 380); setTimeout(() => tone(2400, 0.7, 'square', 0.04, 2250), 760); }
    } catch {}
  }

  show('home');
})();
