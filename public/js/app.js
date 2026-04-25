// ─── State ───────────────────────────────────────────────
let authToken = null;
let currentUser = null;
let selectedScenario = null;
let lastSimulation = null;
let agentProfiles = {};
// Fallback previews to render a usable UI when API data is unavailable
const DEFAULT_AGENT_PREVIEW = {
  preview_search: { name: 'Search Agent', icon: '🔎', color: '#00d4ff', priority: 1, description: 'Explores zones & maps areas' },
  preview_rescue: { name: 'Rescue Agent', icon: '🚑', color: '#ff6b35', priority: 2, description: 'Coordinates extraction & triage' },
  preview_comm: { name: 'Comms Agent', icon: '📡', color: '#22c55e', priority: 2, description: 'Maintains mesh network' }
};
let disasterMap = null;
let uiDictionary = {};
let currentNasaEvents = [];

// ─── Auth ────────────────────────────────────────────────
async function handleLogin() {
  const username = document.getElementById('loginUser').value;
  const password = document.getElementById('loginPass').value;
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    authToken = data.token;
    currentUser = data.user;
    document.getElementById('loginOverlay').classList.add('hidden');
    document.getElementById('appContainer').style.display = 'block';
    showToast('Authenticated successfully. Welcome, Commander.', 'success');
    initDashboard();
  } catch (e) {
    const err = document.getElementById('loginError');
    err.style.display = 'block';
    err.textContent = e.message || 'Authentication failed';
  }
}

function handleLogout() {
  authToken = null;
  currentUser = null;
  document.getElementById('loginOverlay').classList.remove('hidden');
  document.getElementById('appContainer').style.display = 'none';
}

function authHeaders() {
  return { 'Content-Type': 'application/json', 'Authorization': `Bearer ${authToken}` };
}

// ─── Init ────────────────────────────────────────────────
async function initDashboard() {
  document.getElementById('langSelect').addEventListener('change', async () => {
    await translateUI();
    await loadAgents();
    await loadScenarios();
    await renderDashboard();
    drawCommGraph();
  });

  await translateUI();
  await loadAgents();
  await loadScenarios();
  await renderDashboard();
  drawCommGraph();
  initVoice();
  initSOS();
  fetchDisasterNews();
}

async function translateUI() {
  const lang = document.getElementById('langSelect')?.value || 'en';
  try {
    const res = await fetch(`/api/translations?lang=${lang}`);
    uiDictionary = await res.json();
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (uiDictionary[key]) el.innerHTML = uiDictionary[key];
    });
    if (lastSimulation && document.getElementById('tab-results').classList.contains('active')) {
      renderResults(lastSimulation);
    }
  } catch (e) {}
}

// ─── Tabs ────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    if (btn.dataset.tab === 'results' && lastSimulation) renderResults(lastSimulation);
    if (btn.dataset.tab === 'nasa') fetchNasaEvents();
  });
});

// ─── Load Agents ─────────────────────────────────────────
async function loadAgents() {
  const lang = document.getElementById('langSelect')?.value || 'en';
  try {
    const res = await fetch(`/api/agents?lang=${lang}`);
    if (!res.ok) throw new Error('Failed to fetch agents');
    agentProfiles = await res.json();
    if (!agentProfiles || Object.keys(agentProfiles).length === 0) {
      agentProfiles = DEFAULT_AGENT_PREVIEW;
    }
  } catch (e) {
    // Fallback to demo data if API is unavailable
    agentProfiles = DEFAULT_AGENT_PREVIEW;
  }
  const grid = document.getElementById('agentGrid');
  grid.innerHTML = '';
  Object.entries(agentProfiles).forEach(([key, agent]) => {
    grid.innerHTML += `
      <div class="agent-card" style="--agent-color:${agent.color}">
        <div class="agent-icon">${agent.icon}</div>
        <div class="agent-name">${agent.name}</div>
        <div class="agent-desc">${agent.description}</div>
        <div class="agent-priority" style="background:${agent.color}22;color:${agent.color}">Priority Level ${agent.priority}</div>
      </div>
    `;
  });
}

// ─── Load Scenarios ──────────────────────────────────────
async function loadScenarios() {
  let scenarios = [];
  try {
    const res = await fetch('/api/scenarios');
    if (res.ok) {
      scenarios = await res.json();
    } else {
      throw new Error('Failed to fetch scenarios');
    }
  } catch (e) {
    // Fallback: use a small set of default scenarios when API fails
    scenarios = [
      {
        filename: 'default_earthquake.json',
        scenario_id: 'SCN_DEFAULT_1',
        disaster_type: 'Earthquake',
        region: 'Uttarakhand',
        risk_level: 'Very High',
        available_resources: { rescue_teams: 8, ambulances: 3 }
      },
      {
        filename: 'default_flood.json',
        scenario_id: 'SCN_DEFAULT_2',
        disaster_type: 'Flood',
        region: 'Assam',
        risk_level: 'High',
        available_resources: { rescue_teams: 6, ambulances: 2 }
      }
    ];
  }
  const grid = document.getElementById('scenarioGrid');
  grid.innerHTML = '';
  const icons = { Earthquake: '🌍', Flood: '🌊', Cyclone: '🌪️', 'Forest Fire': '🔥', Tsunami: '🌊', Landslide: '⛰️', Drought: '☀️' };
  scenarios.forEach(s => {
    const riskClass = s.risk_level === 'Very High' ? 'risk-very-high' : s.risk_level === 'High' ? 'risk-high' : 'risk-moderate';
    
    // Translation mappings
    const safeType = s.disaster_type.toUpperCase().replace(' ', '_');
    const safeRisk = s.risk_level.toUpperCase().replace(' ', '_');
    
    const tType = uiDictionary[`SCENARIO_${safeType}`] || s.disaster_type;
    const tRisk = uiDictionary[`RISK_${safeRisk}`] || `${s.risk_level} Risk`;
    
    // Attempt to map region to a key (simplified translation logic)
    let tRegion = s.region;
    if (s.region.includes('Odisha')) tRegion = uiDictionary['REGION_ODISHA'] || s.region;
    else if (s.region.includes('Rajasthan')) tRegion = uiDictionary['REGION_RAJASTHAN'] || s.region;
    else if (s.region.includes('Uttarakhand')) tRegion = uiDictionary['REGION_UTTARAKHAND'] || s.region;
    else if (s.region.includes('Bihar')) tRegion = uiDictionary['REGION_BIHAR'] || s.region;
    else if (s.region.includes('Central')) tRegion = uiDictionary['REGION_CENTRAL_INDIA'] || s.region;
    else if (s.region.includes('Kerala')) tRegion = uiDictionary['REGION_KERALA'] || s.region;
    else if (s.region.includes('Andaman')) tRegion = uiDictionary['REGION_ANDAMAN'] || s.region;

    grid.innerHTML += `
      <div class="scenario-card" data-file="${s.filename}" onclick="selectScenario(this, '${s.filename}')">
        <div style="font-size:32px;margin-bottom:12px">${icons[s.disaster_type] || '🚨'}</div>
        <div class="scenario-type">${tType}</div>
        <div class="scenario-region">${tRegion}</div>
        <div style="color:var(--text-muted);font-size:12px;margin:4px 0">ID: ${s.scenario_id}</div>
        <div class="scenario-risk ${riskClass}">${tRisk}</div>
        <div style="margin-top:12px;font-size:12px;color:var(--text-secondary)">
          ${Object.entries(s.available_resources || {}).map(([k,v]) => `${k}: ${v}`).join(' • ')}
        </div>
      </div>
    `;
  });
}

function selectScenario(el, filename) {
  document.querySelectorAll('.scenario-card').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  selectedScenario = filename;
  document.getElementById('runSimBtn').disabled = false;
}

// ─── Run Simulation ──────────────────────────────────────
async function runSimulation() {
  if (!selectedScenario) return;
  const overlay = document.getElementById('loadingOverlay');
  overlay.classList.add('active');
  const progressBar = document.getElementById('simProgress');
  const agentText = document.getElementById('loadingAgent');

  const agents = ['Search & Recon', 'Hazard Detection', 'Rescue Operations', 'Communication', 'Resource Allocation', 'Coordination', 'Command & Decision'];
  let progress = 0;

  const interval = setInterval(() => {
    if (progress < agents.length) {
      agentText.textContent = `${agents[progress]} Agent processing...`;
      progressBar.style.width = `${((progress + 1) / agents.length) * 100}%`;
      progress++;
    }
  }, 600);

  try {
    const lang = document.getElementById('langSelect').value;
    const res = await fetch('/api/simulate', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ scenario_file: selectedScenario, lang })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    clearInterval(interval);
    progressBar.style.width = '100%';
    agentText.textContent = '✅ Simulation Complete!';
    lastSimulation = data;

    setTimeout(() => {
      overlay.classList.remove('active');
      showToast(`Simulation complete — ${data.metrics.total_survivors_detected} survivors detected`, 'success');
      // Switch to results tab
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      document.querySelector('[data-tab="results"]').classList.add('active');
      document.getElementById('tab-results').classList.add('active');
      renderResults(data);
    }, 1000);

  } catch (e) {
    clearInterval(interval);
    overlay.classList.remove('active');
    showToast(e.message || 'Simulation failed', 'error');
  }
}

// ─── Render Results ──────────────────────────────────────
function renderResults(sim) {
  const isNasa = sim.scenario.id && sim.scenario.id.startsWith('NASA');
  document.getElementById('resultsBadge').textContent = sim.scenario.disaster_type + ' — ' + sim.scenario.region;
  if (isNasa) {
    document.getElementById('resultsBadge').style.background = '#0b3d91';
    document.getElementById('resultsBadge').innerHTML += ' <span style="font-size:9px;margin-left:8px;padding:2px 6px;background:rgba(255,255,255,0.2);border-radius:4px">LIVE SATELLITE DATA</span>';
  }
  const m = sim.metrics;
  const container = document.getElementById('resultsContent');

  container.innerHTML = `
    <!-- Metrics Grid -->
    <div class="card-grid-4" style="margin-bottom:24px">
      ${metricCard(m.total_survivors_detected, uiDictionary['UI_METRIC_SURVIVORS'] || 'Survivors Detected', '🔍')}
      ${metricCard(m.critical_cases, uiDictionary['UI_METRIC_CRITICAL'] || 'Critical Cases', '🚑')}
      ${metricCard(m.survivor_recovery_rate, uiDictionary['UI_METRIC_RECOVERY'] || 'Recovery Rate', '📈')}
      ${metricCard(m.coordination_efficiency + '%', uiDictionary['UI_METRIC_COORD'] || 'Coordination Score', '🎯')}
      ${metricCard(m.resource_optimization + '%', uiDictionary['UI_METRIC_RESOURCE'] || 'Resource Optimization', '📦')}
      ${metricCard(m.total_execution_time, uiDictionary['UI_METRIC_TIME'] || 'Execution Time', '⏱️')}
      ${metricCard(m.fault_tolerance_score + '%', uiDictionary['UI_METRIC_FAULT'] || 'Fault Tolerance', '🛡️')}
      ${metricCard(m.agents_operational + '/7', uiDictionary['UI_METRIC_ACTIVE'] || 'Agents Active', '🤖')}
    </div>

    <!-- Map + Timeline -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px">
      <div class="card">
        <div class="section-title" style="font-size:16px">${uiDictionary['UI_MAP_TITLE'] || '🗺️ Disaster Zone Map'}</div>
        <div id="disaster-map"></div>
      </div>
      <div class="card" style="max-height:600px;overflow-y:auto">
        <div class="section-title" style="font-size:16px">${uiDictionary['UI_TIMELINE_TITLE'] || '⏱️ Agent Execution Timeline'}</div>
        <div class="timeline-container" id="timelineContainer"></div>
      </div>
    </div>
  `;

  renderTimeline(sim.timeline);
  setTimeout(() => renderMap(sim), 200);
}

function metricCard(value, label, icon) {
  return `
    <div class="metric-card">
      <div style="font-size:24px;margin-bottom:8px">${icon}</div>
      <div class="metric-value">${value}</div>
      <div class="metric-label">${label}</div>
    </div>
  `;
}

// ─── Timeline ────────────────────────────────────────────
function renderTimeline(timeline) {
  const container = document.getElementById('timelineContainer');
  container.innerHTML = '';
  timeline.forEach((item, i) => {
    const el = document.createElement('div');
    el.className = 'timeline-item';
    el.style.setProperty('--agent-color', item.profile.color);
    el.style.animationDelay = `${i * 0.15}s`;
    el.innerHTML = `
      <div class="timeline-header">
        <div class="timeline-agent-name">
          <span>${item.profile.icon}</span>
          <span>${item.profile.name}</span>
        </div>
        <div class="timeline-duration">${item.duration}ms</div>
      </div>
      <div class="timeline-results">
        <pre>${JSON.stringify(item.results, null, 2)}</pre>
      </div>
    `;
    container.appendChild(el);
  });
}

// ─── Map ─────────────────────────────────────────────────
function renderMap(sim) {
  const mapEl = document.getElementById('disaster-map');
  if (!mapEl) return;

  if (disasterMap) { disasterMap.remove(); disasterMap = null; }

  const search = sim.agentResults.search || {};
  const hazard = sim.agentResults.hazard || {};
  const zones = search.zones_scanned || [];
  const survivors = search.survivors_detected || [];
  const hazards = hazard.hazards_detected || [];

  let center = [28.6139, 77.2090]; // Default New Delhi
  if (zones.length > 0) {
    center = [zones[0].lat, zones[0].lng];
  } else if (sim.scenario.coordinates && sim.scenario.coordinates.length >= 2) {
    // NASA coordinates are [lng, lat], Leaflet wants [lat, lng]
    center = [sim.scenario.coordinates[1], sim.scenario.coordinates[0]];
  }

  disasterMap = L.map('disaster-map', { zoomControl: true }).setView(center, sim.scenario.coordinates ? 8 : 13);
  L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '©OpenStreetMap ©CARTO', maxZoom: 19
  }).addTo(disasterMap);

  // Search zones
  zones.forEach(z => {
    const colors = { cleared: '#22c55e', active: '#3b82f6', pending: '#ffd700', hazardous: '#ef4444' };
    L.circle([z.lat, z.lng], { radius: z.radius, color: colors[z.status] || '#3b82f6', fillColor: colors[z.status] || '#3b82f6', fillOpacity: 0.15, weight: 2 })
      .bindPopup(`<b>${z.id}</b><br>Status: ${z.status}<br>Priority: ${z.priority}`).addTo(disasterMap);
  });

  // Survivors
  survivors.forEach(s => {
    const colors = { critical: '#ef4444', injured: '#ffd700', stable: '#22c55e' };
    const icon = L.divIcon({ className: '', html: `<div style="width:14px;height:14px;border-radius:50%;background:${colors[s.condition]};border:2px solid #fff;box-shadow:0 0 10px ${colors[s.condition]}"></div>`, iconSize: [14, 14], iconAnchor: [7, 7] });
    L.marker([s.lat, s.lng], { icon }).bindPopup(`<b>${s.id}</b><br>Condition: ${s.condition}<br>Trapped: ${s.trapped ? 'Yes' : 'No'}<br>Signal: ${s.signal_strength}%`).addTo(disasterMap);
  });

  // Hazards
  hazards.forEach(h => {
    if (!h.active) return;
    L.circle([h.lat, h.lng], { radius: h.radius, color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.08, weight: 1, dashArray: '5,5' })
      .bindPopup(`<b>⚠️ ${h.type}</b><br>Severity: ${h.severity}<br>Active: ${h.active}`).addTo(disasterMap);
  });

  setTimeout(() => disasterMap.invalidateSize(), 300);
}

// ─── AI Voice Assistant ────────────────────────────────────
let recognition;
let isListening = false;

function initVoice() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    document.getElementById('voiceStatus').textContent = uiDictionary['UI_VOICE_NOT_SUPPORTED'] || 'Voice not supported in this browser';
    return;
  }
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;

  recognition.onstart = () => {
    isListening = true;
    document.getElementById('mainMicBtn').classList.add('listening');
    document.getElementById('voiceStatus').textContent = uiDictionary['UI_VOICE_LISTENING'] || 'Listening...';
    document.getElementById('voiceRipples').innerHTML = '<div class="sos-pulse" style="width:200px;height:200px;opacity:0.2"></div>';
  };

  recognition.onresult = (e) => {
    const transcript = e.results[0][0].transcript.toLowerCase();
    document.getElementById('voiceTranscript').innerHTML = `"${transcript}"`;
    processVoiceCommand(transcript);
  };

  recognition.onerror = () => {
    stopVoice();
    document.getElementById('voiceStatus').textContent = uiDictionary['UI_VOICE_ERROR'] || 'Error listening. Try again.';
  };

  recognition.onend = () => {
    stopVoice();
  };
}

function startVoiceCommand() {
  document.querySelector('[data-tab="voice"]').click();
  toggleVoiceCommand();
}

function toggleVoiceCommand() {
  if (!recognition) initVoice();
  if (isListening) stopVoice();
  else {
    try { recognition.start(); } catch(e){}
  }
}

function stopVoice() {
  if(recognition) recognition.stop();
  isListening = false;
  document.getElementById('mainMicBtn').classList.remove('listening');
  document.getElementById('voiceStatus').textContent = uiDictionary['UI_VOICE_CLICK'] || 'Click to speak...';
  document.getElementById('voiceRipples').innerHTML = '';
}

function processVoiceCommand(text) {
  const respEl = document.getElementById('voiceResponse');
  respEl.style.display = 'block';
  
  if (text.includes('run') && text.includes('simulation')) {
    respEl.innerHTML = uiDictionary['UI_VOICE_RESP_SIM'] || '> Acknowledged. Switching to Simulation tab...';
    speak(uiDictionary['UI_VOICE_SPEAK_SIM'] || 'Switching to Simulation tab. Please select a scenario.');
    setTimeout(() => document.querySelector('[data-tab="simulation"]').click(), 1500);
  } else if (text.includes('agent') || text.includes('fleet')) {
    respEl.innerHTML = uiDictionary['UI_VOICE_RESP_AGENTS'] || '> Loading Agent Fleet Overview...';
    speak(uiDictionary['UI_VOICE_SPEAK_AGENTS'] || 'Loading Agent Fleet Overview.');
    setTimeout(() => document.querySelector('[data-tab="agents"]').click(), 1500);
  } else if (text.includes('sos') || text.includes('emergency')) {
    respEl.innerHTML = uiDictionary['UI_VOICE_RESP_SOS'] || '> Accessing Emergency SOS feeds...';
    speak(uiDictionary['UI_VOICE_SPEAK_SOS'] || 'Accessing Emergency SOS feeds.');
    setTimeout(() => document.querySelector('[data-tab="sos"]').click(), 1500);
  } else {
    respEl.innerHTML = uiDictionary['UI_VOICE_RESP_UNKNOWN'] || '> Command not recognized. Say: "Run simulation", "Agent fleet", or "Emergency SOS".';
    speak(uiDictionary['UI_VOICE_SPEAK_UNKNOWN'] || 'Command not recognized.');
  }
}

function speak(text) {
  const utterance = new SpeechSynthesisUtterance(text);
  window.speechSynthesis.speak(utterance);
}

// ─── Emergency SOS System ──────────────────────────────────
let sosMapInstance = null;

function initSOS() {
  setInterval(pollSOS, 3000);
  pollSOS();
}

async function pollSOS() {
  try {
    const res = await fetch('/api/sos');
    const beacons = await res.json();
    document.getElementById('sosCount').textContent = beacons.length;
    
    if (document.getElementById('tab-sos').classList.contains('active')) {
      renderSOSList(beacons);
    }
  } catch (e) {}
}

function renderSOSList(beacons) {
  const list = document.getElementById('sosList');
  if (beacons.length === 0) {
    list.innerHTML = `<div style="text-align:center;padding:40px;color:var(--text-muted)">${uiDictionary['UI_SOS_EMPTY'] || 'No active SOS beacons'}</div>`;
    return;
  }
  
  list.innerHTML = beacons.map(b => `
    <div class="sos-card">
      <div style="display:flex;align-items:center;gap:16px">
        <div class="sos-pulse"></div>
        <div>
          <div style="font-weight:700;color:var(--text-primary)">${uiDictionary['UI_SOS_BEACON_TITLE'] || 'Distress Beacon Active'}</div>
          <div style="font-size:12px;color:var(--accent-red);font-family:'JetBrains Mono',monospace;margin-top:4px">
            ID: ${b.id.substring(0,8)} • ${b.type}
          </div>
        </div>
      </div>
      <button class="run-simulation-btn" style="margin:0;padding:6px 12px;font-size:11px" onclick="showToast('${uiDictionary['UI_SOS_DISPATCHED'] || 'Agent dispatched to coordinates!'}','success')">${uiDictionary['UI_SOS_DISPATCH'] || 'Dispatch'}</button>
    </div>
  `).reverse().join('');
  
  renderSOSMap(beacons);
}

function renderSOSMap(beacons) {
  if (!sosMapInstance) {
    sosMapInstance = L.map('sosMap', { zoomControl: false }).setView([28.6139, 77.2090], 5);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png').addTo(sosMapInstance);
  }
  
  // Clear old markers (simple clear for hackathon)
  sosMapInstance.eachLayer(layer => { if (layer instanceof L.Marker) sosMapInstance.removeLayer(layer) });
  
  beacons.forEach(b => {
    const icon = L.divIcon({ className: '', html: '<div class="sos-pulse"></div>', iconSize: [12, 12] });
    L.marker([b.lat, b.lng], { icon }).addTo(sosMapInstance);
  });
}

// ─── Fault Tolerance ─────────────────────────────────────
async function runFaultTest() {
  const overlay = document.getElementById('loadingOverlay');
  document.getElementById('loadingAgent').textContent = 'Running fault tolerance test...';
  overlay.classList.add('active');

  try {
    const lang = document.getElementById('langSelect').value;
    const res = await fetch('/api/fault-test', { 
      method: 'POST', 
      headers: authHeaders(),
      body: JSON.stringify({ lang })
    });
    const data = await res.json();

    setTimeout(() => {
      overlay.classList.remove('active');
      const container = document.getElementById('faultResults');
      container.innerHTML = `
        <div class="fault-result">
          <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:20px">
            <div class="fault-badge fault-failed">❌ Failed: ${data.failed_agent.name} (${data.failed_agent.icon})</div>
            <div class="fault-badge fault-success">✅ System Operational: ${data.active_agents}/7 agents</div>
          </div>
          <p style="color:var(--text-secondary);margin-bottom:20px;line-height:1.8">${data.message}</p>
          <div class="section-title" style="font-size:16px">Active Agent Timeline</div>
          <div class="timeline-container">
            ${data.timeline.map((item, i) => `
              <div class="timeline-item" style="--agent-color:${item.profile.color};animation-delay:${i * 0.1}s">
                <div class="timeline-header">
                  <div class="timeline-agent-name"><span>${item.profile.icon}</span><span>${item.profile.name}</span></div>
                  <div class="timeline-duration">${item.duration}ms</div>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
      showToast(`Fault test complete — system survived ${data.failed_agent.name} failure`, 'success');
    }, 2000);
  } catch (e) {
    overlay.classList.remove('active');
    showToast('Fault test failed', 'error');
  }
}

// ─── Dashboard ───────────────────────────────────────────
async function renderDashboard() {
  // Metrics
  const healthRes = await fetch('/api/health');
  const health = await healthRes.json();

  document.getElementById('dashMetrics').innerHTML = `
    ${metricCard('ONLINE', uiDictionary['UI_METRIC_ACTIVE'] || 'System Status', '🟢')}
    ${metricCard(health.simulations_run, uiDictionary['UI_HEADER_SIM'] ? 'Simulations Run' : 'Simulations Run', '▶')}
    ${metricCard(Math.floor(health.uptime) + 's', 'Uptime', '⏱️')}
    ${metricCard(health.sos_beacons_active || 0, 'SOS Beacons', '🚨')}
  `;

  // Agent list
  const list = document.getElementById('dashAgentList');
  const profiles = Object.entries(agentProfiles);
  if (profiles.length === 0) {
    list.innerHTML = '<div style="color:var(--text-muted);padding:16px;text-align:center">Loading agents...</div>';
    // Retry once agents are loaded
    setTimeout(renderDashboard, 1000);
    return;
  }
  list.innerHTML = profiles.map(([key, a]) => `
    <div style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--glass-border)">
      <span style="font-size:22px">${a.icon}</span>
      <div style="flex:1">
        <div style="font-size:13px;font-weight:600">${a.name}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:2px">${a.description ? a.description.substring(0,50) + '...' : ''}</div>
      </div>
      <span style="font-size:11px;padding:4px 10px;border-radius:12px;background:rgba(34,197,94,0.1);color:var(--accent-green);white-space:nowrap">READY</span>
    </div>
  `).join('');

  // Voice assistant widget (replaces old blockchain card)
  const voiceCard = document.getElementById('dashMicIcon');
  if (voiceCard) {
    voiceCard.textContent = '🎙️';
  }
}

// ─── Comm Graph ──────────────────────────────────────────
function drawCommGraph() {
  const canvas = document.getElementById('comm-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  
  // Use a resize observer or just set size here
  const W = canvas.width = canvas.offsetWidth || 400;
  const H = canvas.height = 300;

  function draw() {
    const agents = Object.values(agentProfiles);
    if (agents.length === 0) {
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.textAlign = 'center';
      ctx.fillText('Establishing Network...', W/2, H/2);
      requestAnimationFrame(draw);
      return;
    }

    const cx = W / 2, cy = H / 2, r = Math.min(W, H) * 0.35;
    const nodes = agents.map((a, i) => {
      const angle = (i / agents.length) * Math.PI * 2 - Math.PI / 2;
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), ...a };
    });

    ctx.clearRect(0, 0, W, H);

    // Edges
    nodes.forEach((a, i) => {
      nodes.forEach((b, j) => {
        if (j <= i) return;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    });

    // Animated packets
    const t = Date.now() / 2000;
    for (let i = 0; i < nodes.length; i++) {
      const j = (i + 1) % nodes.length;
      const p = (t + i * 0.3) % 1;
      const px = nodes[i].x + (nodes[j].x - nodes[i].x) * p;
      const py = nodes[i].y + (nodes[j].y - nodes[i].y) * p;
      ctx.beginPath();
      ctx.arc(px, py, 3, 0, Math.PI * 2);
      ctx.fillStyle = nodes[i].color;
      ctx.shadowBlur = 10;
      ctx.shadowColor = nodes[i].color;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Nodes
    nodes.forEach(n => {
      ctx.beginPath();
      ctx.arc(n.x, n.y, 18, 0, Math.PI * 2);
      ctx.fillStyle = n.color + '33';
      ctx.strokeStyle = n.color;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = '16px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(n.icon, n.x, n.y);
      ctx.font = '9px Inter, sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.fillText(n.name.split(' ')[0], n.x, n.y + 28);
    });

    requestAnimationFrame(draw);
  }
  draw();
}

// ─── NASA Satellite Data ───────────────────────────────
async function fetchNasaEvents() {
  const grid = document.getElementById('nasaEventsGrid');
  grid.innerHTML = '<div class="card" style="text-align:center;padding:40px;grid-column:span 3"><div class="spinner"></div><p style="margin-top:16px">Fetching NASA Satellite Data...</p></div>';
  
  try {
    const res = await fetch('/api/nasa/events');
    const data = await res.json();
    currentNasaEvents = data.events || [];
    
    if (currentNasaEvents.length === 0) {
      grid.innerHTML = `<div class="card" style="text-align:center;padding:40px;grid-column:span 3"><p style="font-size:32px">📡</p><p style="color:var(--text-muted)">${uiDictionary['UI_NASA_EMPTY'] || 'No recent satellite events found'}</p></div>`;
      return;
    }

    grid.innerHTML = currentNasaEvents.map((ev, idx) => `
      <div class="card event-card" style="border-left: 4px solid var(--accent-blue)">
        <div style="display:flex;justify-content:space-between;margin-bottom:12px">
          <span class="badge" style="background:rgba(0,212,255,0.1);color:var(--accent-blue)">${ev.categories[0].title}</span>
          <span style="font-size:11px;color:var(--text-muted)">${new Date(ev.geometry[0].date).toLocaleDateString()}</span>
        </div>
        <h4 style="margin-bottom:8px;font-size:15px">${ev.title}</h4>
        <p style="font-size:12px;color:var(--text-secondary);margin-bottom:12px">${ev.description || 'Satellite tracked natural event detected in this region.'}</p>
        <div style="display:flex;gap:8px">
          <button class="run-simulation-btn" style="margin:0;padding:4px 8px;font-size:10px" onclick="window.open('${ev.sources[0].url}', '_blank')">View Source</button>
          <button class="run-simulation-btn" style="margin:0;padding:4px 8px;font-size:10px;background:var(--accent-blue);color:white" onclick="syncNasaToSim(${idx})">Sync Telemetry</button>
        </div>
      </div>
    `).join('');

  } catch (e) {
    grid.innerHTML = `<div class="card" style="text-align:center;padding:40px;grid-column:span 3"><p style="color:var(--accent-red)">Error loading NASA data: ${e.message}</p></div>`;
  }
}

async function syncNasaToSim(index) {
  const event = currentNasaEvents[index];
  if (!event) return;

  // Search for news related to this event too
  fetchDisasterNews(event.title);

  try {
    showToast('Ingesting NASA Telemetry...', 'info');
    const res = await fetch('/api/scenarios/sync', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ event })
    });
    const scenario = await res.json();
    
    // Auto-select this scenario
    selectedScenario = scenario;
    
    // Switch to Simulation tab
    document.querySelector('[data-tab="simulation"]').click();
    
    // Highlight the fact that we have real-world data
    showToast(`READY: Real-world data for ${event.title} synced!`, 'success');
    
    // Add a custom visual indicator to the simulation button
    const btn = document.getElementById('runSimBtn');
    btn.disabled = false;
    btn.innerHTML = `▶ LAUNCH AI DISPATCH FOR: ${event.title.substring(0,20)}...`;
    btn.style.background = 'var(--accent-blue)';

  } catch (e) {
    showToast('Failed to sync telemetry: ' + e.message, 'error');
  }
}

async function fetchDisasterNews(query = '') {
  const list = document.getElementById('dashNewsList');
  if (!list) return;

  try {
    const res = await fetch(`/api/news?q=${encodeURIComponent(query || 'disaster OR emergency OR rescue')}`);
    const data = await res.json();
    
    if (!data.articles || data.articles.length === 0) {
      list.innerHTML = '<div style="color:var(--text-muted);padding:20px;text-align:center;grid-column:1/-1">No recent disaster news bulletins available.</div>';
      return;
    }

    list.innerHTML = data.articles.map(art => `
      <div style="padding:12px;border:1px solid var(--glass-border);border-radius:8px;background:rgba(255,255,255,0.02)">
        <div style="font-size:10px;color:var(--accent-blue);margin-bottom:4px;text-transform:uppercase;font-weight:700">${art.source.name}</div>
        <div style="font-size:13px;font-weight:600;margin-bottom:6px;line-height:1.4">${art.title}</div>
        <div style="font-size:11px;color:var(--text-secondary);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:10px">${art.description || ''}</div>
        <a href="${art.url}" target="_blank" style="font-size:10px;color:var(--accent-blue);text-decoration:none;font-weight:600">READ FULL BULLETIN →</a>
      </div>
    `).join('');
  } catch (e) {
    list.innerHTML = '<div style="color:var(--accent-red);padding:20px;text-align:center;grid-column:1/-1">News Feed Offline</div>';
  }
}

// ─── Toast ───────────────────────────────────────────────
function showToast(message, type = 'success') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type} show`;
  setTimeout(() => toast.classList.remove('show'), 4000);
}

// ─── Enter key login ────────────────────────────────────
document.getElementById('loginPass').addEventListener('keydown', e => { if (e.key === 'Enter') handleLogin(); });
