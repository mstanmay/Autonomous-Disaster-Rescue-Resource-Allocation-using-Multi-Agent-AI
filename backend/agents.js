/**
 * ─── Intelligent Agent Classes ───────────────────────────
 * Each agent is a state-machine with perception → decision → action cycle.
 * Agents consume upstream data, apply domain logic, and produce structured outputs.
 */

const { v4: uuidv4 } = require('uuid');
const i18n = require('./i18n');

// Base agent with lifecycle hooks
class BaseAgent {
  constructor(type, profile) {
    this.id = uuidv4();
    this.type = type;
    this.profile = profile;
    this.state = 'IDLE'; // IDLE → PERCEIVING → DECIDING → ACTING → DONE | FAILED
    this.inbox = [];
    this.outbox = [];
    this.startTime = null;
    this.endTime = null;
  }

  receiveMessage(msg) { this.inbox.push({ ...msg, receivedAt: Date.now() }); }
  sendMessage(to, type, payload, customParams = null) { 
    const message = i18n.translate(this.lang || 'en', type, customParams || payload);
    this.outbox.push({ from: this.type, to, type, payload, message, sentAt: Date.now() }); 
  }

  async execute(scenario, upstream, marlAction, lang = 'en') {
    this.lang = lang;
    this.startTime = Date.now();
    this.state = 'PERCEIVING';
    const perception = this.perceive(scenario, upstream);
    this.state = 'DECIDING';
    const decision = this.decide(perception, marlAction);
    this.state = 'ACTING';
    const results = this.act(decision, scenario, upstream);
    this.state = 'DONE';
    this.endTime = Date.now();
    return {
      agent: this.type, id: this.id, profile: this.profile,
      state: this.state, marl_action: marlAction,
      perception_summary: perception.summary,
      decision_rationale: decision.rationale,
      results, duration: this.endTime - this.startTime,
      messages_sent: this.outbox.length, messages_received: this.inbox.length,
      timestamp: new Date().toISOString()
    };
  }

  perceive() { return { summary: 'base' }; }
  decide() { return { rationale: 'base' }; }
  act() { return {}; }
}

// ─── Search Agent ────────────────────────────────────────
class SearchAgent extends BaseAgent {
  constructor() { super('search', { name: 'Search & Recon Agent', icon: '🔍', color: '#00d4ff', priority: 1, description: 'Explores disaster zones using sensor fusion and thermal imaging' }); }

  perceive(scenario, _upstream) {
    const riskMap = { 'Very High': 0.9, High: 0.7, Moderate: 0.4, Low: 0.2 };
    return {
      summary: i18n.translate(this.lang, 'SEARCH_SUMMARY', { disaster: scenario.disaster_type, region: scenario.region }),
      risk_factor: riskMap[scenario.risk_level] || 0.5,
      constraints: scenario.constraints || [],
      resource_count: Object.keys(scenario.available_resources || {}).length
    };
  }

  decide(perception, marlAction) {
    const strategies = {
      grid_sweep: { coverage: 0.95, speed: 0.5, detail: 0.7 },
      spiral_search: { coverage: 0.8, speed: 0.7, detail: 0.9 },
      priority_sectors: { coverage: 0.7, speed: 0.9, detail: 0.8 },
      thermal_scan: { coverage: 0.6, speed: 0.8, detail: 0.95 },
      signal_triangulation: { coverage: 0.5, speed: 0.6, detail: 0.7 }
    };
    const strategy = strategies[marlAction] || strategies.grid_sweep;
    return {
      rationale: i18n.translate(this.lang, 'SEARCH_RATIONALE', { strategy: marlAction, coverage: strategy.coverage, speed: strategy.speed }),
      strategy, action: marlAction
    };
  }

  act(decision, scenario, _upstream) {
    const baseCoords = getCoords(scenario);
    const s = decision.strategy;
    const zoneCount = Math.floor(4 + s.coverage * 6);
    const survivorCount = Math.floor(5 + s.detail * 15);

    const zones = Array.from({ length: zoneCount }, (_, i) => ({
      id: `ZONE-${String.fromCharCode(65 + i)}`,
      lat: baseCoords.lat + (Math.random() - 0.5) * 0.05,
      lng: baseCoords.lng + (Math.random() - 0.5) * 0.05,
      radius: 200 + Math.floor(Math.random() * 800),
      status: ['cleared', 'active', 'pending', 'hazardous'][Math.floor(Math.random() * 4)],
      priority: Math.floor(1 + Math.random() * 5)
    }));

    const survivors = Array.from({ length: survivorCount }, (_, i) => ({
      id: `SRV-${String(i + 1).padStart(3, '0')}`,
      lat: baseCoords.lat + (Math.random() - 0.5) * 0.04,
      lng: baseCoords.lng + (Math.random() - 0.5) * 0.04,
      condition: ['critical', 'injured', 'stable'][Math.floor(Math.random() * 3)],
      trapped: Math.random() > 0.4,
      signal_strength: Math.floor(30 + Math.random() * 70)
    }));

    this.sendMessage('rescue', 'SURVIVOR_DATA', { survivors }, { survivors: survivors.length });
    this.sendMessage('hazard', 'ZONE_DATA', { zones }, { zones: zones.length });
    this.sendMessage('coordination', 'SEARCH_COMPLETE', { zones_scanned: zoneCount, survivors_found: survivorCount }, { zones: zoneCount, survivors: survivorCount });

    return {
      strategy_used: decision.action,
      zones_scanned: zones, survivors_detected: survivors,
      coverage_percentage: (s.coverage * 100).toFixed(1),
      thermal_signatures: Math.floor(survivorCount * 1.3),
      accessibility_map: zones.map(z => ({ zone: z.id, accessible: Math.random() > 0.3, risk_level: ['low', 'medium', 'high', 'critical'][Math.floor(Math.random() * 4)] }))
    };
  }
}

// ─── Hazard Detection Agent ──────────────────────────────
class HazardAgent extends BaseAgent {
  constructor() { super('hazard', { name: 'Hazard Detection Agent', icon: '⚠️', color: '#ffd700', priority: 1, description: 'Monitors environmental threats, gas leaks, structural instability' }); }

  perceive(scenario, upstream) {
    const zonesScanned = upstream.search?.zones_scanned?.length || 0;
    return {
      summary: i18n.translate(this.lang, 'HAZARD_SUMMARY', { disaster: scenario.disaster_type }),
      zones_from_search: zonesScanned,
      constraints: scenario.constraints || []
    };
  }

  decide(perception, marlAction) {
    return { rationale: i18n.translate(this.lang, 'HAZARD_RATIONALE', { strategy: marlAction, zones: perception.zones_from_search }), action: marlAction };
  }

  act(decision, scenario, _upstream) {
    const hazardTypes = {
      Earthquake: ['Structural Collapse', 'Gas Leak', 'Aftershock Zone', 'Landslide Risk'],
      Flood: ['Submerged Roads', 'Contaminated Water', 'Electrical Hazard', 'Dam Breach Risk'],
      Cyclone: ['High Winds', 'Flying Debris', 'Storm Surge', 'Power Line Down'],
      'Forest Fire': ['Active Fire Front', 'Smoke Inhalation Zone', 'Ember Attack', 'Fuel Load'],
      Tsunami: ['Flooding Zone', 'Debris Field', 'Contamination', 'Structural Damage'],
      Landslide: ['Unstable Terrain', 'Rock Fall', 'Mud Flow', 'Road Collapse'],
      Drought: ['Water Scarcity', 'Heat Stroke Risk', 'Crop Failure Zone', 'Dust Storm']
    };
    const baseCoords = getCoords(scenario);
    const list = hazardTypes[scenario.disaster_type] || hazardTypes.Earthquake;
    const hazards = list.map((h, i) => ({
      id: `HAZ-${String(i + 1).padStart(3, '0')}`, type: h,
      severity: ['low', 'medium', 'high', 'critical'][Math.floor(Math.random() * 4)],
      lat: baseCoords.lat + (Math.random() - 0.5) * 0.05,
      lng: baseCoords.lng + (Math.random() - 0.5) * 0.05,
      radius: 100 + Math.floor(Math.random() * 500), active: Math.random() > 0.2
    }));

    const corridors = Math.floor(2 + Math.random() * 5);
    this.sendMessage('rescue', 'HAZARD_MAP', { hazards, safe_corridors: corridors }, { corridors });
    this.sendMessage('communication', 'BROADCAST_ALERT', { hazard_count: hazards.length }, { count: hazards.length });

    return {
      scan_method: decision.action, hazards_detected: hazards,
      environmental_readings: {
        air_quality_index: Math.floor(50 + Math.random() * 200),
        radiation_level: (Math.random() * 2).toFixed(3) + ' mSv',
        structural_integrity: (30 + Math.random() * 60).toFixed(1) + '%',
        water_contamination: Math.random() > 0.5 ? 'DETECTED' : 'CLEAR'
      },
      safe_corridors: corridors, evacuation_routes: Math.floor(1 + Math.random() * 3)
    };
  }
}

// ─── Rescue Agent ────────────────────────────────────────
class RescueAgent extends BaseAgent {
  constructor() { super('rescue', { name: 'Rescue Operations Agent', icon: '🚁', color: '#ff6b35', priority: 2, description: 'Coordinates extraction teams, manages triage and rescue equipment' }); }

  perceive(scenario, upstream) {
    const survivors = upstream.search?.survivors_detected || [];
    const hazards = upstream.hazard?.hazards_detected || [];
    const activeHazards = hazards.filter(h => h.active).length;
    return {
      summary: i18n.translate(this.lang, 'RESCUE_SUMMARY', { survivors: survivors.length, hazards: activeHazards }),
      survivors, hazards, teams_available: scenario.available_resources?.rescue_teams || 10
    };
  }

  decide(perception, marlAction) {
    let sorted = [...perception.survivors];
    if (marlAction === 'critical_first') sorted.sort((a, b) => (a.condition === 'critical' ? 0 : 1) - (b.condition === 'critical' ? 0 : 1));
    else if (marlAction === 'nearest_first') { /* keep original order */ }
    else if (marlAction === 'triage_first') sorted.sort((a, b) => (a.trapped ? 0 : 1) - (b.trapped ? 0 : 1));
    return { rationale: i18n.translate(this.lang, 'RESCUE_RATIONALE', { strategy: marlAction, count: sorted.length }), sorted, action: marlAction };
  }

  act(decision, scenario, upstream) {
    const survivors = decision.sorted;
    const plan = survivors.map((s, i) => ({
      survivor_id: s.id, priority: s.condition === 'critical' ? 'IMMEDIATE' : s.condition === 'injured' ? 'URGENT' : 'DELAYED',
      team_assigned: `RT-${String(i + 1).padStart(2, '0')}`,
      estimated_extraction_time: `${5 + Math.floor(Math.random() * 25)} min`,
      method: ['ground', 'aerial', 'aquatic'][Math.floor(Math.random() * 3)]
    }));
    const teams = Math.min(scenario.available_resources?.rescue_teams || 10, survivors.length);

    this.sendMessage('resource', 'TEAM_DEPLOYMENT', { teams_needed: teams }, { teams });
    this.sendMessage('coordination', 'RESCUE_STARTED', { plan_size: plan.length }, { count: plan.length });

    return {
      strategy_used: decision.action, rescue_plan: plan, teams_deployed: teams,
      triage_summary: {
        immediate: survivors.filter(s => s.condition === 'critical').length,
        urgent: survivors.filter(s => s.condition === 'injured').length,
        delayed: survivors.filter(s => s.condition === 'stable').length
      },
      pathfinding: upstream._pathfinding || null
    };
  }
}

// ─── Communication Agent ─────────────────────────────────
class CommunicationAgent extends BaseAgent {
  constructor() { super('communication', { name: 'Communication Agent', icon: '📡', color: '#22c55e', priority: 2, description: 'Maintains mesh network, relays status, manages emergency broadcasts' }); }

  perceive(scenario, upstream) {
    const totalMessages = Object.values(upstream).reduce((sum, a) => sum + (a?._messages_sent || 0), 0);
    return { summary: i18n.translate(this.lang, 'COMM_SUMMARY', { disaster: scenario.disaster_type }), total_upstream_messages: totalMessages };
  }

  decide(p, marlAction) { return { rationale: i18n.translate(this.lang, 'COMM_RATIONALE', { strategy: marlAction }), action: marlAction }; }

  act(decision, _scenario, _upstream) {
    const nodes = Math.floor(8 + Math.random() * 12);
    this.sendMessage('coordination', 'NETWORK_STATUS', { nodes_active: nodes }, { nodes });
    return {
      routing_strategy: decision.action,
      network_status: { mesh_nodes_active: nodes, signal_strength: (60 + Math.random() * 35).toFixed(1) + '%', latency: Math.floor(20 + Math.random() * 80) + 'ms', bandwidth: (2 + Math.random() * 8).toFixed(1) + ' Mbps', satellite_uplink: Math.random() > 0.2 ? 'ACTIVE' : 'DEGRADED' },
      messages_relayed: Math.floor(50 + Math.random() * 200),
      emergency_broadcasts: Math.floor(1 + Math.random() * 5),
      inter_agent_messages: Math.floor(20 + Math.random() * 80)
    };
  }
}

// ─── Resource Allocation Agent ───────────────────────────
class ResourceAgent extends BaseAgent {
  constructor() { super('resource', { name: 'Resource Allocation Agent', icon: '📦', color: '#3b82f6', priority: 3, description: 'Optimizes supply distribution and prioritizes critical deployments' }); }

  perceive(scenario, upstream) {
    const rCount = Object.keys(scenario.available_resources || {}).length;
    return {
      summary: i18n.translate(this.lang, 'RESOURCE_SUMMARY', { count: rCount }),
      resources: scenario.available_resources || {},
      teams_needed: upstream.rescue?.teams_deployed || 5
    };
  }

  decide(p, marlAction) { return { rationale: i18n.translate(this.lang, 'RESOURCE_RATIONALE', { strategy: marlAction, count: Object.keys(p.resources).length }), action: marlAction }; }

  act(decision, scenario, _upstream) {
    const res = scenario.available_resources || {};
    const weights = { even_distribution: 0.5, demand_based: 0.7, priority_weighted: 0.8, reserve_heavy: 0.4, just_in_time: 0.9 };
    const deployFactor = weights[decision.action] || 0.6;

    const plan = Object.entries(res).map(([key, val]) => {
      const deployed = Math.floor(val * (deployFactor + Math.random() * 0.15));
      return { resource: key, total: val, deployed, reserved: val - deployed, utilization: ((deployed / val) * 100).toFixed(1) + '%' };
    });

    this.sendMessage('command', 'RESOURCE_STATUS', { plan });
    return {
      allocation_strategy: decision.action, allocation_plan: plan,
      supply_chain_status: 'OPERATIONAL',
      estimated_depletion: `${4 + Math.floor(Math.random() * 20)} hours`,
      resupply_eta: `${2 + Math.floor(Math.random() * 6)} hours`,
      optimization_score: (80 + Math.random() * 18).toFixed(1)
    };
  }
}

// ─── Coordination Agent ──────────────────────────────────
class CoordinationAgent extends BaseAgent {
  constructor() { super('coordination', { name: 'Coordination Agent', icon: '🎯', color: '#a855f7', priority: 3, description: 'Orchestrates inter-agent communication and resolves task conflicts' }); }

  perceive(_scenario, upstream) {
    const agentCount = Object.keys(upstream).filter(k => !k.startsWith('_')).length;
    return { summary: i18n.translate(this.lang, 'COORD_SUMMARY', { count: agentCount }), agent_count: agentCount };
  }

  decide(p, marlAction) { return { rationale: i18n.translate(this.lang, 'COORD_RATIONALE', { strategy: marlAction, count: p.agent_count }), action: marlAction }; }

  act(decision, _scenario, upstream) {
    const PROFILES = { search: 'Search & Recon', hazard: 'Hazard Detection', rescue: 'Rescue Operations', communication: 'Communication', resource: 'Resource Allocation', command: 'Command & Decision' };
    const assignments = Object.entries(PROFILES).map(([k, name]) => ({
      agent: name, status: upstream[k] ? 'ACTIVE' : 'STANDBY',
      conflicts_resolved: Math.floor(Math.random() * 5), efficiency: (75 + Math.random() * 24).toFixed(1) + '%'
    }));
    const total = Math.floor(2 + Math.random() * 8);
    const resolved = total - Math.floor(Math.random() * 2);
    const score = (82 + Math.random() * 16).toFixed(1);

    this.sendMessage('command', 'COORDINATION_REPORT', { score }, { score });
    return {
      resolution_strategy: decision.action, task_assignments: assignments,
      conflicts_total: total, conflicts_resolved: resolved,
      coordination_score: (82 + Math.random() * 16).toFixed(1),
      decision_tree_depth: Math.floor(3 + Math.random() * 5)
    };
  }
}

// ─── Command Agent ───────────────────────────────────────
class CommandAgent extends BaseAgent {
  constructor() { super('command', { name: 'Command & Decision Agent', icon: '🏛️', color: '#ef4444', priority: 4, description: 'Makes final strategic decisions and issues rescue orders' }); }

  perceive(scenario, upstream) {
    const survivors = upstream.search?.survivors_detected?.length || 0;
    const teams = upstream.rescue?.teams_deployed || 0;
    const hazards = upstream.hazard?.hazards_detected?.length || 0;
    return {
      summary: i18n.translate(this.lang, 'COMMAND_SUMMARY', { disaster: scenario.disaster_type }),
      survivors, teams, hazards
    };
  }

  decide(p, marlAction) { return { rationale: i18n.translate(this.lang, 'COMMAND_RATIONALE', { strategy: marlAction, survivors: p.survivors, teams: p.teams, hazards: p.hazards }), action: marlAction }; }

  act(decision, _scenario, upstream) {
    return {
      command_strategy: decision.action, mission_status: 'IN_PROGRESS',
      strategic_decisions: [
        i18n.translate(this.lang, 'DEPLOY_TEAMS', { count: Math.floor(3 + Math.random() * 7) }),
        i18n.translate(this.lang, 'ESTABLISH_FOB'),
        i18n.translate(this.lang, 'REQUEST_AERIAL', { count: Math.floor(1 + Math.random() * 5) }),
        i18n.translate(this.lang, 'ACTIVATE_MUTUAL_AID')
      ],
      mission_completion: (40 + Math.random() * 50).toFixed(1) + '%',
      risk_assessment: { overall: ['HIGH', 'MODERATE', 'ELEVATED'][Math.floor(Math.random() * 3)], aftershock_probability: (10 + Math.random() * 40).toFixed(1) + '%', secondary_disaster_risk: Math.random() > 0.5 ? 'ELEVATED' : 'MODERATE' },
      next_phase: 'SUSTAINED_OPERATIONS', blockchain_verified: true
    };
  }
}

// ─── Coords Helper ───────────────────────────────────────
function getCoords(scenario) {
  const map = {
    'Uttarakhand Himalayas': { lat: 30.0668, lng: 79.0193 }, 'Bihar Flood Plains': { lat: 25.6093, lng: 85.1376 },
    'Odisha Coast': { lat: 20.2961, lng: 85.8245 }, 'Kerala Western Ghats': { lat: 10.8505, lng: 76.2711 },
    'Tamil Nadu Coast': { lat: 10.7905, lng: 79.1378 }, 'Himachal Pradesh': { lat: 31.1048, lng: 77.1734 },
    'Rajasthan Thar': { lat: 26.4499, lng: 71.3718 }
  };
  return map[scenario.region] || { lat: 28.6139, lng: 77.2090 };
}

module.exports = { SearchAgent, HazardAgent, RescueAgent, CommunicationAgent, ResourceAgent, CoordinationAgent, CommandAgent };
