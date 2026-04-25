/**
 * ─── DAG-Based Orchestrator ──────────────────────────────
 * Manages agent execution order via dependency graph.
 * Handles inter-agent message passing, MARL training,
 * A* pathfinding integration, and fault tolerance.
 */

const { SearchAgent, HazardAgent, RescueAgent, CommunicationAgent, ResourceAgent, CoordinationAgent, CommandAgent } = require('./agents');
const { DisasterGraph } = require('./graph');
const { MARLEngine } = require('./marl');

// Singleton MARL engine — persists learning across simulations
const marlEngine = new MARLEngine({ learningRate: 0.15, discountFactor: 0.9, explorationRate: 0.2 });

// Agent dependency DAG: each key depends on the listed agents completing first
const DEPENDENCY_DAG = {
  search:        [],                        // Tier 0: no deps
  hazard:        [],                        // Tier 0: no deps
  rescue:        ['search', 'hazard'],      // Tier 1: needs survivor + hazard data
  communication: ['search', 'hazard'],      // Tier 1: needs zone awareness
  resource:      ['rescue'],                // Tier 2: needs team deployment data
  coordination:  ['rescue', 'communication', 'resource'], // Tier 3
  command:       ['coordination']           // Tier 4: final
};

/**
 * Resolve DAG into execution tiers (topological layers)
 */
function resolveExecutionOrder(dag, excludeAgents = []) {
  const remaining = new Set(Object.keys(dag).filter(a => !excludeAgents.includes(a)));
  const resolved = new Set();
  const tiers = [];

  while (remaining.size > 0) {
    const tier = [];
    for (const agent of remaining) {
      const deps = dag[agent].filter(d => !excludeAgents.includes(d));
      if (deps.every(d => resolved.has(d))) tier.push(agent);
    }
    if (tier.length === 0) {
      // Circular dep or unresolvable — force remaining
      tier.push(...remaining);
      tiers.push(tier);
      break;
    }
    tier.forEach(a => { remaining.delete(a); resolved.add(a); });
    tiers.push(tier);
  }
  return tiers;
}

/**
 * Create agent instances
 */
function createAgentFleet() {
  return {
    search: new SearchAgent(),
    hazard: new HazardAgent(),
    rescue: new RescueAgent(),
    communication: new CommunicationAgent(),
    resource: new ResourceAgent(),
    coordination: new CoordinationAgent(),
    command: new CommandAgent()
  };
}

/**
 * Main orchestration pipeline
 */
async function runPipeline(scenario, excludeAgents = [], lang = 'en') {
  const fleet = createAgentFleet();
  const tiers = resolveExecutionOrder(DEPENDENCY_DAG, excludeAgents);
  const agentResults = {};
  const timeline = [];
  const messageLog = [];

  // Execute tier by tier
  for (const tier of tiers) {
    // Agents in the same tier can run in parallel (Promise.all)
    const tierResults = await Promise.all(
      tier.map(async (agentType) => {
        const agent = fleet[agentType];
        if (!agent) return null;

        // Deliver pending messages from upstream agents
        for (const upstreamType of DEPENDENCY_DAG[agentType] || []) {
          const upstream = fleet[upstreamType];
          if (upstream) {
            upstream.outbox
              .filter(m => m.to === agentType)
              .forEach(m => agent.receiveMessage(m));
          }
        }

        // MARL: select action
        const marlContext = buildMarlContext(agentType, agentResults);
        const marlState = marlEngine.encodeState(agentType, scenario, marlContext);
        const { action: marlAction } = marlEngine.selectAction(agentType, marlState);

        // Execute agent
        const result = await agent.execute(scenario, agentResults, marlAction, lang);
        agentResults[agentType] = result.results;

        // Collect messages
        agent.outbox.forEach(m => messageLog.push(m));

        return result;
      })
    );

    tierResults.filter(Boolean).forEach(r => timeline.push(r));
  }

  // ─── A* Pathfinding ───────────────────────────────────
  const graph = new DisasterGraph();
  const zones = agentResults.search?.zones_scanned || [];
  const hazards = agentResults.hazard?.hazards_detected || [];
  const survivors = agentResults.search?.survivors_detected || [];
  const baseCoords = getBaseCoords(scenario);

  graph.buildFromScenario(zones, hazards, survivors, baseCoords);
  const rescueRoutes = graph.planRescueRoutes('HQ');
  const graphStats = graph.getGraphStats();
  const dijkstraResult = graph.dijkstra('HQ');

  // Attach pathfinding to rescue results
  if (agentResults.rescue) {
    agentResults.rescue.pathfinding = {
      algorithm: 'A*',
      routes_planned: rescueRoutes.length,
      routes: rescueRoutes.slice(0, 10), // Top 10 routes
      graph_stats: graphStats,
      dijkstra_reachable: dijkstraResult.reachable
    };
  }

  // ─── MARL Training Episode ────────────────────────────
  const marlEpisode = marlEngine.runEpisode(scenario, agentResults);

  return {
    timeline,
    agentResults,
    messageLog,
    execution_tiers: tiers,
    pathfinding: { routes: rescueRoutes.slice(0, 10), graph_stats: graphStats, dijkstra_reachable: dijkstraResult.reachable },
    marl: marlEpisode,
    agents_executed: timeline.length,
    fault_tolerance: excludeAgents.length > 0 ? { excluded: excludeAgents, operational: timeline.length, degraded: true } : null
  };
}

function buildMarlContext(agentType, results) {
  return {
    survivorCount: results.search?.survivors_detected?.length || 0,
    coverageLevel: parseFloat(results.search?.coverage_percentage || 0) > 80 ? 'high' : 'low',
    hazardCount: results.hazard?.hazards_detected?.length || 0,
    criticalHazards: results.hazard?.hazards_detected?.filter(h => h.severity === 'critical').length || 0,
    criticalSurvivors: results.search?.survivors_detected?.filter(s => s.condition === 'critical').length || 0,
    teamToSurvivorRatio: 'balanced', utilizationLevel: 'medium', scarcity: false,
    conflictCount: results.coordination?.conflicts_total || 0,
    agentLoadLevel: 'normal', signalQuality: 'good', activeNodes: 10,
    missionPhase: 'active', overallRisk: 'moderate'
  };
}

function getBaseCoords(scenario) {
  const map = {
    'Uttarakhand Himalayas': { lat: 30.0668, lng: 79.0193 }, 'Bihar Flood Plains': { lat: 25.6093, lng: 85.1376 },
    'Odisha Coast': { lat: 20.2961, lng: 85.8245 }, 'Kerala Western Ghats': { lat: 10.8505, lng: 76.2711 },
    'Tamil Nadu Coast': { lat: 10.7905, lng: 79.1378 }, 'Himachal Pradesh': { lat: 31.1048, lng: 77.1734 },
    'Rajasthan Thar': { lat: 26.4499, lng: 71.3718 }
  };
  return map[scenario.region] || { lat: 28.6139, lng: 77.2090 };
}

function getMarlStats() { return marlEngine.getStats(); }

module.exports = { runPipeline, getMarlStats, resolveExecutionOrder, DEPENDENCY_DAG };
