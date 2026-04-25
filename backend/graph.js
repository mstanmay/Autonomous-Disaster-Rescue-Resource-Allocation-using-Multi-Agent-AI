/**
 * ─── Graph-Based Path Planning Engine ────────────────────
 * Implements A* and Dijkstra pathfinding over a dynamically
 * generated disaster zone graph. Edges are weighted by
 * hazard severity, terrain difficulty, and distance.
 */

class MinHeap {
  constructor() { this.heap = []; }
  push(node) {
    this.heap.push(node);
    this._bubbleUp(this.heap.length - 1);
  }
  pop() {
    const top = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0) { this.heap[0] = last; this._sinkDown(0); }
    return top;
  }
  get size() { return this.heap.length; }
  _bubbleUp(i) {
    while (i > 0) {
      const parent = Math.floor((i - 1) / 2);
      if (this.heap[parent].f <= this.heap[i].f) break;
      [this.heap[parent], this.heap[i]] = [this.heap[i], this.heap[parent]];
      i = parent;
    }
  }
  _sinkDown(i) {
    const len = this.heap.length;
    while (true) {
      let smallest = i, l = 2 * i + 1, r = 2 * i + 2;
      if (l < len && this.heap[l].f < this.heap[smallest].f) smallest = l;
      if (r < len && this.heap[r].f < this.heap[smallest].f) smallest = r;
      if (smallest === i) break;
      [this.heap[smallest], this.heap[i]] = [this.heap[i], this.heap[smallest]];
      i = smallest;
    }
  }
}

class DisasterGraph {
  constructor() {
    this.nodes = new Map();  // nodeId -> { lat, lng, type, hazardLevel, accessible }
    this.edges = new Map();  // nodeId -> [{ to, weight, traversable, hazardCost }]
  }

  /**
   * Build graph from disaster scenario data — zones, hazards, survivors
   */
  buildFromScenario(zones, hazards, survivors, baseCoords) {
    this.nodes.clear();
    this.edges.clear();

    // Add command post node at center
    const hqId = 'HQ';
    this.nodes.set(hqId, { id: hqId, lat: baseCoords.lat, lng: baseCoords.lng, type: 'headquarters', hazardLevel: 0, accessible: true });

    // Add zone nodes
    zones.forEach(z => {
      this.nodes.set(z.id, { id: z.id, lat: z.lat, lng: z.lng, type: 'zone', hazardLevel: z.status === 'hazardous' ? 0.9 : z.status === 'active' ? 0.4 : 0.1, accessible: z.status !== 'hazardous' });
    });

    // Add survivor nodes
    survivors.forEach(s => {
      this.nodes.set(s.id, { id: s.id, lat: s.lat, lng: s.lng, type: 'survivor', hazardLevel: s.condition === 'critical' ? 0.8 : 0.3, accessible: true, condition: s.condition, trapped: s.trapped });
    });

    // Add hazard nodes (avoid zones)
    hazards.forEach(h => {
      this.nodes.set(h.id, { id: h.id, lat: h.lat, lng: h.lng, type: 'hazard', hazardLevel: this._severityToWeight(h.severity), accessible: !h.active, hazardType: h.type });
    });

    // Build edges — connect each node to K nearest neighbors
    this._buildEdges();
    return this;
  }

  _buildEdges() {
    const nodeList = Array.from(this.nodes.values());
    const K = Math.min(5, nodeList.length - 1);

    for (const node of nodeList) {
      // Sort by distance, pick K nearest
      const neighbors = nodeList
        .filter(n => n.id !== node.id)
        .map(n => ({ node: n, dist: this._haversine(node.lat, node.lng, n.lat, n.lng) }))
        .sort((a, b) => a.dist - b.dist)
        .slice(0, K);

      const edgeList = neighbors.map(({ node: n, dist }) => {
        // Weight = distance × hazard multiplier × terrain factor
        const hazardMult = 1 + (n.hazardLevel * 3);  // Hazards make paths costlier
        const terrainFactor = n.accessible ? 1 : 5;   // Blocked = 5x cost
        return {
          to: n.id,
          weight: dist * hazardMult * terrainFactor,
          rawDistance: dist,
          traversable: n.accessible,
          hazardCost: n.hazardLevel
        };
      });

      this.edges.set(node.id, edgeList);
    }
  }

  /**
   * A* pathfinding — finds optimal rescue route from start to goal
   */
  astar(startId, goalId) {
    if (!this.nodes.has(startId) || !this.nodes.has(goalId)) {
      return { path: [], cost: Infinity, explored: 0, status: 'INVALID_NODES' };
    }

    const goal = this.nodes.get(goalId);
    const open = new MinHeap();
    const gScore = new Map();
    const cameFrom = new Map();
    const closed = new Set();
    let explored = 0;

    gScore.set(startId, 0);
    open.push({ id: startId, f: this._heuristic(this.nodes.get(startId), goal) });

    while (open.size > 0) {
      const current = open.pop();
      if (current.id === goalId) {
        return {
          path: this._reconstructPath(cameFrom, goalId),
          cost: parseFloat(gScore.get(goalId).toFixed(4)),
          explored,
          status: 'PATH_FOUND'
        };
      }

      if (closed.has(current.id)) continue;
      closed.add(current.id);
      explored++;

      const neighbors = this.edges.get(current.id) || [];
      for (const edge of neighbors) {
        if (closed.has(edge.to)) continue;

        const tentG = gScore.get(current.id) + edge.weight;
        if (tentG < (gScore.get(edge.to) || Infinity)) {
          gScore.set(edge.to, tentG);
          cameFrom.set(edge.to, current.id);
          const neighborNode = this.nodes.get(edge.to);
          open.push({ id: edge.to, f: tentG + this._heuristic(neighborNode, goal) });
        }
      }
    }

    return { path: [], cost: Infinity, explored, status: 'NO_PATH' };
  }

  /**
   * Dijkstra — finds shortest paths from source to all reachable nodes
   */
  dijkstra(sourceId) {
    const dist = new Map();
    const prev = new Map();
    const open = new MinHeap();
    const visited = new Set();

    this.nodes.forEach((_, id) => dist.set(id, Infinity));
    dist.set(sourceId, 0);
    open.push({ id: sourceId, f: 0 });

    while (open.size > 0) {
      const { id } = open.pop();
      if (visited.has(id)) continue;
      visited.add(id);

      const neighbors = this.edges.get(id) || [];
      for (const edge of neighbors) {
        const alt = dist.get(id) + edge.weight;
        if (alt < dist.get(edge.to)) {
          dist.set(edge.to, alt);
          prev.set(edge.to, id);
          open.push({ id: edge.to, f: alt });
        }
      }
    }

    return { distances: Object.fromEntries(dist), previous: Object.fromEntries(prev), reachable: visited.size };
  }

  /**
   * Find optimal rescue routes to all survivors, ranked by urgency
   */
  planRescueRoutes(hqId = 'HQ') {
    const survivors = Array.from(this.nodes.values()).filter(n => n.type === 'survivor');
    const routes = [];

    for (const survivor of survivors) {
      const result = this.astar(hqId, survivor.id);
      routes.push({
        survivor_id: survivor.id,
        condition: survivor.condition,
        trapped: survivor.trapped,
        path: result.path,
        cost: result.cost,
        nodes_explored: result.explored,
        status: result.status,
        // Urgency: critical=1, injured=2, stable=3 — lower is higher priority
        urgency: survivor.condition === 'critical' ? 1 : survivor.condition === 'injured' ? 2 : 3
      });
    }

    // Sort by urgency first, then by cost
    routes.sort((a, b) => a.urgency - b.urgency || a.cost - b.cost);
    return routes;
  }

  getGraphStats() {
    const nodeList = Array.from(this.nodes.values());
    let totalEdges = 0;
    this.edges.forEach(e => totalEdges += e.length);
    return {
      total_nodes: this.nodes.size,
      total_edges: totalEdges,
      zone_nodes: nodeList.filter(n => n.type === 'zone').length,
      survivor_nodes: nodeList.filter(n => n.type === 'survivor').length,
      hazard_nodes: nodeList.filter(n => n.type === 'hazard').length,
      blocked_nodes: nodeList.filter(n => !n.accessible).length,
      avg_edges_per_node: (totalEdges / Math.max(this.nodes.size, 1)).toFixed(1)
    };
  }

  _reconstructPath(cameFrom, current) {
    const path = [current];
    while (cameFrom.has(current)) {
      current = cameFrom.get(current);
      path.unshift(current);
    }
    return path;
  }

  _heuristic(a, b) {
    return this._haversine(a.lat, a.lng, b.lat, b.lng);
  }

  _haversine(lat1, lng1, lat2, lng2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  _severityToWeight(severity) {
    const map = { low: 0.2, medium: 0.5, high: 0.8, critical: 1.0 };
    return map[severity] || 0.5;
  }
}

module.exports = { DisasterGraph };
