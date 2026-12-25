// =============================================================================
// Lightweight A* Pathfinder for the Egyptian Ahwa & Cyber Café Grid
// =============================================================================

import { AHWA_ZONE_MAX_X, STATIONS_CONFIG } from '@shared/gameConfig';
import type { GridBounds, PlacedStation } from '@shared/types';
import { MAP_SIZE, type GridPoint } from './isoMath';

const TOTAL_CELLS = MAP_SIZE * MAP_SIZE;

// 4 cardinal + 4 diagonal neighbor offsets
const DIRS: ReadonlyArray<{ dx: number; dy: number; cost: number }> = [
  { dx: 1, dy: 0, cost: 10 },
  { dx: -1, dy: 0, cost: 10 },
  { dx: 0, dy: 1, cost: 10 },
  { dx: 0, dy: -1, cost: 10 },
  { dx: 1, dy: 1, cost: 14 },
  { dx: 1, dy: -1, cost: 14 },
  { dx: -1, dy: 1, cost: 14 },
  { dx: -1, dy: -1, cost: 14 },
];

export interface NavigationGrid {
  /** 1 = walkable, 0 = blocked */
  walkable: Uint8Array;
  bounds: GridBounds;
}

function idx(x: number, y: number): number {
  return y * MAP_SIZE + x;
}

/**
 * Build a fast walkability mask for the 16x16 grid.
 * Marks all tiles inside unlocked bounds (+ 1-tile entrance margin on bottom edge) as walkable,
 * then blocks all cells occupied by placed station footprints.
 */
export function buildNavigationGrid(
  stations: PlacedStation[],
  bounds: GridBounds,
): NavigationGrid {
  const walkable = new Uint8Array(TOTAL_CELLS);

  // Allow walking inside unlocked bounds + a narrow entrance apron along maxY + 1
  const maxWalkY = Math.min(MAP_SIZE - 1, bounds.maxY + 1);
  for (let y = bounds.minY; y <= maxWalkY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      walkable[idx(x, y)] = 1;
    }
  }

  // Block placed station footprints
  for (const st of stations) {
    const cfg = STATIONS_CONFIG[st.type];
    if (!cfg) continue;
    const { w, h } = cfg.footprint;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = st.x + dx;
        const ty = st.y + dy;
        if (tx >= 0 && tx < MAP_SIZE && ty >= 0 && ty < MAP_SIZE) {
          walkable[idx(tx, ty)] = 0;
        }
      }
    }
  }

  return { walkable, bounds };
}

export function isCellWalkable(nav: NavigationGrid, x: number, y: number): boolean {
  if (x < 0 || x >= MAP_SIZE || y < 0 || y >= MAP_SIZE) return false;
  return nav.walkable[idx(x, y)] === 1;
}

/**
 * Find the nearest walkable tile to (cx, cy) via expanding ring search.
 */
export function findNearestWalkable(
  nav: NavigationGrid,
  cx: number,
  cy: number,
  maxRadius = 6,
): GridPoint | null {
  const sx = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(cx)));
  const sy = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(cy)));

  if (isCellWalkable(nav, sx, sy)) {
    return { gx: sx, gy: sy };
  }

  for (let r = 1; r <= maxRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
        const nx = sx + dx;
        const ny = sy + dy;
        if (isCellWalkable(nav, nx, ny)) {
          return { gx: nx, gy: ny };
        }
      }
    }
  }

  return null;
}

/**
 * Return walkable interaction spots adjacent to a station footprint,
 * prioritizing front-facing tiles (bottom-left and bottom-right isometric edges)
 * so Egyptian staff & customers stand visibly in front of stations.
 */
export function getStationInteractionSpots(
  nav: NavigationGrid,
  station: PlacedStation,
): GridPoint[] {
  const cfg = STATIONS_CONFIG[station.type];
  if (!cfg) return [];
  const { w, h } = cfg.footprint;
  const front: GridPoint[] = [];
  const back: GridPoint[] = [];

  // Bottom-left front edge (y = station.y + h)
  for (let dx = 0; dx < w; dx++) {
    const gx = station.x + dx;
    const gy = station.y + h;
    if (isCellWalkable(nav, gx, gy)) front.push({ gx, gy });
  }
  // Bottom-right front edge (x = station.x + w)
  for (let dy = 0; dy < h; dy++) {
    const gx = station.x + w;
    const gy = station.y + dy;
    if (isCellWalkable(nav, gx, gy)) front.push({ gx, gy });
  }
  // Front corner
  if (isCellWalkable(nav, station.x + w, station.y + h)) {
    front.push({ gx: station.x + w, gy: station.y + h });
  }

  // Side/back edges as fallback
  for (let dx = 0; dx < w; dx++) {
    const gx = station.x + dx;
    const gy = station.y - 1;
    if (isCellWalkable(nav, gx, gy)) back.push({ gx, gy });
  }
  for (let dy = 0; dy < h; dy++) {
    const gx = station.x - 1;
    const gy = station.y + dy;
    if (isCellWalkable(nav, gx, gy)) back.push({ gx, gy });
  }

  return front.length > 0 ? front : back;
}

/**
 * Pick a random walkable tile inside the unlocked area (optionally biased to Ahwa or Cyber side).
 */
export function pickRandomWalkableTile(
  nav: NavigationGrid,
  preferZone?: 'ahwa' | 'cyber' | 'hq',
): GridPoint | null {
  const candidates: GridPoint[] = [];
  const fallback: GridPoint[] = [];
  const { minX, maxX, minY, maxY } = nav.bounds;

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (nav.walkable[idx(x, y)] !== 1) continue;
      fallback.push({ gx: x, gy: y });
      if (!preferZone || preferZone === 'hq') {
        candidates.push({ gx: x, gy: y });
      } else if (preferZone === 'ahwa' && x <= AHWA_ZONE_MAX_X) {
        candidates.push({ gx: x, gy: y });
      } else if (preferZone === 'cyber' && x > AHWA_ZONE_MAX_X) {
        candidates.push({ gx: x, gy: y });
      }
    }
  }

  const pool = candidates.length > 0 ? candidates : fallback;
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Pick a café entrance tile along the bottom front edge of the unlocked grid.
 */
export function pickEntranceTile(nav: NavigationGrid): GridPoint {
  const { minX, maxX, maxY } = nav.bounds;
  const entranceY = Math.min(MAP_SIZE - 1, maxY + 1);
  const candidates: GridPoint[] = [];

  for (let x = minX; x <= maxX; x++) {
    if (isCellWalkable(nav, x, entranceY)) {
      candidates.push({ gx: x, gy: entranceY });
    }
  }
  if (candidates.length > 0) {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }
  return (
    findNearestWalkable(nav, Math.floor((minX + maxX) / 2), maxY) ?? {
      gx: Math.floor((minX + maxX) / 2),
      gy: maxY,
    }
  );
}

/**
 * Fast A* search on the isometric grid with octile heuristic and corner-cutting prevention.
 * Returns tile coordinates from next step through goal (excluding start tile).
 */
export function findPath(
  nav: NavigationGrid,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
): GridPoint[] {
  const sx = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(startY)));
  let gx = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(goalX)));
  let gy = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(goalY)));

  if (sx === gx && sy === gy) return [];

  if (!isCellWalkable(nav, gx, gy)) {
    const nearest = findNearestWalkable(nav, gx, gy, 4);
    if (!nearest) return [];
    gx = nearest.gx;
    gy = nearest.gy;
    if (sx === gx && sy === gy) return [];
  }

  const startIdx = idx(sx, sy);
  const goalIdx = idx(gx, gy);

  const gScore = new Int32Array(TOTAL_CELLS).fill(1_000_000);
  const fScore = new Int32Array(TOTAL_CELLS).fill(1_000_000);
  const cameFrom = new Int16Array(TOTAL_CELLS).fill(-1);
  const closed = new Uint8Array(TOTAL_CELLS);
  const inOpen = new Uint8Array(TOTAL_CELLS);

  const heuristic = (x: number, y: number): number => {
    const dx = Math.abs(x - gx);
    const dy = Math.abs(y - gy);
    return 10 * (dx + dy) - 6 * Math.min(dx, dy);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(sx, sy);

  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let iterations = 0;
  const MAX_ITERATIONS = 640;

  while (openList.length > 0 && iterations < MAX_ITERATIONS) {
    iterations += 1;

    // Pop node with smallest fScore (openList on 16x16 is tiny, linear scan is ultra fast)
    let bestPos = 0;
    let bestF = fScore[openList[0]];
    for (let i = 1; i < openList.length; i++) {
      const f = fScore[openList[i]];
      if (f < bestF) {
        bestF = f;
        bestPos = i;
      }
    }

    const current = openList[bestPos];
    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;

    if (current === goalIdx) {
      return reconstructPath(cameFrom, goalIdx, startIdx);
    }

    closed[current] = 1;
    const cx = current % MAP_SIZE;
    const cy = Math.floor(current / MAP_SIZE);

    for (let d = 0; d < DIRS.length; d++) {
      const { dx, dy, cost } = DIRS[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= MAP_SIZE || ny < 0 || ny >= MAP_SIZE) continue;

      const nIdx = idx(nx, ny);
      if (closed[nIdx]) continue;
      if (nav.walkable[nIdx] !== 1) continue;

      // Prevent diagonal corner cutting through station corners
      if (dx !== 0 && dy !== 0) {
        if (nav.walkable[idx(cx + dx, cy)] !== 1 || nav.walkable[idx(cx, cy + dy)] !== 1) {
          continue;
        }
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + heuristic(nx, ny);
        if (!inOpen[nIdx]) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  return [];
}

function reconstructPath(cameFrom: Int16Array, goalIdx: number, startIdx: number): GridPoint[] {
  const path: GridPoint[] = [];
  let cur = goalIdx;
  let guard = 0;
  while (cur !== -1 && cur !== startIdx && guard < TOTAL_CELLS) {
    path.push({ gx: cur % MAP_SIZE, gy: Math.floor(cur / MAP_SIZE) });
    cur = cameFrom[cur];
    guard += 1;
  }
  path.reverse();
  return path;
}
