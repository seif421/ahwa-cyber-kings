// =============================================================================
// 2:1 Isometric Projection, Grid/Screen Conversion & Depth Sorting Utilities
// =============================================================================

import { GRID_SIZE } from '@shared/gameConfig';
import type { GridBounds } from '@shared/types';

export const TILE_W = 84;
export const TILE_H = 42;
export const HALF_TILE_W = TILE_W / 2;
export const HALF_TILE_H = TILE_H / 2;
export const MAP_SIZE = GRID_SIZE;

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface GridPoint {
  gx: number;
  gy: number;
}

/**
 * Convert floating-point grid coordinates (gx, gy) into 2:1 isometric world coordinates.
 * Convention:
 * - Tile (i, j) has top vertex at (i, j), right at (i+1, j), bottom at (i+1, j+1), left at (i, j+1).
 * - Center of tile (i, j) is (i + 0.5, j + 0.5).
 */
export function gridToScreen(gx: number, gy: number): ScreenPoint {
  return {
    x: (gx - gy) * HALF_TILE_W,
    y: (gx + gy) * HALF_TILE_H,
  };
}

/**
 * Convert world coordinates (sx, sy) back to floating-point grid coordinates.
 */
export function screenToGrid(sx: number, sy: number): GridPoint {
  const gx = 0.5 * (sx / HALF_TILE_W + sy / HALF_TILE_H);
  const gy = 0.5 * (sy / HALF_TILE_H - sx / HALF_TILE_W);
  return { gx, gy };
}

/**
 * Convert world coordinates (sx, sy) to integer tile coordinates.
 */
export function screenToGridInt(sx: number, sy: number): GridPoint {
  const { gx, gy } = screenToGrid(sx, sy);
  return {
    gx: Math.floor(gx),
    gy: Math.floor(gy),
  };
}

/**
 * Compute the 4 diamond vertices [topX, topY, rightX, rightY, bottomX, bottomY, leftX, leftY]
 * for a footprint starting at (x, y) spanning (w, h) tiles.
 */
export function getFootprintDiamond(x: number, y: number, w = 1, h = 1): number[] {
  const top = gridToScreen(x, y);
  const right = gridToScreen(x + w, y);
  const bottom = gridToScreen(x + w, y + h);
  const left = gridToScreen(x, y + h);
  return [top.x, top.y, right.x, right.y, bottom.x, bottom.y, left.x, left.y];
}

/**
 * Center point in screen space of a (w x h) footprint starting at (x, y).
 */
export function getFootprintCenterScreen(x: number, y: number, w = 1, h = 1): ScreenPoint {
  return gridToScreen(x + w * 0.5, y + h * 0.5);
}

/**
 * Bottom anchor point in screen space for isometric sprites resting on a (w x h) footprint.
 */
export function getFootprintBottomScreen(x: number, y: number, w = 1, h = 1): ScreenPoint {
  return gridToScreen(x + w, y + h);
}

/**
 * Depth zIndex for a point entity (such as a character at floating grid position gx, gy).
 * Uses (gx + gy) scaled by 100 so entities sort smoothly around multi-tile stations.
 */
export function getIsoDepth(gx: number, gy: number): number {
  return Math.round((gx + gy) * 100);
}

/**
 * Depth zIndex for a rectangular (w x h) station placed at integer (x, y).
 * Using center sum (x + y + (w + h) * 0.5) guarantees tiles behind the footprint sort
 * underneath and tiles in front sort above for 1x1, 2x1, and 2x2 footprints.
 */
export function getStationDepth(x: number, y: number, w: number, h: number): number {
  return Math.round((x + y + (w + h) * 0.5) * 100);
}

/**
 * Check whether an integer tile (gx, gy) lies inside the isometric map.
 */
export function isInsideMap(gx: number, gy: number): boolean {
  return gx >= 0 && gx < MAP_SIZE && gy >= 0 && gy < MAP_SIZE;
}

/**
 * Check whether an integer tile (gx, gy) lies inside unlocked grid bounds.
 */
export function isInsideBounds(gx: number, gy: number, bounds: GridBounds): boolean {
  return gx >= bounds.minX && gx <= bounds.maxX && gy >= bounds.minY && gy <= bounds.maxY;
}

/**
 * Distance in grid tiles between two points.
 */
export function gridDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}
