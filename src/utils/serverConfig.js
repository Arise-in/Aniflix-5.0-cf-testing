import { SERVER_1_ICON, SERVER_2_ICON, SERVER_3_ICON, SERVER_4_ICON } from './serverIcons';

let cachedServers = null;

export const getServers = () => {
  if (cachedServers) return cachedServers;

  const servers = [];
  
  const serverConfigs = [
    { name: process.env.NEXT_PUBLIC_SERVER_1_NAME, url: process.env.NEXT_PUBLIC_SERVER_1_URL, icon: SERVER_1_ICON || process.env.NEXT_PUBLIC_SERVER_1_ICON, theme: process.env.NEXT_PUBLIC_SERVER_1_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_2_NAME, url: process.env.NEXT_PUBLIC_SERVER_2_URL, icon: SERVER_2_ICON || process.env.NEXT_PUBLIC_SERVER_2_ICON, theme: process.env.NEXT_PUBLIC_SERVER_2_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_3_NAME, url: process.env.NEXT_PUBLIC_SERVER_3_URL, icon: SERVER_3_ICON || process.env.NEXT_PUBLIC_SERVER_3_ICON, theme: process.env.NEXT_PUBLIC_SERVER_3_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_4_NAME, url: process.env.NEXT_PUBLIC_SERVER_4_URL, icon: SERVER_4_ICON || process.env.NEXT_PUBLIC_SERVER_4_ICON, theme: process.env.NEXT_PUBLIC_SERVER_4_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_5_NAME, url: process.env.NEXT_PUBLIC_SERVER_5_URL, icon: process.env.NEXT_PUBLIC_SERVER_5_ICON, theme: process.env.NEXT_PUBLIC_SERVER_5_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_6_NAME, url: process.env.NEXT_PUBLIC_SERVER_6_URL, icon: process.env.NEXT_PUBLIC_SERVER_6_ICON, theme: process.env.NEXT_PUBLIC_SERVER_6_THEME },
    { name: process.env.NEXT_PUBLIC_SERVER_7_NAME, url: process.env.NEXT_PUBLIC_SERVER_7_URL, icon: process.env.NEXT_PUBLIC_SERVER_7_ICON, theme: process.env.NEXT_PUBLIC_SERVER_7_THEME },
  ];

  serverConfigs.forEach(config => {
    if (config.name && config.url && config.name.trim() !== "" && config.url.trim() !== "") {
      servers.push({ name: config.name, url: config.url, icon: config.icon, theme: config.theme || "#4d148c" });
    }
  });

    if (servers.length === 0 && (process.env.NEXT_PUBLIC_SERVER_1_URL || process.env.ZORO_URI)) {
      servers.push({ 
        name: process.env.NEXT_PUBLIC_SERVER_1_NAME || 'Default', 
        url: process.env.NEXT_PUBLIC_SERVER_1_URL || process.env.ZORO_URI 
      });
    }
  
    cachedServers = servers;
    return servers;
  };

export const getRandomServer = () => {
  const servers = getServers();
  if (servers.length === 0) return { name: 'default', url: process.env.NEXT_PUBLIC_SERVER_1_URL || process.env.ZORO_URI };
  const randomIndex = Math.floor(Math.random() * servers.length);
  return servers[randomIndex];
};

export const getMyServerAlias = () => process.env.NEXT_PUBLIC_MY_SERVER_ALIAS || 'me';

const serverStats = new Map();
const STATS_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILURES = 3;
const COOLDOWN_MS = 30 * 1000;

function getServerStats(serverName) {
  if (!serverStats.has(serverName)) {
    serverStats.set(serverName, {
      requests: [],
      failures: 0,
      lastFailure: 0,
      avgResponseTime: 0,
      totalRequests: 0,
      successCount: 0,
    });
  }
  return serverStats.get(serverName);
}

function cleanOldStats(stats) {
  const now = Date.now();
  stats.requests = stats.requests.filter(r => now - r.timestamp < STATS_WINDOW_MS);
}

export function recordServerRequest(serverName, responseTime, success = true) {
  const stats = getServerStats(serverName);
  const now = Date.now();
  
  cleanOldStats(stats);
  
  stats.requests.push({ timestamp: now, responseTime, success });
  stats.totalRequests++;
  
  if (success) {
    stats.successCount++;
    stats.failures = Math.max(0, stats.failures - 1);
    
    const successfulRequests = stats.requests.filter(r => r.success);
    if (successfulRequests.length > 0) {
      stats.avgResponseTime = successfulRequests.reduce((sum, r) => sum + r.responseTime, 0) / successfulRequests.length;
    }
    } else {
      stats.failures++;
      stats.lastFailure = now;
    }
  }
  
  function calculateServerScore(serverName) {
    const stats = getServerStats(serverName);
    const now = Date.now();
    
    cleanOldStats(stats);
    
    if (stats.failures >= MAX_FAILURES && (now - stats.lastFailure) < COOLDOWN_MS) {
      return -1;
    }
  
  const recentRequests = stats.requests.length;
  const loadPenalty = recentRequests * 10;
  
  const responseTimePenalty = stats.avgResponseTime / 10;
  
  const failurePenalty = stats.failures * 50;
  
  const successRate = stats.totalRequests > 0 ? (stats.successCount / stats.totalRequests) : 1;
  const successBonus = successRate * 100;
  
  const score = 1000 - loadPenalty - responseTimePenalty - failurePenalty + successBonus;
  
  return Math.max(0, score);
}

export function getLoadBalancedServer() {
  const servers = getServers();
  
  if (servers.length === 0) {
    return { name: 'default', url: process.env.NEXT_PUBLIC_SERVER_1_URL || process.env.ZORO_URI };
  }
  
  if (servers.length === 1) {
    return servers[0];
  }
  
  // Calculate scores for all servers
  const candidates = servers.map(server => {
    const score = calculateServerScore(server.name);
    return { server, score };
  }).filter(c => c.score > 0);

  // If no good candidates, fall back to random
  if (candidates.length === 0) {
    const randomIndex = Math.floor(Math.random() * servers.length);
    return servers[randomIndex];
  }

  // Proper Load Balancing: Weighted Random Selection
  // This prevents always picking the first one when scores are equal
  // and gives better servers a higher probability of being chosen.
  const totalScore = candidates.reduce((sum, c) => sum + c.score, 0);
  let randomThreshold = Math.random() * totalScore;
  
  for (const candidate of candidates) {
    randomThreshold -= candidate.score;
    if (randomThreshold <= 0) {
      return candidate.server;
    }
  }
  
  return candidates[0].server;
}

export function getServerHealth() {
  const servers = getServers();
  return servers.map(server => {
    const stats = getServerStats(server.name);
    cleanOldStats(stats);
    return {
      name: server.name,
      url: server.url,
      recentRequests: stats.requests.length,
      avgResponseTime: Math.round(stats.avgResponseTime),
      failures: stats.failures,
      successRate: stats.totalRequests > 0 ? Math.round((stats.successCount / stats.totalRequests) * 100) : 100,
      score: Math.round(calculateServerScore(server.name)),
    };
  });
}
