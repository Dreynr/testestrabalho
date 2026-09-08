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
  return def.basePrice * (2 + state.clickLevel * 1.5) * prestigeMultiplier();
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
  render();
}

function buyLevel(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (!m.unlocked) return;
  const cost = levelUpCost(def, m.level);
  if (trySpend(cost)) {
    m.level += 1;
    render();
  }
}

function unlockMine(mineId) {
  const def = mineDef(mineId);
  const m = state.mines[mineId];
  if (m.unlocked) return;
  if (trySpend(def.unlockCost)) {
    m.unlocked = true;
    state.selectedMine = mineId;
    render();
  }
}

function selectMine(mineId) {
  if (!state.mines[mineId].unlocked) return;
  state.selectedMine = mineId;
  render();
}

function buyClickUpgrade() {
  const cost = clickUpgradeCost();
  if (trySpend(cost)) {
    state.clickLevel += 1;
    render();
  }
}

function buyRival(id) {
  const def = RIVAL_DEFS.find(r => r.id === id);
  if (state.rivals[id]) return;
  if (trySpend(def.cost)) {
    state.rivals[id] = true;
    recomputeMarketShare();
    if (state.marketShare >= 100 && !state.monopolyNotified) {
      state.monopolyNotified = true;
      showMonopolyModal();
    }
    render();
  }
}

function prestigeGainPreview() {
  if (state.totalEarned <= 0) return 0;
  return Math.floor(Math.cbrt(state.totalEarned / 1e6));
}

function doPrestige() {
  if (state.marketShare < 100) return;
  const gain = prestigeGainPreview();
  const newState = freshState();
  newState.prestigePoints = state.prestigePoints + gain;
  state = newState;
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

function renderClickArea() {
  const def = mineDef(state.selectedMine);
  el('#digBtn').querySelector('span:last-child').textContent = `Minerar ${def.name}!`;
  el('#clickInfo').textContent = `+${formatMoney(simpleClickValue())} por clique`;
  const cost = clickUpgradeCost();
  el('#clickUpgradeCost').textContent = formatMoney(cost);
  el('#buyClickUpgrade').disabled = state.money < cost;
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

function render() {
  renderHeader();
  renderMineSelector();
  renderClickArea();
  renderMinesGrid();
  renderMarket();
  renderPrestige();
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

  el('#digBtn').addEventListener('click', () => {
    addMoney(simpleClickValue());
    render();
  });

  el('#buyClickUpgrade').addEventListener('click', buyClickUpgrade);
  el('#prestigeBtn').addEventListener('click', doPrestige);
  el('#resetBtn').addEventListener('click', hardReset);
  el('#offlineClose').addEventListener('click', () => el('#offlineModal').classList.add('hidden'));
  el('#monopolyClose').addEventListener('click', () => el('#monopolyModal').classList.add('hidden'));
}

function init() {
  recomputeMarketShare();
  bindStaticEvents();
  applyOfflineProgress();
  render();
  setInterval(tick, TICK_MS);
  setInterval(saveState, 5000);
  window.addEventListener('beforeunload', saveState);
}

init();
