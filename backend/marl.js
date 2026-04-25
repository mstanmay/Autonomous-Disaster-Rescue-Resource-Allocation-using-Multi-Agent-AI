/**
 * ─── Multi-Agent Reinforcement Learning (MARL) Engine ────
 * Implements Q-Learning with experience replay for each agent.
 * Agents learn optimal policies for:
 *   - Search: exploration vs exploitation of zones
 *   - Rescue: triage ordering and team assignment
 *   - Resource: allocation optimization
 *   - Coordination: conflict resolution strategies
 *
 * State space: encoded from scenario features
 * Action space: discrete decision choices per agent
 * Reward: composite of rescue time, survivor saves, efficiency
 */

class QTable {
  constructor() {
    this.table = {};  // state -> { action -> Q-value }
  }

  get(state, action) {
    return this.table[state]?.[action] || 0;
  }

  set(state, action, value) {
    if (!this.table[state]) this.table[state] = {};
    this.table[state][action] = value;
  }

  getBestAction(state, actions) {
    let bestAction = actions[0];
    let bestQ = -Infinity;
    for (const a of actions) {
      const q = this.get(state, a);
      if (q > bestQ) { bestQ = q; bestAction = a; }
    }
    return { action: bestAction, qValue: bestQ };
  }

  getSize() {
    let entries = 0;
    for (const s in this.table) entries += Object.keys(this.table[s]).length;
    return entries;
  }
}

class MARLEngine {
  constructor(config = {}) {
    this.alpha = config.learningRate || 0.15;      // Learning rate
    this.gamma = config.discountFactor || 0.9;     // Discount factor
    this.epsilon = config.explorationRate || 0.2;  // Exploration rate
    this.epsilonDecay = config.epsilonDecay || 0.995;
    this.minEpsilon = 0.01;

    // Per-agent Q-tables
    this.agents = {
      search: new QTable(),
      hazard: new QTable(),
      rescue: new QTable(),
      resource: new QTable(),
      coordination: new QTable(),
      communication: new QTable(),
      command: new QTable()
    };

    // Experience replay buffers
    this.replayBuffers = {};
    for (const a in this.agents) this.replayBuffers[a] = [];
    this.maxReplaySize = 500;

    // Training stats
    this.episodeCount = 0;
    this.totalReward = 0;
    this.rewardHistory = [];
  }

  /**
   * Encode scenario + context into a discrete state string
   */
  encodeState(agentType, scenario, context) {
    const riskBucket = this._bucketize(scenario.risk_level);
    const disasterBucket = scenario.disaster_type?.substring(0, 3) || 'UNK';

    switch (agentType) {
      case 'search': {
        const survivors = context.survivorCount || 0;
        const coverage = context.coverageLevel || 'low';
        return `S_${disasterBucket}_R${riskBucket}_SV${this._numBucket(survivors)}_C${coverage}`;
      }
      case 'hazard': {
        const hazardCount = context.hazardCount || 0;
        const criticalHazards = context.criticalHazards || 0;
        return `H_${disasterBucket}_R${riskBucket}_HC${this._numBucket(hazardCount)}_CR${criticalHazards}`;
      }
      case 'rescue': {
        const critical = context.criticalSurvivors || 0;
        const teamRatio = context.teamToSurvivorRatio || 'balanced';
        return `R_${disasterBucket}_CR${critical}_TR${teamRatio}`;
      }
      case 'resource': {
        const utilization = context.utilizationLevel || 'medium';
        const scarcity = context.scarcity || false;
        return `RS_${disasterBucket}_U${utilization}_SC${scarcity ? 1 : 0}`;
      }
      case 'coordination': {
        const conflicts = context.conflictCount || 0;
        const agentLoad = context.agentLoadLevel || 'normal';
        return `CO_${disasterBucket}_CF${this._numBucket(conflicts)}_L${agentLoad}`;
      }
      case 'communication': {
        const signalQuality = context.signalQuality || 'good';
        const nodeCount = context.activeNodes || 0;
        return `CM_${disasterBucket}_SQ${signalQuality}_N${this._numBucket(nodeCount)}`;
      }
      case 'command': {
        const missionPhase = context.missionPhase || 'initial';
        const overallRisk = context.overallRisk || 'moderate';
        return `CMD_${disasterBucket}_P${missionPhase}_OR${overallRisk}`;
      }
      default:
        return `UNKNOWN_${disasterBucket}_R${riskBucket}`;
    }
  }

  /**
   * Get available actions for an agent type
   */
  getActions(agentType) {
    const actionSets = {
      search: ['grid_sweep', 'spiral_search', 'priority_sectors', 'thermal_scan', 'signal_triangulation'],
      hazard: ['perimeter_scan', 'deep_inspection', 'aerial_survey', 'sensor_deploy', 'evacuation_route_check'],
      rescue: ['triage_first', 'nearest_first', 'critical_first', 'cluster_rescue', 'parallel_extraction'],
      resource: ['even_distribution', 'demand_based', 'priority_weighted', 'reserve_heavy', 'just_in_time'],
      coordination: ['round_robin', 'auction_based', 'priority_queue', 'consensus_vote', 'hierarchical'],
      communication: ['mesh_broadcast', 'directed_relay', 'satellite_uplink', 'redundant_multi_path', 'adaptive_routing'],
      command: ['aggressive_deploy', 'conservative_hold', 'phased_rollout', 'all_in_blitz', 'adaptive_response']
    };
    return actionSets[agentType] || ['default_action'];
  }

  /**
   * Select action using epsilon-greedy policy
   */
  selectAction(agentType, state) {
    const actions = this.getActions(agentType);
    const qTable = this.agents[agentType];

    if (Math.random() < this.epsilon) {
      // Explore: random action
      const action = actions[Math.floor(Math.random() * actions.length)];
      return { action, exploratory: true };
    }

    // Exploit: best known action
    const { action, qValue } = qTable.getBestAction(state, actions);
    return { action, exploratory: false, qValue };
  }

  /**
   * Calculate reward based on agent outcomes
   */
  calculateReward(agentType, results, context) {
    let reward = 0;

    switch (agentType) {
      case 'search':
        reward += (results.survivors_detected?.length || 0) * 10;
        reward += parseFloat(results.coverage_percentage || 0) * 0.5;
        reward -= (results.zones_scanned?.filter(z => z.status === 'hazardous').length || 0) * 3;
        break;
      case 'hazard':
        reward += (results.hazards_detected?.length || 0) * 5;
        reward += (results.safe_corridors || 0) * 8;
        reward += (results.evacuation_routes || 0) * 12;
        reward -= results.environmental_readings?.water_contamination === 'DETECTED' ? 5 : 0;
        break;
      case 'rescue':
        reward += (results.triage_summary?.immediate || 0) * 20;  // High reward for critical saves
        reward += (results.triage_summary?.urgent || 0) * 10;
        reward += (results.triage_summary?.delayed || 0) * 5;
        reward += (results.teams_deployed || 0) * 3;
        break;
      case 'resource':
        reward += parseFloat(results.optimization_score || 0) * 0.8;
        reward += results.supply_chain_status === 'OPERATIONAL' ? 15 : -10;
        break;
      case 'coordination':
        reward += (results.conflicts_resolved || 0) * 8;
        reward -= ((results.conflicts_total || 0) - (results.conflicts_resolved || 0)) * 12;
        reward += parseFloat(results.coordination_score || 0) * 0.5;
        break;
      case 'communication':
        reward += parseFloat(results.network_status?.signal_strength || 0) * 0.3;
        reward += results.network_status?.satellite_uplink === 'ACTIVE' ? 15 : -5;
        reward += (results.inter_agent_messages || 0) * 0.2;
        break;
      case 'command':
        reward += parseFloat(results.mission_completion || 0) * 1.5;
        reward += results.risk_assessment?.overall === 'MODERATE' ? 10 : results.risk_assessment?.overall === 'HIGH' ? -5 : 5;
        reward += results.blockchain_verified ? 10 : 0;
        break;
    }

    return parseFloat(reward.toFixed(2));
  }

  /**
   * Q-Learning update: Q(s,a) ← Q(s,a) + α[r + γ·max(Q(s',a')) - Q(s,a)]
   */
  learn(agentType, state, action, reward, nextState) {
    const qTable = this.agents[agentType];
    const actions = this.getActions(agentType);
    const currentQ = qTable.get(state, action);
    const { qValue: maxNextQ } = qTable.getBestAction(nextState, actions);

    const newQ = currentQ + this.alpha * (reward + this.gamma * maxNextQ - currentQ);
    qTable.set(state, action, parseFloat(newQ.toFixed(4)));

    // Store in replay buffer
    const buffer = this.replayBuffers[agentType];
    buffer.push({ state, action, reward, nextState });
    if (buffer.length > this.maxReplaySize) buffer.shift();

    return { oldQ: currentQ, newQ, tdError: Math.abs(newQ - currentQ) };
  }

  /**
   * Replay batch learning from stored experiences
   */
  replayLearn(agentType, batchSize = 16) {
    const buffer = this.replayBuffers[agentType];
    if (buffer.length < batchSize) return { replayed: 0 };

    const batch = [];
    for (let i = 0; i < batchSize; i++) {
      batch.push(buffer[Math.floor(Math.random() * buffer.length)]);
    }

    let totalTdError = 0;
    for (const exp of batch) {
      const { tdError } = this.learn(agentType, exp.state, exp.action, exp.reward, exp.nextState);
      totalTdError += tdError;
    }

    return { replayed: batchSize, avgTdError: (totalTdError / batchSize).toFixed(4) };
  }

  /**
   * Run a full training episode across all agents
   */
  runEpisode(scenario, agentResults) {
    const episodeData = {};
    this.episodeCount++;
    let episodeReward = 0;

    for (const agentType in this.agents) {
      const context = this._buildContext(agentType, agentResults);
      const state = this.encodeState(agentType, scenario, context);
      const { action, exploratory } = this.selectAction(agentType, state);
      const results = agentResults[agentType] || {};
      const reward = this.calculateReward(agentType, results, context);

      // Next state after action (simplified: same scenario, updated context)
      const nextContext = { ...context, postAction: true };
      const nextState = this.encodeState(agentType, scenario, nextContext);

      const update = this.learn(agentType, state, action, reward, nextState);
      this.replayLearn(agentType);

      episodeReward += reward;
      episodeData[agentType] = {
        state, action, exploratory, reward,
        q_update: { old: update.oldQ, new: update.newQ, td_error: update.tdError },
        q_table_size: this.agents[agentType].getSize()
      };
    }

    // Decay exploration rate
    this.epsilon = Math.max(this.minEpsilon, this.epsilon * this.epsilonDecay);
    this.totalReward += episodeReward;
    this.rewardHistory.push(episodeReward);

    return {
      episode: this.episodeCount,
      total_reward: parseFloat(episodeReward.toFixed(2)),
      epsilon: parseFloat(this.epsilon.toFixed(4)),
      cumulative_reward: parseFloat(this.totalReward.toFixed(2)),
      agents: episodeData
    };
  }

  getStats() {
    const agentStats = {};
    for (const a in this.agents) {
      agentStats[a] = {
        q_table_entries: this.agents[a].getSize(),
        replay_buffer_size: this.replayBuffers[a].length,
        best_actions: this._getBestActions(a)
      };
    }
    return {
      total_episodes: this.episodeCount,
      epsilon: parseFloat(this.epsilon.toFixed(4)),
      cumulative_reward: parseFloat(this.totalReward.toFixed(2)),
      avg_reward: this.episodeCount > 0 ? parseFloat((this.totalReward / this.episodeCount).toFixed(2)) : 0,
      reward_trend: this.rewardHistory.slice(-10),
      agents: agentStats
    };
  }

  _getBestActions(agentType) {
    const qTable = this.agents[agentType];
    const actions = this.getActions(agentType);
    const bestPerState = {};
    for (const state in qTable.table) {
      const { action, qValue } = qTable.getBestAction(state, actions);
      bestPerState[state] = { action, q: qValue };
    }
    return bestPerState;
  }

  _buildContext(agentType, results) {
    return {
      survivorCount: results.search?.survivors_detected?.length || 0,
      coverageLevel: parseFloat(results.search?.coverage_percentage || 0) > 80 ? 'high' : 'low',
      hazardCount: results.hazard?.hazards_detected?.length || 0,
      criticalHazards: results.hazard?.hazards_detected?.filter(h => h.severity === 'critical').length || 0,
      criticalSurvivors: results.search?.survivors_detected?.filter(s => s.condition === 'critical').length || 0,
      teamToSurvivorRatio: 'balanced',
      utilizationLevel: 'medium',
      scarcity: false,
      conflictCount: results.coordination?.conflicts_total || 0,
      agentLoadLevel: 'normal',
      signalQuality: 'good',
      activeNodes: 10,
      missionPhase: 'active',
      overallRisk: 'moderate'
    };
  }

  _bucketize(riskLevel) {
    const map = { 'Very High': 4, 'High': 3, 'Moderate': 2, 'Low': 1 };
    return map[riskLevel] || 2;
  }

  _numBucket(n) {
    if (n <= 3) return 'L';
    if (n <= 8) return 'M';
    return 'H';
  }
}

module.exports = { MARLEngine };
