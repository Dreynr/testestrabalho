'use strict';

/* ---------- Dados estáticos ---------- */

const MINE_DEFS = [
  { id: 'copper',   name: 'Cobre',    icon: '🟠', unlockCost: 0,           basePrice: 1,    workerBaseCost: 15,        workerBaseOutput: 1,   levelBaseCost: 60 },
  { id: 'iron',     name: 'Ferro',    icon: '⚙️', unlockCost: 1000,        basePrice: 3,    workerBaseCost: 60,        workerBaseOutput: 2.5, levelBaseCost: 250 },
  { id: 'silver',   name: 'Prata',    icon: '⚪', unlockCost: 25000,       basePrice: 9,    workerBaseCost: 300,       workerBaseOutput: 6,   levelBaseCost: 1200 },
  { id: 'gold',     name: 'Ouro',     icon: '🟡', unlockCost: 500000,      basePrice: 24,   workerBaseCost: 1500,      workerBaseOutput: 15,  levelBaseCost: 6000 },
  { id: 'platinum', name: 'Platina',  icon: '⚪', unlockCost: 12000000,    basePrice: 65,   workerBaseCost: 7500,      workerBaseOutput: 38,  levelBaseCost: 30000 },
  { id: 'diamond',  name: 'Diamante', icon: '💎', unlockCost: 300000000,   basePrice: 180,  workerBaseCost: 38000,     workerBaseOutput: 95,  levelBaseCost: 150000 },
];

const RIVAL_DEFS = [
  { id: 1, name: 'Mineradora Silva & Filhos',   cost: 8000,          share: 10 },
  { id: 2, name: 'Ferro Atlântico Ltda',        cost: 80000,         share: 15 },
  { id: 3, name: 'Grupo Prata Continental',     cost: 900000,        share: 15 },
  { id: 4, name: 'Consórcio Ouro do Vale',      cost: 12000000,      share: 20 },
  { id: 5, name: 'Platina Global Corp',         cost: 150000000,     share: 20 },
  { id: 6, name: 'Diamante Eterno S.A.',        cost: 2500000000,    share: 20 },
];

const WORKER_COST_GROWTH = 1.15;
const LEVEL_COST_GROWTH = 1.6;
const CLICK_UPGRADE_GROWTH = 1.5;
const CLICK_UPGRADE_BASE_COST = 40;
const SAVE_KEY = 'mineracaoIdleSave_v1';
const OFFLINE_CAP_SECONDS = 8 * 3600;

const HELMET_COST = 5000;
const HELMET_CLICK_BONUS = 0.10;

const PICKAXE_TIERS = [
  { min: 0,  name: 'Madeira',   handle: '#8a5a2b', head: '#6b4423' },
  { min: 3,  name: 'Bronze',    handle: '#8a5a2b', head: '#cd7f32' },
  { min: 7,  name: 'Ferro',     handle: '#5a5a5a', head: '#9fa3a8' },
  { min: 13, name: 'Ouro',      handle: '#6b4c14', head: '#e6c34a' },
  { min: 21, name: 'Diamante',  handle: '#2b6a6e', head: '#7fe3e8' },
  { min: 36, name: 'Lendária',  handle: '#5a2b8a', head: 'rainbow' },
];

function pickaxeTierFor(level) {
  let t = PICKAXE_TIERS[0];
  for (const p of PICKAXE_TIERS) if (level >= p.min) t = p;
  return t;
}

const MINE_THEME = {
  copper:   { top: '#4a2f1c', bottom: '#241408', rock: '#8a5a35', rockDark: '#5c3a20', sparkle: false },
  iron:     { top: '#3a3f45', bottom: '#181b1f', rock: '#7d858c', rockDark: '#4d5459', sparkle: false },
  silver:   { top: '#454045', bottom: '#201d22', rock: '#b9b9c2', rockDark: '#7d7d86', sparkle: false },
  gold:     { top: '#4a3a10', bottom: '#221a06', rock: '#c9a227', rockDark: '#8a6e18', sparkle: false },
  platinum: { top: '#2a3a45', bottom: '#0f161c', rock: '#a8c4d0', rockDark: '#6f8a94', sparkle: true },
  diamond:  { top: '#1a1a3a', bottom: '#08081a', rock: '#4a6ee0', rockDark: '#2a3f8a', sparkle: true },
};

/* ---------- Áudio (sintetizado, sem arquivos externos) ---------- */

let audioCtx = null;

function getAudioCtx() {
  if (!state.soundEnabled) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function playTone(freq, duration, type, startOffset, peakGain) {
  const ac = getAudioCtx();
  if (!ac) return;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  const t0 = ac.currentTime + (startOffset || 0);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.linearRampToValueAtTime(peakGain != null ? peakGain : 0.12, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function playHitSound() { playTone(180 + Math.random() * 40, 0.08, 'square', 0, 0.07); }
function playBreakSound() {
  playTone(420, 0.05, 'square', 0, 0.1);
  playTone(160, 0.2, 'sawtooth', 0.03, 0.09);
}
function playCoinSound() {
  playTone(880, 0.08, 'sine', 0, 0.07);
  playTone(1320, 0.12, 'sine', 0.06, 0.07);
}
function playBuySound() {
  playTone(520, 0.09, 'triangle', 0, 0.08);
  playTone(700, 0.09, 'triangle', 0.05, 0.08);
}
function playFanfareSound() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => playTone(f, 0.35, 'triangle', i * 0.11, 0.1));
}

/* ---------- Estado ---------- */

function freshState() {
  const mines = {};
  MINE_DEFS.forEach((m, i) => {
    mines[m.id] = { unlocked: i === 0, workers: 0, level: 0 };
  });
  const rivals = {};
  RIVAL_DEFS.forEach(r => { rivals[r.id] = false; });

  return {
    money: 0,
    totalEarned: 0,
    prestigePoints: 0,
    clickLevel: 0,
    hasHelmet: false,
    soundEnabled: true,
    selectedMine: MINE_DEFS[0].id,
    mines,
    rivals,
    marketShare: 0,
    monopolyNotified: false,
    lastSave: Date.now(),
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw);
    const fresh = freshState();
    // merge para tolerar saves de versões anteriores
    return Object.assign(fresh, parsed, {
      mines: Object.assign(fresh.mines, parsed.mines),
      rivals: Object.assign(fresh.rivals, parsed.rivals),
    });
  } catch (e) {
    console.warn('Falha ao carregar save, iniciando novo jogo.', e);
    return freshState();
  }
}

function saveState() {
  state.lastSave = Date.now();
  localStorage.setItem(SAVE_KEY, JSON.stringify(state));
}

/* ---------- Cálculos ---------- */

function prestigeMultiplier() {
  return 1 + state.prestigePoints * 0.02;
}

function mineDef(id) {
  return MINE_DEFS.find(m => m.id === id);
}

function mineLevelMultiplier(level) {
  return 1 + level * 0.5;
}

function workerCost(def, ownedWorkers) {
  return Math.ceil(def.workerBaseCost * Math.pow(WORKER_COST_GROWTH, ownedWorkers));
}

function levelUpCost(def, level) {
  return Math.ceil(def.levelBaseCost * Math.pow(LEVEL_COST_GROWTH, level));
}

function clickUpgradeCost() {
  return Math.ceil(CLICK_UPGRADE_BASE_COST * Math.pow(CLICK_UPGRADE_GROWTH, state.clickLevel));
}

function mineIncomePerSecond(id) {
  const def = mineDef(id);
  const m = state.mines[id];
  if (!m.unlocked) return 0;
  return m.workers * def.workerBaseOutput * mineLevelMultiplier(m.level) * def.basePrice * prestigeMultiplier();
}

function totalIncomePerSecond() {
  return MINE_DEFS.reduce((sum, def) => sum + mineIncomePerSecond(def.id), 0);
}

/* valor do clique manual: escala com o tier da mina selecionada e o nível da picareta */
function simpleClickValue() {
  const def = mineDef(state.selectedMine);
  const helmetMult = state.hasHelmet ? 1 + HELMET_CLICK_BONUS : 1;
  return def.basePrice * (2 + state.clickLevel * 1.5) * prestigeMultiplier() * helmetMult;
}

function recomputeMarketShare() {
  state.marketShare = RIVAL_DEFS.reduce((sum, r) => sum + (state.rivals[r.id] ? r.share : 0), 0);
}

function rivalProductionBonus() {
  // cada rival comprado dá +5% de produção global (sinergia de monopólio)
  const owned = RIVAL_DEFS.filter(r => state.rivals[r.id]).length;
  return 1 + owned * 0.05;
}

/* ---------- Formatação ---------- */

function formatNumber(n) {
  if (n === null || n === undefined || isNaN(n)) return '0';
  const sign = n < 0 ? '-' : '';
  n = Math.abs(n);
  if (n < 1000) {
    return sign + (n < 10 ? n.toFixed(2) : n < 100 ? n.toFixed(1) : Math.floor(n).toString());
  }
  const units = ['K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  let idx = Math.floor(Math.log10(n) / 3) - 1;
  if (idx >= units.length) idx = units.length - 1;
  const scaled = n / Math.pow(1000, idx + 1);
  return sign + scaled.toFixed(2) + units[idx];
}

function formatMoney(n) {
  return 'R$ ' + formatNumber(n);
}

/* ---------- Ações ---------- */

function addMoney(amount) {
  state.money += amount;
  state.totalEarned += amount;
}

function trySpend(amount) {
  if (state.money >= amount) {
    state.money -= amount;
    return true;
  }
  return false;
}

function buyWorker(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (!m.unlocked) return;
  const cost = workerCost(def, m.workers);
  if (trySpend(cost)) {
    m.workers += 1;
    playBuySound();
    render();
  }
}

function buyMaxWorkers(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (!m.unlocked) return;
  let bought = 0;
  while (true) {
    const cost = workerCost(def, m.workers);
    if (!trySpend(cost)) break;
    m.workers += 1;
    bought += 1;
    if (bought > 100000) break; // segurança
  }
  if (bought > 0) playBuySound();
  render();
}

function buyLevel(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (!m.unlocked) return;
  const cost = levelUpCost(def, m.level);
  if (trySpend(cost)) {
    m.level += 1;
    playBuySound();
    render();
  }
}

function unlockMine(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (m.unlocked) return;
  if (trySpend(def.unlockCost)) {
    m.unlocked = true;
    playBuySound();
    startMineTransition();
    state.selectedMine = mineId;
    render();
  }
}

function selectMine(mineId) {
  if (!state.mines[mineId].unlocked || mineId === state.selectedMine) return;
  startMineTransition();
  state.selectedMine = mineId;
  render();
}

function buyClickUpgrade() {
  const cost = clickUpgradeCost();
  if (trySpend(cost)) {
    state.clickLevel += 1;
    playBuySound();
    render();
  }
}

function buyHelmet() {
  if (state.hasHelmet) return;
  if (trySpend(HELMET_COST)) {
    state.hasHelmet = true;
    playBuySound();
    render();
  }
}

function buyRival(id) {
  const def = RIVAL_DEFS.find(r => r.id === id);
  if (state.rivals[id]) return;
  if (trySpend(def.cost)) {
    state.rivals[id] = true;
    playBuySound();
    recomputeMarketShare();
    if (state.marketShare >= 100 && !state.monopolyNotified) {
      state.monopolyNotified = true;
      playFanfareSound();
      showMonopolyModal();
    }
    render();
  }
}

function toggleSound() {
  state.soundEnabled = !state.soundEnabled;
  if (state.soundEnabled) getAudioCtx();
  renderSoundToggle();
  saveState();
}

function prestigeGainPreview() {
  if (state.totalEarned <= 0) return 0;
  return Math.floor(Math.cbrt(state.totalEarned / 1e6));
}

function doPrestige() {
  if (state.marketShare < 100) return;
  const gain = prestigeGainPreview();
  const soundWasOn = state.soundEnabled;
  const newState = freshState();
  newState.prestigePoints = state.prestigePoints + gain;
  newState.soundEnabled = soundWasOn;
  state = newState;
  playFanfareSound();
  saveState();
  render();
}

function hardReset() {
  if (!confirm('Isso vai apagar todo o seu progresso, incluindo pontos de prestígio. Tem certeza?')) return;
  state = freshState();
  saveState();
  render();
}

/* ---------- Renderização ---------- */

const el = sel => document.querySelector(sel);

function renderHeader() {
  el('#money').textContent = formatMoney(state.money);
  el('#income').textContent = formatMoney(totalIncomePerSecond() * rivalProductionBonus()) + '/s';
  el('#marketShareText').textContent = state.marketShare + '%';
  el('#prestigePoints').textContent = state.prestigePoints + ' pts';
}

function renderMineSelector() {
  const container = el('#mineSelector');
  container.innerHTML = '';
  MINE_DEFS.forEach(def => {
    const m = state.mines[def.id];
    const btn = document.createElement('button');
    btn.className = 'mine-chip' + (state.selectedMine === def.id ? ' selected' : '');
    btn.textContent = `${def.icon} ${def.name}`;
    btn.disabled = !m.unlocked;
    btn.title = m.unlocked ? '' : `Desbloqueie por ${formatMoney(def.unlockCost)}`;
    btn.addEventListener('click', () => selectMine(def.id));
    container.appendChild(btn);
  });
}

function renderGearPanel() {
  const tier = pickaxeTierFor(state.clickLevel);
  el('#pickaxeLevelText').textContent = `Nível ${state.clickLevel} · ${tier.name}`;
  const cost = clickUpgradeCost();
  el('#clickUpgradeCost').textContent = formatMoney(cost);
  el('#buyClickUpgrade').disabled = state.money < cost;

  el('#helmetStatusText').textContent = state.hasHelmet
    ? `Equipado (+${Math.round(HELMET_CLICK_BONUS * 100)}% por clique)`
    : 'Não equipado';
  const helmetBtn = el('#buyHelmet');
  if (state.hasHelmet) {
    helmetBtn.disabled = true;
    helmetBtn.innerHTML = 'Equipado';
  } else {
    helmetBtn.innerHTML = `Comprar (<span>${formatMoney(HELMET_COST)}</span>)`;
    helmetBtn.disabled = state.money < HELMET_COST;
  }

  const def = mineDef(state.selectedMine);
  el('#sceneHint').textContent = `Clique no minerador para uma marretada extra! (+${formatMoney(simpleClickValue())} em ${def.name})`;
}

function renderMinesGrid() {
  const grid = el('#minesGrid');
  grid.innerHTML = '';
  MINE_DEFS.forEach(def => {
    const m = state.mines[def.id];
    const card = document.createElement('div');
    card.className = 'mine-card' + (m.unlocked ? '' : ' locked');

    if (!m.unlocked) {
      card.innerHTML = `
        <h3>${def.icon} ${def.name} 🔒</h3>
        <div class="mine-sub">Preço de venda: ${formatMoney(def.basePrice)} / unidade</div>
        <button class="unlock-btn" ${state.money < def.unlockCost ? 'disabled' : ''}>
          Desbloquear (${formatMoney(def.unlockCost)})
        </button>
      `;
      card.querySelector('.unlock-btn').addEventListener('click', () => unlockMine(def.id));
      grid.appendChild(card);
      return;
    }

    const wCost = workerCost(def, m.workers);
    const lCost = levelUpCost(def, m.level);
    const income = mineIncomePerSecond(def.id);

    card.innerHTML = `
      <h3>${def.icon} ${def.name}</h3>
      <div class="mine-sub">Nível ${m.level} · ${m.workers} funcionário(s)</div>
      <div class="mine-row"><span>Produção</span><strong>${formatMoney(income)}/s</strong></div>
      <div class="mine-row"><span>Preço base</span><strong>${formatMoney(def.basePrice)}</strong></div>
      <div class="mine-actions">
        <button class="buy-worker" ${state.money < wCost ? 'disabled' : ''}>Contratar<br>${formatMoney(wCost)}</button>
        <button class="buy-worker-max">Contratar máx.</button>
        <button class="buy-level" ${state.money < lCost ? 'disabled' : ''}>Melhorar mina<br>${formatMoney(lCost)}</button>
      </div>
    `;
    card.querySelector('.buy-worker').addEventListener('click', () => buyWorker(def.id));
    card.querySelector('.buy-worker-max').addEventListener('click', () => buyMaxWorkers(def.id));
    card.querySelector('.buy-level').addEventListener('click', () => buyLevel(def.id));
    grid.appendChild(card);
  });
}

function renderMarket() {
  el('#marketShareBig').textContent = state.marketShare + '%';
  el('#marketProgress').style.width = state.marketShare + '%';

  const grid = el('#rivalsGrid');
  grid.innerHTML = '';
  RIVAL_DEFS.forEach(def => {
    const owned = state.rivals[def.id];
    const card = document.createElement('div');
    card.className = 'rival-card' + (owned ? ' owned' : '');
    card.innerHTML = `
      <h4>${def.name}</h4>
      <div class="rival-share">Fatia de mercado: +${def.share}%</div>
      ${owned
        ? `<div class="owned-tag">✔ Adquirida</div>`
        : `<button ${state.money < def.cost ? 'disabled' : ''}>Comprar por ${formatMoney(def.cost)}</button>`}
    `;
    if (!owned) {
      card.querySelector('button').addEventListener('click', () => buyRival(def.id));
    }
    grid.appendChild(card);
  });
}

function renderPrestige() {
  el('#ppNow').textContent = state.prestigePoints;
  el('#ppBonus').textContent = '+' + Math.round((prestigeMultiplier() - 1) * 100) + '%';
  el('#ppGain').textContent = prestigeGainPreview();
  const btn = el('#prestigeBtn');
  if (state.marketShare >= 100) {
    btn.disabled = false;
    btn.textContent = `Fundir império (+${prestigeGainPreview()} pontos de prestígio)`;
  } else {
    btn.disabled = true;
    btn.textContent = 'Alcance 100% do mercado para fundir';
  }
}

function renderSoundToggle() {
  const btn = el('#soundToggle');
  btn.textContent = state.soundEnabled ? '🔊' : '🔇';
  btn.classList.toggle('muted', !state.soundEnabled);
}

function render() {
  renderHeader();
  renderMineSelector();
  renderGearPanel();
  renderMinesGrid();
  renderMarket();
  renderPrestige();
  renderSoundToggle();
  rebuildHelpers();
}

/* ---------- Cena animada do minerador ---------- */

const SWING_DURATION = 260; // ms, duração da animação de marretada
const PLAYER_X = 560, PLAYER_Y = 244;
const PLAYER_ROCK_X = 628, PLAYER_ROCK_Y = 234;
const HELPER_Y = 270, HELPER_START_X = 60, HELPER_SPACING = 72, HELPER_ROCK_OFFSET = 34;
const MINE_WALK_DISTANCE = 160;
const MINE_TRANSITION_DURATION = 900; // ms

let canvas = null;
let ctx = null;
let lastFrameTime = null;
let particles = [];
let floatingTexts = [];
let helpers = [];
let helpersOverflow = 0;
let mineTransition = null; // { startTime, duration, fromTheme }

const player = {
  x: PLAYER_X, y: PLAYER_Y, phase: 0, swinging: false,
  swingStart: 0, hitDone: false, nextSwingAt: 0, period: 900,
  rockHits: 0, rockMaxHits: 4,
};

function rr(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

function currentTheme() {
  return MINE_THEME[state.selectedMine] || MINE_THEME.copper;
}

function rebuildHelpers() {
  const m = state.mines[state.selectedMine];
  const owned = m ? m.workers : 0;
  const count = Math.min(owned, 6);
  helpersOverflow = Math.max(0, owned - count);
  if (helpers.length === count) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  helpers = [];
  for (let i = 0; i < count; i++) {
    helpers.push({
      x: HELPER_START_X + i * HELPER_SPACING, y: HELPER_Y,
      phase: 0, swinging: false, swingStart: 0, hitDone: false,
      nextSwingAt: now + Math.random() * 1500,
      period: 1100 + Math.random() * 700,
      rockHits: 0, rockMaxHits: 3,
    });
  }
}

function spawnBreakParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 40 + Math.random() * 90;
    particles.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 60,
      life: 0, maxLife: 0.5 + Math.random() * 0.4, color, size: 3 + Math.random() * 3,
    });
  }
}

function spawnFloatingText(x, y, text, color, big) {
  floatingTexts.push({ x, y, vy: -28, life: 0, maxLife: big ? 1.3 : 1.0, text, color, big });
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life += dt;
    if (p.life >= p.maxLife) { particles.splice(i, 1); continue; }
    p.vy += 220 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

function updateFloatingTexts(dt) {
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const t = floatingTexts[i];
    t.life += dt;
    if (t.life >= t.maxLife) { floatingTexts.splice(i, 1); continue; }
    t.y += t.vy * dt;
  }
}

function onPlayerImpact(ch) {
  const theme = currentTheme();
  ch.rockHits++;
  playHitSound();
  spawnBreakParticles(PLAYER_ROCK_X, PLAYER_ROCK_Y, theme.rock, 5);
  if (ch.rockHits >= ch.rockMaxHits) {
    ch.rockHits = 0;
    playBreakSound();
    spawnBreakParticles(PLAYER_ROCK_X, PLAYER_ROCK_Y, theme.rock, 16);
    const periodSeconds = Math.max(ch.period / 1000, 0.3);
    const est = totalIncomePerSecond() * rivalProductionBonus() * periodSeconds;
    if (est > 0.005) {
      spawnFloatingText(PLAYER_ROCK_X, PLAYER_ROCK_Y - 28, '+' + formatMoney(est), 'rgba(224,169,76,0.9)', false);
    }
  }
}

function onHelperImpact(ch) {
  const theme = currentTheme();
  ch.rockHits++;
  spawnBreakParticles(ch.x + HELPER_ROCK_OFFSET, HELPER_Y, theme.rock, 3);
  if (ch.rockHits >= ch.rockMaxHits) ch.rockHits = 0;
}

/* clique/impacto do jogador tocam som; ajudantes ficam silenciosos para não poluir o áudio */

function startMineTransition() {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  mineTransition = { startTime: now, duration: MINE_TRANSITION_DURATION, fromTheme: currentTheme() };
  player.swinging = false;
  player.nextSwingAt = now + mineTransition.duration + 200;
}

function updateMineTransition(ts) {
  if (!mineTransition) return;
  const t = (ts - mineTransition.startTime) / mineTransition.duration;
  if (t >= 1) {
    mineTransition = null;
    player.x = PLAYER_X;
    return;
  }
  if (t < 0.45) {
    player.x = PLAYER_X + (t / 0.45) * MINE_WALK_DISTANCE;
  } else if (t < 0.55) {
    player.x = PLAYER_X + MINE_WALK_DISTANCE;
  } else {
    player.x = (PLAYER_X - MINE_WALK_DISTANCE) + ((t - 0.55) / 0.45) * MINE_WALK_DISTANCE;
  }
}

function updateCharacter(ch, now, onImpact) {
  if (ch === player) {
    ch.period = Math.max(280, 900 - state.clickLevel * 15);
  }
  if (ch.swinging) {
    const t = (now - ch.swingStart) / SWING_DURATION;
    ch.phase = Math.min(t, 1);
    if (t >= 0.5 && !ch.hitDone) { ch.hitDone = true; onImpact(ch); }
    if (t >= 1) { ch.swinging = false; ch.nextSwingAt = now + ch.period; }
  } else {
    if (!ch.nextSwingAt) ch.nextSwingAt = now + ch.period;
    if (now >= ch.nextSwingAt) { ch.swinging = true; ch.swingStart = now; ch.hitDone = false; ch.phase = 0; }
  }
}

function handleCanvasClick() {
  if (mineTransition) return; // não interrompe a caminhada entre minas
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  player.swinging = true;
  player.swingStart = now;
  player.hitDone = false;
  player.phase = 0;
  const gain = simpleClickValue();
  addMoney(gain);
  playCoinSound();
  spawnFloatingText(PLAYER_ROCK_X, PLAYER_ROCK_Y - 26, formatMoney(gain), '#ffe27a', true);
  render();
}

function drawBackground(w, h, theme) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, theme.top);
  grad.addColorStop(1, theme.bottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (theme.sparkle) {
    const now = performance.now();
    for (let i = 0; i < 40; i++) {
      const sx = (i * 53) % w;
      const sy = (i * 97) % (h * 0.6);
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(now / 600 + i));
      ctx.fillStyle = `rgba(255,255,255,${(0.5 * tw).toFixed(2)})`;
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  ctx.fillStyle = theme.rockDark;
  ctx.fillRect(0, h - 40, w, 40);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(0, h - 40, w, 6);
}

function drawRock(x, y, theme, hits, maxHits, shakeAmt) {
  const w = 60, h = 50;
  ctx.save();
  const jitter = shakeAmt ? (Math.random() - 0.5) * shakeAmt : 0;
  ctx.translate(x + jitter, y);
  ctx.fillStyle = theme.rockDark;
  rr(ctx, -w / 2, -h / 2, w, h, 10);
  ctx.fill();
  ctx.fillStyle = theme.rock;
  rr(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h - 6, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < hits; i++) {
    const ang = (i / maxHits) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(ang) * w * 0.35, Math.sin(ang) * h * 0.35);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHealthBar(x, y, w, ratio, small) {
  const h = small ? 4 : 7;
  const r = Math.max(0, Math.min(1, ratio));
  ctx.save();
  ctx.translate(x - w / 2, y);
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  rr(ctx, 0, 0, w, h, h / 2); ctx.fill();
  ctx.fillStyle = r > 0.6 ? '#6fbf73' : r > 0.3 ? '#e0a94c' : '#d9645f';
  rr(ctx, 0, 0, Math.max(2, w * r), h, h / 2); ctx.fill();
  ctx.restore();
}

function drawCharacter(ch, opts) {
  ctx.save();
  ctx.translate(ch.x, ch.y);
  ctx.scale(opts.scale * opts.facing, opts.scale);

  if (opts.prestigeGlow) {
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(0, -30, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const walkPhase = opts.walking ? performance.now() / 110 : 0;
  const legLiftA = opts.walking ? Math.sin(walkPhase) * 5 : 0;
  const legLiftB = opts.walking ? Math.sin(walkPhase + Math.PI) * 5 : 0;
  ctx.fillStyle = '#33404a';
  rr(ctx, -14, -6 + legLiftA, 10, 20, 3); ctx.fill();
  rr(ctx, 4, -6 + legLiftB, 10, 20, 3); ctx.fill();

  ctx.fillStyle = opts.outfitColor;
  rr(ctx, -16, -46, 32, 42, 6); ctx.fill();
  if (opts.prestigeTrim) {
    ctx.strokeStyle = '#ffe27a';
    ctx.lineWidth = 2;
    ctx.strokeRect(-16, -46, 32, 42);
  }

  ctx.fillStyle = '#e8b98a';
  ctx.beginPath();
  ctx.arc(0, -58, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#241a0c';
  ctx.beginPath();
  ctx.arc(5, -59, 1.6, 0, Math.PI * 2);
  ctx.fill();

  if (opts.hasHelmet) {
    ctx.fillStyle = '#d9c14a';
    ctx.beginPath();
    ctx.arc(0, -60, 14.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(-14.5, -60, 29, 4);
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath();
    ctx.arc(11, -60, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#fff6c9';
    ctx.beginPath();
    ctx.moveTo(11, -60);
    ctx.lineTo(52, -76);
    ctx.lineTo(52, -44);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const ARM_REST_ANGLE = -2.8;   // picareta erguida, pronta para golpear
  const ARM_STRIKE_ANGLE = -1.0; // picareta baixando em direção à rocha
  const swingT = ch.swinging ? Math.sin(ch.phase * Math.PI) : 0;
  const armAngle = ARM_REST_ANGLE + swingT * (ARM_STRIKE_ANGLE - ARM_REST_ANGLE);
  ctx.save();
  ctx.translate(10, -40);
  ctx.rotate(armAngle);
  ctx.fillStyle = '#e8b98a';
  rr(ctx, -4, -4, 8, 26, 3); ctx.fill();
  ctx.strokeStyle = opts.pickaxe.handle;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 20);
  ctx.lineTo(0, 50);
  ctx.stroke();
  if (opts.pickaxe.head === 'rainbow') {
    ctx.fillStyle = `hsl(${(performance.now() / 6) % 360}, 80%, 60%)`;
  } else {
    ctx.fillStyle = opts.pickaxe.head;
  }
  ctx.beginPath();
  ctx.moveTo(-14, 48);
  ctx.lineTo(14, 48);
  ctx.lineTo(0, 34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawScene(ts) {
  const w = canvas.width, h = canvas.height;
  const transitionT = mineTransition ? (ts - mineTransition.startTime) / mineTransition.duration : 1;
  const theme = (mineTransition && transitionT < 0.5) ? mineTransition.fromTheme : currentTheme();
  drawBackground(w, h, theme);

  if (!mineTransition) {
    const helperPickaxe = pickaxeTierFor(Math.max(0, state.clickLevel - 6));
    helpers.forEach(hch => {
      const shake = hch.swinging && hch.phase > 0.4 && hch.phase < 0.6 ? 3 : 0;
      drawRock(hch.x + HELPER_ROCK_OFFSET, HELPER_Y, theme, hch.rockHits, hch.rockMaxHits, shake);
      drawHealthBar(hch.x + HELPER_ROCK_OFFSET, HELPER_Y - 30, 30, 1 - hch.rockHits / hch.rockMaxHits, true);
      drawCharacter(hch, {
        scale: 0.6, facing: 1, outfitColor: '#455057',
        hasHelmet: false, prestigeGlow: false, prestigeTrim: false,
        pickaxe: helperPickaxe, walking: false,
      });
    });
    if (helpersOverflow > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '12px sans-serif';
      ctx.fillText(`+${helpersOverflow} mais`, 20, 24);
    }

    const shake = player.swinging && player.phase > 0.4 && player.phase < 0.6 ? 5 : 0;
    drawRock(PLAYER_ROCK_X, PLAYER_ROCK_Y, theme, player.rockHits, player.rockMaxHits, shake);
    drawHealthBar(PLAYER_ROCK_X, PLAYER_ROCK_Y - 42, 50, 1 - player.rockHits / player.rockMaxHits);
  }

  const prestigeOn = state.prestigePoints > 0;
  drawCharacter(player, {
    scale: 1.15, facing: 1,
    outfitColor: prestigeOn ? '#5a4a1f' : '#3a4a52',
    hasHelmet: state.hasHelmet,
    prestigeGlow: state.prestigePoints >= 10,
    prestigeTrim: prestigeOn,
    pickaxe: pickaxeTierFor(state.clickLevel),
    walking: !!mineTransition,
  });

  particles.forEach(p => {
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  });
  ctx.globalAlpha = 1;

  ctx.textAlign = 'center';
  floatingTexts.forEach(t => {
    ctx.globalAlpha = Math.max(0, 1 - t.life / t.maxLife);
    ctx.font = (t.big ? 'bold 18px' : '13px') + ' sans-serif';
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  });
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function animate(ts) {
  if (lastFrameTime == null) lastFrameTime = ts;
  const dt = Math.min((ts - lastFrameTime) / 1000, 0.05);
  lastFrameTime = ts;

  updateMineTransition(ts);
  if (!mineTransition) updateCharacter(player, ts, onPlayerImpact);
  helpers.forEach(h => updateCharacter(h, ts, onHelperImpact));
  updateParticles(dt);
  updateFloatingTexts(dt);
  drawScene(ts);

  requestAnimationFrame(animate);
}

function initCanvas() {
  canvas = document.getElementById('mineCanvas');
  ctx = canvas.getContext('2d');
  requestAnimationFrame(animate);
}

/* ---------- Modais ---------- */

function showOfflineModal(seconds, earned) {
  if (earned <= 0) return;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const timeStr = h > 0 ? `${h}h ${m}min` : `${m}min`;
  el('#offlineText').textContent = `Enquanto você estava fora (${timeStr}), suas minas produziram ${formatMoney(earned)}.`;
  el('#offlineModal').classList.remove('hidden');
}

function showMonopolyModal() {
  el('#monopolyModal').classList.remove('hidden');
}

/* ---------- Loop do jogo ---------- */

const TICK_MS = 100;

function tick() {
  const dtSeconds = TICK_MS / 1000;
  const income = totalIncomePerSecond() * rivalProductionBonus();
  if (income > 0) addMoney(income * dtSeconds);
  render();
}

/* ---------- Inicialização ---------- */

function applyOfflineProgress() {
  const now = Date.now();
  const elapsedSeconds = Math.max(0, (now - (state.lastSave || now)) / 1000);
  if (elapsedSeconds < 5) return;
  const cappedSeconds = Math.min(elapsedSeconds, OFFLINE_CAP_SECONDS);
  const income = totalIncomePerSecond() * rivalProductionBonus();
  const earned = income * cappedSeconds;
  if (earned > 0) {
    addMoney(earned);
    showOfflineModal(cappedSeconds, earned);
  }
}

function bindStaticEvents() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      el('#tab-' + btn.dataset.tab).classList.add('active');
    });
  });

  el('#mineCanvas').addEventListener('click', handleCanvasClick);
  el('#buyClickUpgrade').addEventListener('click', buyClickUpgrade);
  el('#buyHelmet').addEventListener('click', buyHelmet);
  el('#soundToggle').addEventListener('click', toggleSound);
  el('#prestigeBtn').addEventListener('click', doPrestige);
  el('#resetBtn').addEventListener('click', hardReset);
  el('#offlineClose').addEventListener('click', () => el('#offlineModal').classList.add('hidden'));
  el('#monopolyClose').addEventListener('click', () => el('#monopolyModal').classList.add('hidden'));
}

function init() {
  recomputeMarketShare();
  bindStaticEvents();
  applyOfflineProgress();
  initCanvas();
  render();
  setInterval(tick, TICK_MS);
  setInterval(saveState, 5000);
  window.addEventListener('beforeunload', saveState);
}

init();
