// app.js - Fixed & working demo frontend with simulated real-time sensor updates

// -------------------------- MOCK / STATE --------------------------
const state = {
  master: {
    id: 'master-0',
    supplyOn: true,
    flow: 120, // L/min
    leak: false,
    last: new Date(),
  },
  houses: [],
  history: [], // {ts, id, name, flow, usage, leak}
  updateIntervalMs: 3000, // simulated update interval
};

// create 8 sample houses (slaves)
for (let i = 1; i <= 8; i++) {
  state.houses.push({
    id: `H${i.toString().padStart(2, '0')}`,
    name: `House ${i}`,
    flow: 5 + Math.round(Math.random() * 8),
    usage: 0, // total liters consumed in demo
    leak: false,
    last: new Date(),
    history: [],
  });
}

// -------------------------- DOM HELPERS --------------------------
const $ = (s) => document.querySelector(s);
const $all = (s) => Array.from(document.querySelectorAll(s));
function nowIso(){ return new Date().toISOString(); }

// -------------------------- UI INITIALIZATIONS --------------------------
document.addEventListener('DOMContentLoaded', () => {
  initNav();
  initButtons();
  renderAll();
  startSimulation();
  // try to set notify button label depending on permission
  if (Notification && Notification.permission === 'granted') {
    const nb = $('#notify-btn'); if (nb) nb.textContent = 'Notifications Enabled';
  }
});

// navigation
function initNav(){
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-item').forEach(x => x.classList.remove('active'));
      btn.classList.add('active');
      showPage(btn.dataset.page);
    });
  });

  const vh = document.getElementById('view-houses');
  if (vh) vh.addEventListener('click', () => {
    const housesBtn = document.querySelector('.nav-item[data-page="houses"]');
    if (housesBtn) housesBtn.click();
  });
}

function showPage(page){
  document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
  const pg = document.getElementById(page);
  if (pg) pg.classList.remove('hidden');

  // nice title mapping
  const titles = {
    dashboard: 'Dashboard',
    houses: 'Houses',
    analytics: 'Analytics',
    history: 'History',
    settings: 'Settings'
  };
  $('#page-title').textContent = titles[page] || page;
  $('#page-sub').textContent = {
    dashboard: 'Overview of water supply & leaks',
    houses: 'Per-house live monitoring and control',
    analytics: 'Charts and analytics',
    history: 'Historical records and export',
    settings: 'Configure endpoints and supervisor'
  }[page] || '';
}

// buttons
function initButtons(){
  const toggle = $('#toggle-master');
  if (toggle) toggle.addEventListener('click', () => {
    state.master.supplyOn = !state.master.supplyOn;
    showAlert(`Master supply turned ${state.master.supplyOn ? 'ON' : 'OFF'}`, 'info');
    renderMaster();
  });

  const ex = $('#export-csv');
  if (ex) ex.addEventListener('click', exportHistoryCSV);

  const notifyBtn = $('#notify-btn');
  if (notifyBtn) notifyBtn.addEventListener('click', requestNotificationPermission);

  const connectBtn = $('#connect-ws');
  if (connectBtn) connectBtn.addEventListener('click', () => {
    const ep = ($('#ws-endpoint') && $('#ws-endpoint').value) ? $('#ws-endpoint').value.trim() : '';
    showAlert(ep ? `(Demo) Would connect to ${ep}` : 'Enter ws endpoint', 'info');
  });
}

// -------------------------- RENDERING --------------------------
function renderAll(){
  renderMaster();
  renderHousesList();
  renderHousesTable();
  renderSummaryChart();
  renderAnalytics();
  renderHistoryTable();
}

function renderMaster(){
  const supplyEl = $('#master-supply');
  if (supplyEl) supplyEl.textContent = state.master.supplyOn ? 'ON' : 'OFF';
  const flowEl = $('#master-flow');
  if (flowEl) flowEl.textContent = state.master.flow.toFixed(1);
  const leakEl = $('#master-leak');
  if (leakEl) leakEl.textContent = state.master.leak ? 'YES' : 'NO';
  const lastEl = $('#master-last');
  if (lastEl) lastEl.textContent = `Last update: ${state.master.last.toLocaleTimeString()}`;
  const totalH = $('#total-houses');
  if (totalH) totalH.textContent = state.houses.length;
  const lc = $('#leak-count');
  if (lc) lc.textContent = state.houses.filter(h => h.leak).length;
}

function renderHousesList(){
  const container = $('#houses-list');
  if (!container) return;
  container.innerHTML = '';
  state.houses.forEach(h => {
    const div = document.createElement('div');
    div.className = 'house-mini';
    div.innerHTML = `
      <div class="name">${h.name}</div>
      <div class="small">Flow: ${h.flow.toFixed(1)} L/min</div>
      <div class="small">Usage: ${h.usage.toFixed(1)} L</div>
      <div class="small">Leak: ${h.leak ? '<b style="color:#ff7b7b">YES</b>' : '<b style="color:#9be6b4">NO</b>'}</div>
    `;
    container.appendChild(div);
  });
}

function renderHousesTable(){
  const tbody = $('#houses-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  state.houses.forEach(h => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${h.id}</td>
      <td>${h.name}</td>
      <td>${h.flow.toFixed(1)}</td>
      <td>${h.usage.toFixed(1)}</td>
      <td>${h.leak ? 'YES' : 'NO'}</td>
      <td>
        <button class="btn small" onclick="simulateToggleLeak('${h.id}')">Toggle Leak</button>
        <button class="btn ghost small" onclick="simulateResetUsage('${h.id}')">Reset</button>
      </td>
    `;
    tbody.appendChild(tr);
  });
}

function renderHistoryTable(){
  const tbody = $('#history-table tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  const recent = state.history.slice(-50).reverse();
  recent.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${new Date(r.ts).toLocaleString()}</td><td>${r.id}</td><td>${r.flow.toFixed(2)}</td><td>${r.usage.toFixed(2)}</td><td>${r.leak ? 'YES' : 'NO'}</td>`;
    tbody.appendChild(tr);
  });
}

// -------------------------- SIMULATION / REALTIME --------------------------
let simTimer = null;
function startSimulation(){
  renderAll();
  simTimer = setInterval(() => {
    simulateMasterUpdate();
    simulateHousesUpdate();
    renderAll();
  }, state.updateIntervalMs);
}

function simulateMasterUpdate(){
  state.master.flow = Math.max(10, state.master.flow + (Math.random() - 0.45) * 8);
  state.master.leak = state.houses.some(h => h.leak && Math.random() > 0.4);
  state.master.last = new Date();

  if (state.master.leak) {
    showAlert('Possible main pipe leak detected!', 'danger');
    notify('Main Pipe Leak', 'Possible leak detected in main pipeline. Check immediately.');
  }

  state.history.push({ts: state.master.last.toISOString(), id: 'MASTER', name: 'Master Tank', flow: Number(state.master.flow.toFixed(2)), usage: 0, leak: state.master.leak});
  if (state.history.length > 2000) state.history.shift();
}

function simulateHousesUpdate(){
  state.houses.forEach(h => {
    const change = (Math.random() - 0.4) * 2;
    h.flow = Math.max(0, h.flow + change);

    if (!h.leak && Math.random() < 0.03) {
      h.leak = true;
      showAlert(`${h.name} leak detected!`, 'danger');
      notify(`${h.name} Leak`, `${h.name} reported leak in pipeline.`);
    }
    if (h.leak && Math.random() < 0.08) {
      h.leak = false;
      showAlert(`${h.name} leak resolved`, 'info');
    }

    if (state.master.supplyOn) {
      const usageDelta = h.flow * (state.updateIntervalMs / 60000.0);
      h.usage += usageDelta;
    }

    h.last = new Date();
    state.history.push({ts: h.last.toISOString(), id: h.id, name: h.name, flow: Number(h.flow.toFixed(2)), usage: Number(h.usage.toFixed(2)), leak: h.leak});
    if (state.history.length > 2000) state.history.shift();
  });
}

// interactive test actions
window.simulateToggleLeak = (id) => {
  const h = state.houses.find(x => x.id === id);
  if (!h) return;
  h.leak = !h.leak;
  showAlert(`${h.name} leak ${h.leak ? 'enabled' : 'disabled'}`, 'info');
  renderAll();
}

window.simulateResetUsage = (id) => {
  const h = state.houses.find(x => x.id === id);
  if (!h) return;
  h.usage = 0;
  showAlert(`${h.name} usage reset`, 'info');
  renderAll();
};

// -------------------------- ALERTS / NOTIFICATIONS --------------------------
function showAlert(text, level='danger'){
  const box = $('#alerts-box');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'alert';
  el.textContent = `[${new Date().toLocaleTimeString()}] ${text}`;
  box.prepend(el);
  setTimeout(() => { el.remove(); }, 12000);
}

function requestNotificationPermission(){
  if (!('Notification' in window)) return alert('This browser does not support desktop notifications.');
  if (Notification.permission === 'granted') {
    const nb = $('#notify-btn'); if (nb) nb.textContent = 'Notifications Enabled';
    return;
  }
  Notification.requestPermission().then(p => {
    if (p === 'granted') {
      const nb = $('#notify-btn'); if (nb) nb.textContent = 'Notifications Enabled';
      showAlert('Notifications enabled', 'info');
    }
  });
}

function notify(title, body){
  if (Notification && Notification.permission === 'granted') {
    try { new Notification(title, {body}); } catch(e) { /* ignore */ }
  }
}

// -------------------------- CHARTS --------------------------
let summaryChart = null;
let flowChart = null;
let leaksChart = null;

function renderSummaryChart(){
  const canvas = document.getElementById('live-summary');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const labels = state.houses.map(h=>h.id);
  const data = state.houses.map(h=>h.flow);
  if (summaryChart) { summaryChart.data.labels = labels; summaryChart.data.datasets[0].data = data; summaryChart.update(); return; }

  summaryChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{label:'Flow L/min', data}]
    },
    options: {plugins:{legend:{display:false}},scales:{y:{beginAtZero:true}}}
  });
}

function renderAnalytics(){
  const flowCanvas = document.getElementById('chart-flow');
  if (flowCanvas) {
    const flowCtx = flowCanvas.getContext('2d');
    const recent = state.history.slice(-60);
    const labels = recent.map(r => new Date(r.ts).toLocaleTimeString());
    const avgFlows = recent.map((_, i) => {
      const group = recent.slice(Math.max(0, i-6), i+1);
      const avg = group.reduce((s,g)=> s + (g.flow || 0), 0) / (group.length || 1);
      return Number(avg.toFixed(2));
    });

    if (flowChart) { flowChart.data.labels = labels; flowChart.data.datasets[0].data = avgFlows; flowChart.update(); }
    else {
      flowChart = new Chart(flowCtx, {
        type:'line',
        data:{labels, datasets:[{label:'Avg Flow', data: avgFlows, fill:false, tension:0.3}]},
        options:{plugins:{legend:{display:false}},scales:{y:{beginAtZero:true}}}
      });
    }
  }

  const leaksCanvas = document.getElementById('chart-leaks');
  if (leaksCanvas) {
    const leaksCtx = leaksCanvas.getContext('2d');
    const leakCounts = [];
    const leakLabels = [];
    for (let i = 10; i >= 0; i--) {
      const cut = Date.now() - i * 60000;
      leakLabels.push(new Date(cut).toLocaleTimeString());
      leakCounts.push(state.history.filter(h => new Date(h.ts) >= new Date(cut-60000) && h.leak).length);
    }
    if (leaksChart) { leaksChart.data.labels = leakLabels; leaksChart.data.datasets[0].data = leakCounts; leaksChart.update(); }
    else {
      leaksChart = new Chart(leaksCtx, {type:'bar', data:{labels:leakLabels,datasets:[{label:'Leaks',data:leakCounts}]}, options:{plugins:{legend:{display:false}}}});
    }
  }
}

// -------------------------- HISTORY / EXPORT --------------------------
function exportHistoryCSV(){
  const rows = [['time','node','name','flow','usage','leak']];
  state.history.forEach(r => rows.push([r.ts, r.id, r.name, r.flow.toFixed(2), r.usage.toFixed(2), r.leak ? 'YES' : 'NO']));
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], {type:'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = `water_history_${Date.now()}.csv`; a.click();
  URL.revokeObjectURL(url);
  showAlert('History exported to CSV', 'info');
}

// -------------------------- WS STUB --------------------------
function handleServerJson(msg){
  if (!msg) return;
  if (Array.isArray(msg)) msg.forEach(m => handleServerJson(m));
  else if (msg.type === 'update') {
    if (msg.id === 'MASTER') {
      state.master.flow = msg.flow; state.master.leak = msg.leak; state.master.last = new Date(msg.ts || Date.now());
    } else {
      const h = state.houses.find(x => x.id === msg.id);
      if (h) { h.flow = msg.flow; h.leak = !!msg.leak; h.usage = msg.usage ?? h.usage; h.last = new Date(msg.ts || Date.now()); }
    }
    renderAll();
  }
}
