// =============================================================================
// AhwaCyberCanvas — PixiJS v8 2D Isometric Egyptian Ahwa & Cyber Café World
// 60 FPS mobile-friendly WebGL canvas with touch/mouse pan & zoom, dynamic
// sprite loading with stylized fallbacks, A* Egyptian staff/customers,
// object-pooled VFX, placement/move ghost previews, and interactive live events.
// =============================================================================

import React, { useEffect, useRef } from 'react';
import { Application, Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  AHWA_ZONE_MAX_X,
  STATIONS_CONFIG,
  getEffectiveUpgradeDurationSec,
  getStationLevelConfig,
  getUnlockedGridBounds,
  isGridPlacementValid,
  isVipActiveAt,
} from '@shared/gameConfig';
import type {
  CustomerOrderType,
  GameEventType,
  GridBounds,
  PlacedStation,
  PlayerProfile,
  StationType,
} from '@shared/types';
import { createCharacterVisual, createStationVisual, gameAssets } from './assetLoader';
import { CharacterManager } from './characterAgent';
import {
  HALF_TILE_H,
  HALF_TILE_W,
  MAP_SIZE,
  TILE_H,
  TILE_W,
  getFootprintCenterScreen,
  getFootprintDiamond,
  getStationDepth,
  gridToScreen,
  isInsideBounds,
  isInsideMap,
  screenToGridInt,
  type GridPoint,
} from './isoMath';
import { ParticleSystem } from './particles';
import { buildNavigationGrid, type NavigationGrid } from './pathfinding';

// -----------------------------------------------------------------------------
// Public Component Contract
// -----------------------------------------------------------------------------

export interface ActiveLiveEvent {
  type: GameEventType;
  expiresAt?: number;
  endsAt?: string;
  id?: string;
  titleAr: string;
  hintAr?: string;
  descriptionAr?: string;
  resolved?: boolean;
}

export interface ServedCustomerOrderPayload {
  orderType: CustomerOrderType;
  combo: number;
  worldX: number;
  worldY: number;
}

export interface AhwaCyberCanvasProps {
  player: PlayerProfile;
  stations: PlacedStation[];
  pendingCoins: number;
  placementMode: { stationType: StationType } | null;
  moveMode: { stationId: string } | null;
  activeEvent: ActiveLiveEvent | null;
  selectedStationId?: string | null;
  rushModeActive?: boolean;
  onSelectStation: (station: PlacedStation | null) => void;
  onPlaceAt: (gridX: number, gridY: number) => void;
  onMoveTo: (stationId: string, gridX: number, gridY: number) => void;
  onCollectCoins: () => void;
  onResolveEvent: () => void;
  onServeCustomerOrder?: (order: ServedCustomerOrderPayload) => void;
  fightActive?: boolean;
  onFightStarted?: () => void;
  onBreakFight?: () => void;
}

// -----------------------------------------------------------------------------
// Internal Render Node Types
// -----------------------------------------------------------------------------

interface StationNode {
  id: string;
  station: PlacedStation;
  root: Container;
  visualHolder: Container;
  selectRing: Graphics;
  scaffoldingGfx: Graphics;
  progressContainer: Container;
  progressFill: Graphics;
  timerText: Text;
  levelBadge: Container;
  visualHeight: number;
  usingSprite: boolean;
  renderedType: StationType;
  renderedLevel: number;
  renderedNeon: boolean;
}

interface CalloutHitZone {
  worldX: number;
  worldY: number;
  halfW: number;
  halfH: number;
}

const MIN_ZOOM = 0.36;
const MAX_ZOOM = 2.0;

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem < 10 ? '0' : ''}${rem}`;
}

function isStationUpgrading(st: PlacedStation, nowMs: number): boolean {
  if (st.status === 'building' || st.status === 'upgrading') return true;
  if (st.upgradeEndsAt) {
    const endMs = Date.parse(st.upgradeEndsAt);
    return Number.isFinite(endMs) && endMs > nowMs;
  }
  return false;
}

function getActiveEventType(ev: ActiveLiveEvent | null, nowMs: number): GameEventType | null {
  if (!ev || ev.resolved) return null;
  const endMs =
    typeof ev.expiresAt === 'number'
      ? ev.expiresAt
      : ev.endsAt
        ? Date.parse(ev.endsAt)
        : Number.POSITIVE_INFINITY;
  if (Number.isFinite(endMs) && endMs <= nowMs) return null;
  return ev.type;
}

function findEventTargetStation(
  stations: PlacedStation[],
  eventType: GameEventType,
): PlacedStation | null {
  const hq = stations.find((s) => s.type === 'cafe_hq') ?? stations[0] ?? null;
  if (eventType === 'power_cut') {
    return stations.find((s) => s.type === 'ac_generator' && s.status !== 'building') ?? hq;
  }
  if (eventType === 'match_rush') {
    return stations.find((s) => s.type === 'match_tv' && s.status !== 'building') ?? hq;
  }
  if (eventType === 'internet_drop') {
    return stations.find((s) => s.type === 'fiber_router' && s.status !== 'building') ?? hq;
  }
  return hq;
}

function findFirstValidPlacementTile(
  stations: PlacedStation[],
  type: StationType,
  bounds: GridBounds,
  ignoreStationId?: string,
): GridPoint {
  const cfg = STATIONS_CONFIG[type];
  const preferAhwa = cfg.zone === 'ahwa';
  const preferCyber = cfg.zone === 'cyber';

  const centerX = preferAhwa
    ? Math.max(bounds.minX, Math.min(AHWA_ZONE_MAX_X, Math.floor((bounds.minX + AHWA_ZONE_MAX_X) / 2)))
    : preferCyber
      ? Math.max(AHWA_ZONE_MAX_X + 1, Math.min(bounds.maxX, Math.floor((AHWA_ZONE_MAX_X + 1 + bounds.maxX) / 2)))
      : Math.floor((bounds.minX + bounds.maxX) / 2);
  const centerY = Math.floor((bounds.minY + bounds.maxY) / 2);

  let best: GridPoint | null = null;
  let bestDist = Infinity;

  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      if (isGridPlacementValid(stations, type, x, y, bounds, ignoreStationId).valid) {
        const d = Math.hypot(x - centerX, y - centerY);
        if (d < bestDist) {
          bestDist = d;
          best = { gx: x, gy: y };
        }
      }
    }
  }

  return best ?? { gx: centerX, gy: centerY };
}

// -----------------------------------------------------------------------------
// AhwaCyberCanvas React Component
// -----------------------------------------------------------------------------

export const AhwaCyberCanvas: React.FC<AhwaCyberCanvasProps> = (props) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef<AhwaCyberCanvasProps>(props);
  propsRef.current = props;

  // Imperative sync bridge so React prop updates immediately update Pixi world
  const syncWorldRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    syncWorldRef.current?.();
  }, [
    props.player,
    props.stations,
    props.pendingCoins,
    props.placementMode,
    props.moveMode,
    props.activeEvent,
    props.selectedStationId,
    props.fightActive,
  ]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let disposed = false;
    let initialized = false;
    const app = new Application();

    // Camera state (world container transform)
    const camera = {
      x: 0,
      y: 0,
      zoom: 1,
      initialized: false,
    };

    // Scene layers
    const skyStarsLayer = new Container();
    const world = new Container();
    const floorLayer = new Container();
    const fightFloorRingGfx = new Graphics();
    const ghostLayer = new Container();
    const entityLayer = new Container();
    entityLayer.sortableChildren = true;
    const calloutLayer = new Container();
    const screenEventLayer = new Container();

    // Sub-systems
    const particles = new ParticleSystem();
    const characters = new CharacterManager(entityLayer);
    const stationNodes = new Map<string, StationNode>();

    // Cached dynamic world state
    const defaultSpan = STATIONS_CONFIG.cafe_hq.levels[0].unlockedGridSpan ?? 16;
    let navGrid: NavigationGrid = buildNavigationGrid([], getUnlockedGridBounds(defaultSpan));
    let currentBounds: GridBounds = getUnlockedGridBounds(defaultSpan);
    let lastFloorSignature = '';
    let localSelectedStationId: string | null = propsRef.current.selectedStationId ?? null;
    let ghostTile: GridPoint | null = null;
    let ghostModeKey = '';
    let elapsed = 0;

    // Coin collect floating bubble over cafe_hq
    const coinBubble = new Container();
    const coinBubbleBg = new Graphics();
    const coinBubbleText = new Text({
      text: '',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 13.5,
        fontWeight: '800',
        fill: 0x451a03,
      },
    });
    coinBubbleText.anchor.set(0.5);
    coinBubble.addChild(coinBubbleBg, coinBubbleText);
    coinBubble.visible = false;
    calloutLayer.addChild(coinBubble);
    let coinHitZone: CalloutHitZone | null = null;

    // Live event world highlight + floating action callout
    const eventHighlightGfx = new Graphics();
    const eventBubble = new Container();
    const eventBubbleBg = new Graphics();
    const eventBubbleText = new Text({
      text: '',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 13.5,
        fontWeight: '800',
        fill: 0xffffff,
      },
    });
    eventBubbleText.anchor.set(0.5);
    eventBubble.addChild(eventBubbleBg, eventBubbleText);
    eventBubble.visible = false;
    calloutLayer.addChild(eventHighlightGfx, eventBubble);
    let eventHitZone: CalloutHitZone | null = null;

    // Customer Fight ("خناقة في القهوة! 🥊") floating tap-to-break action bubble
    const fightBubble = new Container();
    const fightBubbleBg = new Graphics();
    const fightBubbleTitle = new Text({
      text: '🛑 فض الخناقة!',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 15.5,
        fontWeight: '900',
        fill: 0xffffff,
        stroke: { color: 0x450a0a, width: 3 },
      },
    });
    fightBubbleTitle.anchor.set(0.5);
    fightBubbleTitle.position.set(0, -6);
    const fightBubbleSub = new Text({
      text: 'الشغل واقف — اضغط هنا',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 10.5,
        fontWeight: '800',
        fill: 0xfef08a,
      },
    });
    fightBubbleSub.anchor.set(0.5);
    fightBubbleSub.position.set(0, 12);
    fightBubble.addChild(fightBubbleBg, fightBubbleTitle, fightBubbleSub);
    fightBubble.visible = false;
    calloutLayer.addChild(fightBubble);
    let fightHitZone: CalloutHitZone | null = null;
    let prevEffectiveFightActive = false;

    // Screen-space blackout / stadium glow overlay
    const blackoutGfx = new Graphics();
    screenEventLayer.addChild(blackoutGfx);

    // Ghost preview graphics
    const ghostGridGfx = new Graphics();
    const ghostFootprintGfx = new Graphics();
    const ghostVisualHolder = new Container();
    ghostVisualHolder.alpha = 0.72;
    ghostLayer.addChild(ghostGridGfx, ghostFootprintGfx, ghostVisualHolder);
    let ghostRenderedStationKey = '';

    // Twinkling Cairo evening stars data
    const stars: Array<{ gfx: Graphics; phase: number; speed: number; baseAlpha: number }> = [];

    // -------------------------------------------------------------------------
    // Camera Helpers
    // -------------------------------------------------------------------------

    const getMinZoom = (width: number, height: number): number => {
      const hqStation = propsRef.current.stations.find((s) => s.type === 'cafe_hq');
      const hqLevel = hqStation?.level ?? propsRef.current.player.hqLevel ?? 1;
      const span = getStationLevelConfig('cafe_hq', hqLevel).unlockedGridSpan ?? 20;
      const bounds = getUnlockedGridBounds(span);
      const uTop = gridToScreen(bounds.minX, bounds.minY);
      const uRight = gridToScreen(bounds.maxX + 1, bounds.minY);
      const uBottom = gridToScreen(bounds.maxX + 1, bounds.maxY + 1);
      const uLeft = gridToScreen(bounds.minX, bounds.maxY + 1);
      const boxW = Math.max(1, uRight.x - uLeft.x + 80);
      const boxH = Math.max(1, uBottom.y - uTop.y + 140);
      const isNarrow = width < 640;
      const topInset = isNarrow ? 116 : 96;
      const bottomInset = isNarrow ? 88 : 80;
      const availW = Math.max(200, width - 16);
      const availH = Math.max(200, height - topInset - bottomInset);
      const fit = Math.min(availW / boxW, availH / boxH);
      return Math.max(0.22, Math.min(0.65, fit * 0.82));
    };

    const centerCameraOnCafe = (width: number, height: number) => {
      const hqStation = propsRef.current.stations.find((s) => s.type === 'cafe_hq');
      const hqLevel = hqStation?.level ?? propsRef.current.player.hqLevel ?? 1;
      const span = getStationLevelConfig('cafe_hq', hqLevel).unlockedGridSpan ?? 20;
      const bounds = getUnlockedGridBounds(span);
      const uTop = gridToScreen(bounds.minX, bounds.minY);
      const uRight = gridToScreen(bounds.maxX + 1, bounds.minY);
      const uBottom = gridToScreen(bounds.maxX + 1, bounds.maxY + 1);
      const uLeft = gridToScreen(bounds.minX, bounds.maxY + 1);

      const boxCenterX = (uLeft.x + uRight.x) * 0.5;
      const boxCenterY = (uTop.y + uBottom.y) * 0.5;
      const boxW = Math.max(1, uRight.x - uLeft.x + 80);
      const boxH = Math.max(1, uBottom.y - uTop.y + 140);

      const isNarrow = width < 640;
      const topInset = isNarrow ? 116 : 96;
      const bottomInset = isNarrow ? 88 : 80;
      const availW = Math.max(200, width - 16);
      const availH = Math.max(200, height - topInset - bottomInset);

      const fitZoom = Math.min(availW / boxW, availH / boxH);
      camera.zoom = Math.max(0.24, Math.min(1.25, fitZoom));
      camera.x = width * 0.5 - boxCenterX * camera.zoom;
      camera.y = topInset + availH * 0.5 - boxCenterY * camera.zoom;
      camera.initialized = true;
      clampCamera(width, height);
      applyCameraTransform();
    };

    const clampCamera = (width: number, height: number) => {
      const topPt = gridToScreen(0, 0);
      const rightPt = gridToScreen(MAP_SIZE, 0);
      const bottomPt = gridToScreen(MAP_SIZE, MAP_SIZE);
      const leftPt = gridToScreen(0, MAP_SIZE);

      const mapW = (rightPt.x - leftPt.x) * camera.zoom;
      const mapH = (bottomPt.y - topPt.y) * camera.zoom;
      const mapCenterX = (leftPt.x + rightPt.x) * 0.5;
      const mapCenterY = (topPt.y + bottomPt.y) * 0.5;

      const isNarrow = width < 640;
      const topInset = isNarrow ? 110 : 90;
      const bottomInset = isNarrow ? 82 : 76;
      const safeCenterY = topInset + Math.max(160, height - topInset - bottomInset) * 0.5;

      const maxPanX = Math.max(40, mapW * 0.48);
      const maxPanY = Math.max(40, mapH * 0.48);

      const centerX = width * 0.5 - mapCenterX * camera.zoom;
      const centerY = safeCenterY - mapCenterY * camera.zoom;

      camera.x = Math.max(centerX - maxPanX, Math.min(centerX + maxPanX, camera.x));
      camera.y = Math.max(centerY - maxPanY, Math.min(centerY + maxPanY, camera.y));
    };

    const applyCameraTransform = () => {
      world.position.set(camera.x, camera.y);
      world.scale.set(camera.zoom);
    };

    const clientToWorld = (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = app.canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      return {
        x: (sx - camera.x) / camera.zoom,
        y: (sy - camera.y) / camera.zoom,
      };
    };

    // -------------------------------------------------------------------------
    // Floor Builder (16x16 Ahwa Mosaic + Cyber Neon + Locked Padlocks)
    // -------------------------------------------------------------------------

    const waitingSeats: Array<{
      container: Container;
      baseY: number;
      occupied: boolean;
      phase: number;
    }> = [];
    let waitingSwapTimer = 0;

    const buildFloor = (bounds: GridBounds, neonTheme: boolean) => {
      floorLayer.removeChildren();

      // 1. 3D Elevated Cairo Block Slab beneath the isometric map
      const slabGfx = new Graphics();
      const top = gridToScreen(0, 0);
      const right = gridToScreen(MAP_SIZE, 0);
      const bottom = gridToScreen(MAP_SIZE, MAP_SIZE);
      const left = gridToScreen(0, MAP_SIZE);
      const thickness = 26;

      // Soft ambient drop shadow beneath slab
      slabGfx
        .poly([
          top.x,
          top.y + thickness + 10,
          right.x + 12,
          right.y + thickness + 12,
          bottom.x,
          bottom.y + thickness + 18,
          left.x - 12,
          left.y + thickness + 12,
        ])
        .fill({ color: 0x020617, alpha: 0.52 });

      // Left slab wall (warm sandstone curb)
      slabGfx
        .poly([left.x, left.y, bottom.x, bottom.y, bottom.x, bottom.y + thickness, left.x, left.y + thickness])
        .fill(0x5c3d24)
        .stroke({ width: 1.5, color: 0x8c6239 });

      // Right slab wall (modern dark concrete curb)
      slabGfx
        .poly([bottom.x, bottom.y, right.x, right.y, right.x, right.y + thickness, bottom.x, bottom.y + thickness])
        .fill(0x1e293b)
        .stroke({ width: 1.5, color: neonTheme ? 0x7c3aed : 0x475569 });

      floorLayer.addChild(slabGfx);

      // 2. Render realistic ceramic tiles (Ahwa) & polished slate tiles (Cyber)
      const tileGfx = new Graphics();
      const lockedOverlayGfx = new Graphics();

      for (let y = 0; y < MAP_SIZE; y++) {
        for (let x = 0; x < MAP_SIZE; x++) {
          const isAhwa = x <= AHWA_ZONE_MAX_X;
          const unlocked = isInsideBounds(x, y, bounds);
          const diamond = getFootprintDiamond(x, y, 1, 1);
          const checker = (x + y) % 2 === 0;

          // Realistic warm Egyptian ceramic/sandstone (Ahwa) vs sleek matte charcoal slate (Cyber)
          const fillColor = isAhwa
            ? checker
              ? 0xd6b48c
              : 0xc8a278
            : neonTheme
              ? checker
                ? 0x251d42
                : 0x1d1636
              : checker
                ? 0x243044
                : 0x1c2638;

          const groutColor = isAhwa
            ? 0x8d6748
            : neonTheme
              ? 0x4c1d95
              : 0x334155;

          tileGfx
            .poly(diamond)
            .fill({ color: fillColor, alpha: unlocked ? 1 : 0.55 })
            .stroke({
              width: 1,
              color: groutColor,
              alpha: unlocked ? (isAhwa ? 0.45 : 0.5) : 0.25,
            });

          // Subtle top-left ceramic/porcelain light reflection on unlocked tiles
          if (unlocked && checker) {
            const c = getFootprintCenterScreen(x, y, 1, 1);
            tileGfx
              .poly([c.x, c.y - 7, c.x + 14, c.y, c.x, c.y + 7, c.x - 14, c.y])
              .fill({
                color: isAhwa ? 0xfffbeb : 0x94a3b8,
                alpha: isAhwa ? 0.14 : 0.06,
              });
          }

          if (!unlocked) {
            lockedOverlayGfx.poly(diamond).fill({ color: 0x0f172a, alpha: 0.42 });
          }
        }
      }

      floorLayer.addChild(tileGfx);
      floorLayer.addChild(lockedOverlayGfx);

      // 3. Clean wood & brass threshold strip between Ahwa and Cyber
      const dividerGfx = new Graphics();
      const divStart = gridToScreen(AHWA_ZONE_MAX_X + 1, 0);
      const divEnd = gridToScreen(AHWA_ZONE_MAX_X + 1, MAP_SIZE);
      dividerGfx
        .moveTo(divStart.x, divStart.y)
        .lineTo(divEnd.x, divEnd.y)
        .stroke({ width: 5, color: 0x451a03, alpha: 0.7 });
      dividerGfx
        .moveTo(divStart.x, divStart.y)
        .lineTo(divEnd.x, divEnd.y)
        .stroke({ width: 2, color: 0xfde047, alpha: 0.78 });

      // 4. Classy Low Perimeter Fence (سور أنيق بدرابزين وأعمدة) around the unlocked area
      const uTop = gridToScreen(bounds.minX, bounds.minY);
      const uRight = gridToScreen(bounds.maxX + 1, bounds.minY);
      const uBottom = gridToScreen(bounds.maxX + 1, bounds.maxY + 1);
      const uLeft = gridToScreen(bounds.minX, bounds.maxY + 1);
      const midEntranceX = Math.floor((bounds.minX + bounds.maxX) / 2);
      const gateLeftPt = gridToScreen(midEntranceX, bounds.maxY + 1);
      const gateRightPt = gridToScreen(midEntranceX + 2, bounds.maxY + 1);

      const drawFenceSegment = (
        ax: number,
        ay: number,
        bx: number,
        by: number,
        baseColor: number,
        railColor: number,
        postCapColor: number,
      ) => {
        const curbH = 5;
        const railH = 14;
        // Low stone/wood curb
        dividerGfx
          .poly([ax, ay, bx, by, bx, by - curbH, ax, ay - curbH])
          .fill({ color: baseColor, alpha: 0.92 })
          .stroke({ width: 1, color: 0x0f172a, alpha: 0.55 });
        // Middle & top sleek rails
        dividerGfx
          .moveTo(ax, ay - 9.5)
          .lineTo(bx, by - 9.5)
          .stroke({ width: 1.5, color: railColor, alpha: 0.65 });
        dividerGfx
          .moveTo(ax, ay - railH)
          .lineTo(bx, by - railH)
          .stroke({ width: 2.2, color: railColor, alpha: 0.92 });
        // Evenly spaced vertical posts with gold/cyan caps
        const dist = Math.hypot(bx - ax, by - ay);
        const steps = Math.max(2, Math.round(dist / 34));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const px = ax + (bx - ax) * t;
          const py = ay + (by - ay) * t;
          dividerGfx
            .moveTo(px, py - curbH)
            .lineTo(px, py - railH - 2)
            .stroke({ width: 2.2, color: baseColor, alpha: 0.95 });
          dividerGfx.circle(px, py - railH - 2.5, 1.8).fill({ color: postCapColor, alpha: 0.95 });
        }
      };

      const cyberRail = neonTheme ? 0xe879f9 : 0x38bdf8;
      // Back-left (Ahwa) & Back-right (Cyber)
      drawFenceSegment(uTop.x, uTop.y, uLeft.x, uLeft.y, 0x5c3419, 0xd97706, 0xfde047);
      drawFenceSegment(uTop.x, uTop.y, uRight.x, uRight.y, 0x1e293b, cyberRail, 0x67e8f9);
      // Front-right (Cyber)
      drawFenceSegment(uRight.x, uRight.y, uBottom.x, uBottom.y, 0x1e293b, cyberRail, 0x67e8f9);
      // Front-left segments around gate
      drawFenceSegment(uLeft.x, uLeft.y, gateLeftPt.x, gateLeftPt.y, 0x5c3419, 0xd97706, 0xfde047);
      drawFenceSegment(gateRightPt.x, gateRightPt.y, uBottom.x, uBottom.y, 0x1e293b, cyberRail, 0x67e8f9);

      // 5. Refined Entrance Gate Archway (بوابة دخول أنيقة) + Welcome Rug
      const gateH = 38;
      // Pillar base plinths
      dividerGfx
        .roundRect(gateLeftPt.x - 8, gateLeftPt.y - 6, 16, 7, 2)
        .fill(0x451a03)
        .stroke({ width: 1, color: 0xf59e0b, alpha: 0.7 });
      dividerGfx
        .roundRect(gateRightPt.x - 8, gateRightPt.y - 6, 16, 7, 2)
        .fill(0x0f172a)
        .stroke({ width: 1, color: cyberRail, alpha: 0.7 });
      // Main columns
      dividerGfx
        .roundRect(gateLeftPt.x - 5.5, gateLeftPt.y - gateH, 11, gateH - 5, 2.5)
        .fill(0x78350f)
        .stroke({ width: 1.5, color: 0xfbbf24 });
      dividerGfx
        .roundRect(gateRightPt.x - 5.5, gateRightPt.y - gateH, 11, gateH - 5, 2.5)
        .fill(0x1e293b)
        .stroke({ width: 1.5, color: cyberRail });
      // Column capitals
      dividerGfx
        .roundRect(gateLeftPt.x - 7.5, gateLeftPt.y - gateH - 3, 15, 5, 2)
        .fill(0xb45309)
        .stroke({ width: 1, color: 0xfde047 });
      dividerGfx
        .roundRect(gateRightPt.x - 7.5, gateRightPt.y - gateH - 3, 15, 5, 2)
        .fill(0x334155)
        .stroke({ width: 1, color: cyberRail });
      // Sleek arched signboard fascia between the two pillars
      dividerGfx
        .poly([
          gateLeftPt.x - 2, gateLeftPt.y - gateH + 2,
          gateRightPt.x + 2, gateRightPt.y - gateH + 2,
          gateRightPt.x + 2, gateRightPt.y - gateH - 10,
          gateLeftPt.x - 2, gateLeftPt.y - gateH - 10,
        ])
        .fill({ color: 0x0f172a, alpha: 0.96 })
        .stroke({ width: 2, color: 0xfbbf24, alpha: 0.95 });
      // Inner subtle neon accent line on the signboard
      dividerGfx
        .moveTo(gateLeftPt.x + 4, gateLeftPt.y - gateH - 4)
        .lineTo(gateRightPt.x - 4, gateRightPt.y - gateH - 4)
        .stroke({ width: 2, color: cyberRail, alpha: 0.85 });
      // Neat warm & cyber lantern globes on top of pillars
      dividerGfx.circle(gateLeftPt.x, gateLeftPt.y - gateH - 7, 5).fill({ color: 0xfef08a, alpha: 0.25 });
      dividerGfx.circle(gateLeftPt.x, gateLeftPt.y - gateH - 7, 3).fill(0xfef08a);
      dividerGfx.circle(gateRightPt.x, gateRightPt.y - gateH - 7, 5).fill({ color: cyberRail, alpha: 0.25 });
      dividerGfx.circle(gateRightPt.x, gateRightPt.y - gateH - 7, 3).fill(0x67e8f9);

      const entranceY = Math.min(MAP_SIZE - 1, bounds.maxY + 1);
      if (entranceY < MAP_SIZE) {
        const matDiamond = getFootprintDiamond(midEntranceX, entranceY, 2, 1);
        dividerGfx
          .poly(matDiamond)
          .fill({ color: 0x991b1b, alpha: 0.78 })
          .stroke({ width: 2, color: 0xfbbf24, alpha: 0.9 });
      }

      // 6. Subtle padlock icons on locked outer border regions (only when map isn't fully unlocked)
      if (bounds.minX > 0 || bounds.maxX < MAP_SIZE - 1) {
        const lockSamples: GridPoint[] = [
          { gx: Math.max(0, bounds.minX - 2), gy: Math.floor(MAP_SIZE / 2) },
          { gx: Math.min(MAP_SIZE - 1, bounds.maxX + 2), gy: Math.floor(MAP_SIZE / 2) },
          { gx: Math.floor(MAP_SIZE / 2), gy: Math.max(0, bounds.minY - 2) },
          { gx: Math.floor(MAP_SIZE / 2), gy: Math.min(MAP_SIZE - 1, bounds.maxY + 2) },
        ];
        for (const pt of lockSamples) {
          if (isInsideBounds(pt.gx, pt.gy, bounds)) continue;
          const pos = getFootprintCenterScreen(pt.gx, pt.gy, 1, 1);
          // Padlock shackle + body
          dividerGfx
            .moveTo(pos.x - 5, pos.y - 5)
            .arc(pos.x, pos.y - 5, 5, Math.PI, 0)
            .stroke({ width: 2, color: 0x94a3b8, alpha: 0.7 });
          dividerGfx
            .roundRect(pos.x - 7, pos.y - 5, 14, 11, 2.5)
            .fill({ color: 0x1e293b, alpha: 0.85 })
            .stroke({ width: 1.5, color: 0x94a3b8, alpha: 0.75 });
          dividerGfx.circle(pos.x, pos.y, 1.8).fill(0xfbbf24);
        }
      }

      floorLayer.addChild(dividerGfx);

      // 7. Zone Arabic Signage Labels centered above each unlocked zone
      const ahwaCenterX = (bounds.minX + AHWA_ZONE_MAX_X + 1) * 0.5;
      const cyberCenterX = (AHWA_ZONE_MAX_X + 1 + bounds.maxX + 1) * 0.5;
      const labelY = Math.max(0.25, bounds.minY - 0.65);

      const ahwaLabelPos = gridToScreen(ahwaCenterX, labelY);
      const ahwaSign = createZonePill('☕ منطقة القهوة', 0xd97706, 0xfffbeb);
      ahwaSign.position.set(ahwaLabelPos.x, ahwaLabelPos.y - 12);
      floorLayer.addChild(ahwaSign);

      const cyberLabelPos = gridToScreen(cyberCenterX, labelY);
      const cyberSign = createZonePill(
        '⚡ منطقة السايبر',
        neonTheme ? 0xc026d3 : 0x0891b2,
        0xecfeff,
      );
      cyberSign.position.set(cyberLabelPos.x, cyberLabelPos.y - 12);
      floorLayer.addChild(cyberSign);

      // 8. Waiting Lounge Chairs & Animated Rotating Sitting Customers OUTSIDE the entrance gate
      waitingSeats.length = 0;
      const waitY = Math.min(MAP_SIZE - 1, bounds.maxY + 2);
      if (waitY < MAP_SIZE) {
        const seatXs = [
          midEntranceX - 4,
          midEntranceX - 3,
          midEntranceX - 2,
          midEntranceX - 1,
          midEntranceX + 2,
          midEntranceX + 3,
          midEntranceX + 4,
          midEntranceX + 5,
        ].filter((gx) => gx >= 1 && gx < MAP_SIZE - 1);

        const ahwaChairAsset = gameAssets.getAsset('chair_ahwa');
        const cyberChairAsset = gameAssets.getAsset('chair_cyber');
        const ahwaSeatChars: Array<'char_customer_ahwa' | 'char_sayed' | 'char_hanafy'> = [
          'char_customer_ahwa',
          'char_sayed',
          'char_customer_ahwa',
          'char_hanafy',
        ];
        const cyberSeatChars: Array<'char_customer_gamer' | 'char_mido' | 'char_tamer'> = [
          'char_customer_gamer',
          'char_mido',
          'char_customer_gamer',
          'char_tamer',
        ];

        const chairGfx = new Graphics();
        seatXs.forEach((gx, idx) => {
          const isAhwaChair = gx <= AHWA_ZONE_MAX_X;
          const pos = getFootprintCenterScreen(gx, waitY, 1, 1);
          const chairAsset = isAhwaChair ? ahwaChairAsset : cyberChairAsset;

          if (chairAsset) {
            const chairSprite = new Sprite(chairAsset.texture);
            chairSprite.anchor.set(chairAsset.entry.anchorX, chairAsset.entry.anchorY);
            chairSprite.position.set(pos.x, pos.y + 4);
            chairSprite.width = 34;
            chairSprite.height = 34;
            floorLayer.addChild(chairSprite);
          } else {
            const seatColor = isAhwaChair ? 0x92400e : 0x1e293b;
            const trimColor = isAhwaChair ? 0xf59e0b : neonTheme ? 0xe879f9 : 0x22d3ee;
            chairGfx
              .roundRect(pos.x - 9, pos.y - 5, 18, 9, 3)
              .fill(seatColor)
              .stroke({ width: 1.2, color: trimColor, alpha: 0.7 });
          }

          // Seated animated customer visual (seated directly on the chair cushion)
          const seatContainer = new Container();
          seatContainer.position.set(pos.x, pos.y + 6);
          const charKey = isAhwaChair
            ? ahwaSeatChars[idx % ahwaSeatChars.length]
            : cyberSeatChars[idx % cyberSeatChars.length];
          const { container: charVis } = createCharacterVisual(charKey);
          charVis.scale.set(0.72, 0.65);
          seatContainer.addChild(charVis);
          floorLayer.addChild(seatContainer);

          waitingSeats.push({
            container: seatContainer,
            baseY: pos.y + 6,
            occupied: idx % 2 === 0,
            phase: idx * 0.9,
          });
        });
        floorLayer.addChild(chairGfx);
      }
    };

    const createZonePill = (labelText: string, borderColor: number, textColor: number): Container => {
      const c = new Container();
      const txt = new Text({
        text: labelText,
        resolution: 2,
        style: {
          fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
          fontSize: 13,
          fontWeight: '800',
          fill: textColor,
        },
      });
      txt.anchor.set(0.5);
      const bg = new Graphics();
      const w = txt.width + 20;
      const h = 26;
      bg.roundRect(-w / 2, -h / 2, w, h, 13)
        .fill({ color: 0x0f172a, alpha: 0.86 })
        .stroke({ width: 1.8, color: borderColor, alpha: 0.92 });
      c.addChild(bg, txt);
      return c;
    };

    // -------------------------------------------------------------------------
    // Station Nodes Reconciliation
    // -------------------------------------------------------------------------

    const createStationNode = (station: PlacedStation, neonTheme: boolean): StationNode => {
      const root = new Container();
      const selectRing = new Graphics();
      const visualHolder = new Container();
      const scaffoldingGfx = new Graphics();

      // Upgrade progress bar + live countdown
      const progressContainer = new Container();
      const progressBg = new Graphics();
      progressBg
        .roundRect(-34, -6, 68, 12, 6)
        .fill({ color: 0x0f172a, alpha: 0.9 })
        .stroke({ width: 1.2, color: 0xf59e0b });
      const progressFill = new Graphics();
      const timerText = new Text({
        text: '',
        style: {
          fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
          fontSize: 10,
          fontWeight: '800',
          fill: 0xfef08a,
          stroke: { color: 0x0f172a, width: 2.5 },
        },
      });
      timerText.anchor.set(0.5);
      timerText.position.set(0, -14);
      progressContainer.addChild(progressBg, progressFill, timerText);
      progressContainer.visible = false;

      // Crisp Lv.X badge
      const levelBadge = new Container();

      root.addChild(selectRing, visualHolder, scaffoldingGfx, levelBadge, progressContainer);

      const node: StationNode = {
        id: station.id,
        station,
        root,
        visualHolder,
        selectRing,
        scaffoldingGfx,
        progressContainer,
        progressFill,
        timerText,
        levelBadge,
        visualHeight: 74,
        usingSprite: false,
        renderedType: station.type,
        renderedLevel: station.level,
        renderedNeon: neonTheme,
      };

      rebuildStationVisual(node, neonTheme);
      updateStationNodePosition(node);
      return node;
    };

    const rebuildStationVisual = (node: StationNode, neonTheme: boolean) => {
      node.visualHolder.removeChildren();
      const res = createStationVisual(node.station.type, node.station.level, neonTheme);
      node.visualHolder.addChild(res.container);
      node.visualHeight = res.visualHeight;
      node.usingSprite = res.usingSprite;
      node.renderedType = node.station.type;
      node.renderedLevel = node.station.level;
      node.renderedNeon = neonTheme;

      // Rebuild level pill
      node.levelBadge.removeChildren();
      const cfg = STATIONS_CONFIG[node.station.type];
      const badgeColor =
        node.station.type === 'cafe_hq'
          ? 0xf59e0b
          : cfg.zone === 'ahwa'
            ? 0xd97706
            : neonTheme
              ? 0xd946ef
              : 0x06b6d4;
      const lvlTxt = new Text({
        text: `Lv.${node.station.level}`,
        style: {
          fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
          fontSize: 9.5,
          fontWeight: '800',
          fill: 0xffffff,
        },
      });
      lvlTxt.anchor.set(0.5);
      const bw = Math.max(30, lvlTxt.width + 10);
      const bh = 16;
      const bg = new Graphics();
      bg.roundRect(-bw / 2, -bh / 2, bw, bh, 8)
        .fill({ color: 0x0f172a, alpha: 0.88 })
        .stroke({ width: 1.5, color: badgeColor });
      node.levelBadge.addChild(bg, lvlTxt);
      node.levelBadge.position.set(
        (cfg.footprint.w + cfg.footprint.h) * 14,
        (cfg.footprint.w + cfg.footprint.h) * 5,
      );

      // Position progress bar above building roof
      node.progressContainer.position.set(0, -node.visualHeight * 0.72);
    };

    const updateStationNodePosition = (node: StationNode) => {
      const cfg = STATIONS_CONFIG[node.station.type];
      const center = getFootprintCenterScreen(
        node.station.x,
        node.station.y,
        cfg.footprint.w,
        cfg.footprint.h,
      );
      node.root.position.set(center.x, center.y);
      node.root.zIndex = getStationDepth(
        node.station.x,
        node.station.y,
        cfg.footprint.w,
        cfg.footprint.h,
      );
    };

    // -------------------------------------------------------------------------
    // Ghost Preview (Placement / Move Mode)
    // -------------------------------------------------------------------------

    const refreshGhostPreview = () => {
      const { placementMode, moveMode, stations, player } = propsRef.current;
      ghostGridGfx.clear();
      ghostFootprintGfx.clear();

      let activeType: StationType | null = null;
      let ignoreId: string | undefined;

      if (placementMode) {
        activeType = placementMode.stationType;
      } else if (moveMode) {
        const moving = stations.find((s) => s.id === moveMode.stationId);
        if (moving) {
          activeType = moving.type;
          ignoreId = moving.id;
        }
      }

      if (!activeType) {
        ghostLayer.visible = false;
        ghostTile = null;
        ghostModeKey = '';
        return;
      }

      ghostLayer.visible = true;
      const modeKey = placementMode ? `place:${placementMode.stationType}` : `move:${moveMode?.stationId}`;
      if (modeKey !== ghostModeKey || !ghostTile) {
        ghostModeKey = modeKey;
        ghostTile = findFirstValidPlacementTile(stations, activeType, currentBounds, ignoreId);
      }

      // Draw crisp tile guidelines across unlocked area
      for (let y = currentBounds.minY; y <= currentBounds.maxY; y++) {
        for (let x = currentBounds.minX; x <= currentBounds.maxX; x++) {
          const diamond = getFootprintDiamond(x, y, 1, 1);
          ghostGridGfx.poly(diamond).stroke({ width: 1, color: 0xffffff, alpha: 0.18 });
        }
      }

      const cfg = STATIONS_CONFIG[activeType];
      const validation = isGridPlacementValid(
        stations,
        activeType,
        ghostTile.gx,
        ghostTile.gy,
        currentBounds,
        ignoreId,
      );
      const fillCol = validation.valid ? 0x22c55e : 0xef4444;
      const strokeCol = validation.valid ? 0x86efac : 0xfca5a5;

      // Highlight each tile of the ghost footprint
      for (let dy = 0; dy < cfg.footprint.h; dy++) {
        for (let dx = 0; dx < cfg.footprint.w; dx++) {
          const tx = ghostTile.gx + dx;
          const ty = ghostTile.gy + dy;
          if (!isInsideMap(tx, ty)) continue;
          const tileDiamond = getFootprintDiamond(tx, ty, 1, 1);
          ghostFootprintGfx
            .poly(tileDiamond)
            .fill({ color: fillCol, alpha: 0.42 })
            .stroke({ width: 2.2, color: strokeCol, alpha: 0.95 });
        }
      }

      // Render translucent station preview sprite/graphic
      const visualKey = `${activeType}:${player.neonThemeUnlocked ? '1' : '0'}:${gameAssets.hasTexture(cfg.spriteKey) ? 's' : 'p'}`;
      if (ghostRenderedStationKey !== visualKey) {
        ghostVisualHolder.removeChildren();
        const preview = createStationVisual(activeType, 1, player.neonThemeUnlocked);
        ghostVisualHolder.addChild(preview.container);
        ghostRenderedStationKey = visualKey;
      }

      const center = getFootprintCenterScreen(
        ghostTile.gx,
        ghostTile.gy,
        cfg.footprint.w,
        cfg.footprint.h,
      );
      ghostVisualHolder.position.set(center.x, center.y);
      ghostVisualHolder.tint = validation.valid ? 0xdcfce7 : 0xfecaca;
    };

    // -------------------------------------------------------------------------
    // Full World State Sync (called when React props or loaded assets change)
    // -------------------------------------------------------------------------

    const syncFightFromProps = (nowMs: number) => {
      const { fightActive, activeEvent } = propsRef.current;
      const eventType = getActiveEventType(activeEvent, nowMs);
      const effectiveFightActive = Boolean(fightActive) || eventType === 'customer_fight';

      if (effectiveFightActive && !prevEffectiveFightActive) {
        if (!characters.isFightActive()) {
          const started = characters.startFight(navGrid, particles);
          if (started) {
            prevEffectiveFightActive = true;
          }
        } else {
          prevEffectiveFightActive = true;
        }
      } else if (!effectiveFightActive && prevEffectiveFightActive) {
        if (characters.isFightActive()) {
          characters.breakFight(navGrid, particles);
        }
        prevEffectiveFightActive = false;
      }
    };

    const syncWorldFromProps = () => {
      if (disposed || !initialized) return;
      const { player, stations, activeEvent, selectedStationId } = propsRef.current;

      if (selectedStationId !== undefined) {
        localSelectedStationId = selectedStationId;
      }

      const hqStation = stations.find((s) => s.type === 'cafe_hq');
      const hqLevel = hqStation?.level ?? player.hqLevel ?? 1;
      const unlockedSpan = getStationLevelConfig('cafe_hq', hqLevel).unlockedGridSpan ?? 16;
      currentBounds = getUnlockedGridBounds(unlockedSpan);
      navGrid = buildNavigationGrid(stations, currentBounds);

      // Rebuild floor only if bounds, neon theme, or floor textures changed
      const floorSig = `${currentBounds.minX}-${currentBounds.maxX}-${player.neonThemeUnlocked ? 1 : 0}-${gameAssets.hasTexture('floor_ahwa') ? 1 : 0}-${gameAssets.hasTexture('floor_cyber') ? 1 : 0}`;
      if (floorSig !== lastFloorSignature) {
        lastFloorSignature = floorSig;
        buildFloor(currentBounds, player.neonThemeUnlocked);
      }

      // Sync placed stations
      const liveIds = new Set<string>();
      for (const st of stations) {
        liveIds.add(st.id);
        const existing = stationNodes.get(st.id);
        if (!existing) {
          const node = createStationNode(st, player.neonThemeUnlocked);
          stationNodes.set(st.id, node);
          entityLayer.addChild(node.root);
        } else {
          existing.station = st;
          updateStationNodePosition(existing);
          const hasSpriteNow = gameAssets.hasTexture(STATIONS_CONFIG[st.type].spriteKey);
          if (
            existing.renderedType !== st.type ||
            existing.renderedLevel !== st.level ||
            existing.renderedNeon !== player.neonThemeUnlocked ||
            (!existing.usingSprite && hasSpriteNow)
          ) {
            rebuildStationVisual(existing, player.neonThemeUnlocked);
          }
        }
      }

      for (const [id, node] of stationNodes.entries()) {
        if (!liveIds.has(id)) {
          entityLayer.removeChild(node.root);
          node.root.destroy({ children: true });
          stationNodes.delete(id);
        }
      }

      // Sync Egyptian Staff & Customers
      const eventType = getActiveEventType(activeEvent, Date.now());
      characters.syncRoster(hqLevel, stations, navGrid, eventType);

      // Sync external fightActive prop / server customer_fight event into the map
      syncFightFromProps(Date.now());

      // Refresh placement/move ghost preview
      refreshGhostPreview();
    };

    syncWorldRef.current = syncWorldFromProps;

    // -------------------------------------------------------------------------
    // Per-Frame Animation Update (60 FPS)
    // -------------------------------------------------------------------------

    const updateFrame = (dt: number) => {
      elapsed += dt;
      const nowMs = Date.now();
      const { player, stations, pendingCoins, activeEvent, moveMode } = propsRef.current;
      const isVip = isVipActiveAt(player.vipUntil, nowMs);
      const activeEventType = getActiveEventType(activeEvent, nowMs);
      const isServerFightEvent = activeEventType === 'customer_fight';

      // Keep external fightActive prop / customer_fight event synced with map fighters
      syncFightFromProps(nowMs);

      // 1. Twinkle Cairo evening stars
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        s.gfx.alpha = s.baseAlpha * (0.55 + 0.45 * Math.sin(elapsed * s.speed + s.phase));
      }

      // 2. Update Stations (selection ring, construction scaffolding, live countdown bars)
      for (const node of stationNodes.values()) {
        const st = node.station;
        const cfg = STATIONS_CONFIG[st.type];
        const isSelected = localSelectedStationId === st.id;
        const isBeingMoved = moveMode?.stationId === st.id;
        node.root.alpha = isBeingMoved ? 0.42 : 1;

        // Selection ring
        node.selectRing.clear();
        if (isSelected) {
          const pulse = 0.65 + 0.35 * Math.sin(elapsed * 5);
          const { w, h } = cfg.footprint;
          const localTop = gridToScreen(-w * 0.5, -h * 0.5);
          const localRight = gridToScreen(w * 0.5, -h * 0.5);
          const localBottom = gridToScreen(w * 0.5, h * 0.5);
          const localLeft = gridToScreen(-w * 0.5, h * 0.5);
          node.selectRing
            .poly([
              localTop.x,
              localTop.y,
              localRight.x,
              localRight.y,
              localBottom.x,
              localBottom.y,
              localLeft.x,
              localLeft.y,
            ])
            .fill({ color: 0xfacc15, alpha: 0.16 * pulse })
            .stroke({ width: 3, color: 0xfde047, alpha: 0.9 * pulse });
        }

        // Animated construction scaffolding & live upgrade progress bar
        const upgrading = isStationUpgrading(st, nowMs);
        node.scaffoldingGfx.clear();
        if (upgrading) {
          const pulse = 0.5 + 0.5 * Math.sin(elapsed * 6);
          const { w, h } = cfg.footprint;
          const top = gridToScreen(-w * 0.5, -h * 0.5);
          const right = gridToScreen(w * 0.5, -h * 0.5);
          const bottom = gridToScreen(w * 0.5, h * 0.5);
          const left = gridToScreen(-w * 0.5, h * 0.5);

          // Caution amber perimeter
          node.scaffoldingGfx
            .poly([top.x, top.y, right.x, right.y, bottom.x, bottom.y, left.x, left.y])
            .stroke({ width: 2.5, color: 0xf59e0b, alpha: 0.7 + pulse * 0.3 });

          // Scaffolding corner poles & crossbeam
          const poleH = 42;
          const poles = [left, right, bottom];
          for (const p of poles) {
            node.scaffoldingGfx
              .moveTo(p.x, p.y)
              .lineTo(p.x, p.y - poleH)
              .stroke({ width: 2.5, color: 0xd97706, alpha: 0.9 });
          }
          node.scaffoldingGfx
            .moveTo(left.x, left.y - poleH * 0.65)
            .lineTo(bottom.x, bottom.y - poleH * 0.65)
            .lineTo(right.x, right.y - poleH * 0.65)
            .stroke({ width: 2, color: 0xfbbf24, alpha: 0.85 });

          // Progress bar fill + live countdown text
          const endMs = st.upgradeEndsAt ? Date.parse(st.upgradeEndsAt) : nowMs;
          const remainingSec = Math.max(0, (endMs - nowMs) / 1000);
          const totalSec = Math.max(
            1,
            getEffectiveUpgradeDurationSec(st.type, st.targetLevel, isVip),
          );
          const pct = Math.max(0.05, Math.min(1, 1 - remainingSec / totalSec));

          node.progressFill.clear();
          node.progressFill.roundRect(-32, -4, 64 * pct, 8, 4).fill(0x22c55e);
          node.timerText.text = remainingSec > 0 ? `🔨 ${formatCountdown(remainingSec)}` : '✅ جاهز!';
          node.progressContainer.visible = true;
        } else {
          node.progressContainer.visible = false;
        }
      }

      // 3. Pulsing Golden Coin Bubble above cafe_hq when pendingCoins > 0
      const hqNode = Array.from(stationNodes.values()).find((n) => n.station.type === 'cafe_hq');
      if (hqNode && pendingCoins > 0) {
        const bob = Math.sin(elapsed * 4.2) * 5;
        const bx = hqNode.root.position.x;
        const by = hqNode.root.position.y - hqNode.visualHeight - 16 + bob;
        const label = `🪙 +${Math.floor(pendingCoins).toLocaleString('en-US')} جنيه`;
        if (coinBubbleText.text !== label) {
          coinBubbleText.text = label;
        }
        const bw = Math.max(88, coinBubbleText.width + 22);
        const bh = 28;
        const pulse = 1 + Math.sin(elapsed * 5.2) * 0.045;

        coinBubbleBg.clear();
        coinBubbleBg
          .roundRect(-bw / 2 - 3, -bh / 2 - 3, bw + 6, bh + 6, 16)
          .fill({ color: 0xfef08a, alpha: 0.25 });
        coinBubbleBg
          .roundRect(-bw / 2, -bh / 2, bw, bh, 14)
          .fill(0xfacc15)
          .stroke({ width: 2.2, color: 0x92400e });
        coinBubbleBg.poly([-6, bh / 2 - 1, 6, bh / 2 - 1, 0, bh / 2 + 7]).fill(0xfacc15);

        coinBubble.position.set(bx, by);
        coinBubble.scale.set(pulse);
        coinBubble.visible = true;
        coinHitZone = { worldX: bx, worldY: by, halfW: bw * 0.6, halfH: bh * 0.8 };
      } else {
        coinBubble.visible = false;
        coinHitZone = null;
      }

      // 4. Live Interactive Events (power_cut / match_rush / internet_drop / vip_visit)
      //    Note: customer_fight is rendered directly over the fighting pair in section 5.5!
      eventHighlightGfx.clear();
      blackoutGfx.clear();

      if (activeEventType && activeEvent && !isServerFightEvent) {
        const targetStation = findEventTargetStation(stations, activeEventType);
        const targetNode = targetStation ? stationNodes.get(targetStation.id) : null;

        if (activeEventType === 'power_cut') {
          // Flickering dark blackout overlay across canvas
          const flicker = 0.42 + 0.1 * Math.sin(elapsed * 14) + 0.05 * Math.sin(elapsed * 29);
          blackoutGfx.rect(0, 0, app.screen.width, app.screen.height).fill({
            color: 0x020617,
            alpha: flicker,
          });
        } else if (activeEventType === 'match_rush') {
          // Subtle festive emerald stadium shimmer around edges
          const pulse = 0.07 + 0.04 * Math.sin(elapsed * 5);
          blackoutGfx.rect(0, 0, app.screen.width, app.screen.height).fill({
            color: 0x16a34a,
            alpha: pulse,
          });
        }

        if (targetNode && targetStation) {
          const cfg = STATIONS_CONFIG[targetStation.type];
          const cx = targetNode.root.position.x;
          const cy = targetNode.root.position.y;
          const pulse = 0.55 + 0.45 * Math.sin(elapsed * 7);

          const haloColor =
            activeEventType === 'power_cut'
              ? 0xfacc15
              : activeEventType === 'match_rush'
                ? 0x22c55e
                : activeEventType === 'internet_drop'
                  ? 0x06b6d4
                  : 0xf59e0b;

          const rx = (cfg.footprint.w + cfg.footprint.h) * 30 * (0.94 + pulse * 0.12);
          const ry = rx * 0.52;
          eventHighlightGfx
            .ellipse(cx, cy + 4, rx, ry)
            .fill({ color: haloColor, alpha: 0.22 + pulse * 0.16 })
            .stroke({ width: 3.2, color: haloColor, alpha: 0.95 });

          // Match rush celebratory vertical spotlight cone
          if (activeEventType === 'match_rush') {
            eventHighlightGfx
              .poly([cx - 18, cy - 190, cx + 18, cy - 190, cx + rx * 0.85, cy + 8, cx - rx * 0.85, cy + 8])
              .fill({ color: 0xfde047, alpha: 0.1 + pulse * 0.08 });
          }

          // Interactive callout badge above target station
          const calloutLabel =
            activeEventType === 'power_cut'
              ? '⚡ اضغط لتشغيل المولد!'
              : activeEventType === 'match_rush'
                ? '⚽ اضغط لمكافأة الماتش!'
                : activeEventType === 'internet_drop'
                  ? '📶 اضغط لريستارت الراوتر!'
                  : `⭐ ${activeEvent.titleAr}`;

          if (eventBubbleText.text !== calloutLabel) {
            eventBubbleText.text = calloutLabel;
          }

          const bob = Math.sin(elapsed * 6) * 5;
          const bx = cx;
          const by = cy - targetNode.visualHeight - (coinBubble.visible && targetStation.type === 'cafe_hq' ? 50 : 18) + bob;
          const bw = Math.max(116, eventBubbleText.width + 24);
          const bh = 30;

          eventBubbleBg.clear();
          eventBubbleBg
            .roundRect(-bw / 2, -bh / 2, bw, bh, 15)
            .fill(activeEventType === 'power_cut' ? 0xd97706 : activeEventType === 'match_rush' ? 0x15803d : 0x0e7490)
            .stroke({ width: 2.2, color: 0xfef08a });
          eventBubbleBg
            .poly([-6, bh / 2 - 1, 6, bh / 2 - 1, 0, bh / 2 + 7])
            .fill(activeEventType === 'power_cut' ? 0xd97706 : activeEventType === 'match_rush' ? 0x15803d : 0x0e7490);

          eventBubble.position.set(bx, by);
          eventBubble.visible = true;
          eventHitZone = { worldX: bx, worldY: by, halfW: bw * 0.65, halfH: bh * 0.9 };
        } else {
          eventBubble.visible = false;
          eventHitZone = null;
        }
      } else {
        eventBubble.visible = false;
        eventHitZone = null;
      }

      // Subtle festive amber shimmer during active Rush Hour ("ساعة الذروة")
      const rushModeActive = Boolean(propsRef.current.rushModeActive);
      if (rushModeActive && activeEventType !== 'power_cut') {
        const rushPulse = 0.045 + 0.03 * Math.sin(elapsed * 6);
        blackoutGfx.rect(0, 0, app.screen.width, app.screen.height).fill({
          color: 0xf59e0b,
          alpha: rushPulse,
        });
      }

      // 5. Update Egyptian Staff/Customer Agents & Object-Pooled Particles
      characters.update(dt, navGrid, stations, particles, activeEventType, rushModeActive, () => {
        propsRef.current.onFightStarted?.();
      });

      // 5.5. Customer Fight ("خناقة في القهوة! 🥊") Danger Ring + Clickable "🛑 فض الخناقة!" Action Bubble
      fightFloorRingGfx.clear();
      const fightAnchor = characters.getFightVisualAnchor();
      if (fightAnchor) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 9.5);
        const shockT = (elapsed * 1.35) % 1;

        // Subtle crimson tension pulse on screen so player notices business is paused!
        if (activeEventType !== 'power_cut') {
          blackoutGfx.rect(0, 0, app.screen.width, app.screen.height).fill({
            color: 0xef4444,
            alpha: 0.04 + pulse * 0.035,
          });
        }

        // Expanding outer danger shockwave ring on the floor
        const outerRx = fightAnchor.radiusX * (1 + shockT * 0.55);
        const outerRy = fightAnchor.radiusY * (1 + shockT * 0.55);
        fightFloorRingGfx
          .ellipse(fightAnchor.midX, fightAnchor.midY + 3, outerRx, outerRy)
          .stroke({ width: 2.6, color: 0xf87171, alpha: (1 - shockT) * 0.85 });

        // Primary pulsing crimson danger zone around the fighting pair
        const rx = fightAnchor.radiusX * (0.94 + pulse * 0.1);
        const ry = fightAnchor.radiusY * (0.94 + pulse * 0.1);
        fightFloorRingGfx
          .ellipse(fightAnchor.midX, fightAnchor.midY + 3, rx, ry)
          .fill({ color: 0xdc2626, alpha: 0.22 + pulse * 0.16 })
          .stroke({ width: 3.4, color: 0xef4444, alpha: 0.96 });
        fightFloorRingGfx
          .ellipse(fightAnchor.midX, fightAnchor.midY + 3, rx * 0.72, ry * 0.72)
          .stroke({ width: 1.8, color: 0xfef08a, alpha: 0.5 + pulse * 0.4 });

        // Prominent floating clickable "🛑 فض الخناقة!" button high above the fighters
        const bob = Math.sin(elapsed * 7.5) * 4.5;
        const bx = fightAnchor.midX;
        const by = fightAnchor.midY - 126 + bob;
        const bw = Math.max(154, Math.max(fightBubbleTitle.width, fightBubbleSub.width) + 28);
        const bh = 48;
        const scalePop = 1 + Math.sin(elapsed * 8.5) * 0.055;

        fightBubbleBg.clear();
        // Outer glowing crimson aura
        fightBubbleBg
          .roundRect(-bw / 2 - 5, -bh / 2 - 5, bw + 10, bh + 10, 19)
          .fill({ color: 0xef4444, alpha: 0.24 + pulse * 0.24 });
        // Drop shadow
        fightBubbleBg
          .roundRect(-bw / 2 + 2, -bh / 2 + 5, bw, bh, 15)
          .fill({ color: 0x020617, alpha: 0.5 });
        // Main urgent crimson pill
        fightBubbleBg
          .roundRect(-bw / 2, -bh / 2, bw, bh, 15)
          .fill(0xdc2626)
          .stroke({ width: 2.8, color: 0xfef08a, alpha: 0.98 });
        // Pointer tail pointing down toward the brawl
        fightBubbleBg
          .poly([-8, bh / 2 - 1, 8, bh / 2 - 1, 0, bh / 2 + 10])
          .fill(0xdc2626);
        fightBubbleBg
          .moveTo(-8, bh / 2)
          .lineTo(0, bh / 2 + 10)
          .lineTo(8, bh / 2)
          .stroke({ width: 2.4, color: 0xfef08a, alpha: 0.96 });

        fightBubble.position.set(bx, by);
        fightBubble.scale.set(scalePop);
        fightBubble.visible = true;
        fightHitZone = { worldX: bx, worldY: by, halfW: bw * 0.62 + 10, halfH: bh * 0.72 + 10 };
      } else {
        fightBubble.visible = false;
        fightHitZone = null;
      }

      particles.update(dt, stations, player.neonThemeUnlocked, activeEventType);
    };

    // -------------------------------------------------------------------------
    // Tap / Click Hit-Testing (Priority: Place/Move -> Fight -> Event -> Coins -> Orders -> Station)
    // -------------------------------------------------------------------------

    const handleTapAtClient = (clientX: number, clientY: number) => {
      const worldPt = clientToWorld(clientX, clientY);
      const { gx, gy } = screenToGridInt(worldPt.x, worldPt.y);
      const {
        placementMode,
        moveMode,
        stations,
        pendingCoins,
        activeEvent,
        onPlaceAt,
        onMoveTo,
        onCollectCoins,
        onResolveEvent,
        onSelectStation,
      } = propsRef.current;

      // 1. Placement mode
      if (placementMode) {
        if (isInsideMap(gx, gy)) {
          ghostTile = { gx, gy };
          refreshGhostPreview();
          const check = isGridPlacementValid(
            stations,
            placementMode.stationType,
            gx,
            gy,
            currentBounds,
          );
          if (check.valid) {
            const cfg = STATIONS_CONFIG[placementMode.stationType];
            const center = getFootprintCenterScreen(gx, gy, cfg.footprint.w, cfg.footprint.h);
            particles.spawnBuildBurst(center.x, center.y);
            onPlaceAt(gx, gy);
          } else {
            particles.spawnFloatingText(worldPt.x, worldPt.y - 14, '❌ مكان غير متاح', 0xf87171);
          }
        }
        return;
      }

      // 2. Move mode
      if (moveMode) {
        const moving = stations.find((s) => s.id === moveMode.stationId);
        if (moving && isInsideMap(gx, gy)) {
          ghostTile = { gx, gy };
          refreshGhostPreview();
          const check = isGridPlacementValid(
            stations,
            moving.type,
            gx,
            gy,
            currentBounds,
            moving.id,
          );
          if (check.valid) {
            const cfg = STATIONS_CONFIG[moving.type];
            const center = getFootprintCenterScreen(gx, gy, cfg.footprint.w, cfg.footprint.h);
            particles.spawnBuildBurst(center.x, center.y);
            onMoveTo(moving.id, gx, gy);
          } else {
            particles.spawnFloatingText(worldPt.x, worldPt.y - 14, '❌ مكان غير متاح', 0xf87171);
          }
        }
        return;
      }

      const activeEventType = getActiveEventType(activeEvent, Date.now());
      const isServerFightEvent = activeEventType === 'customer_fight';

      // 2.5. Active Customer Fight ("🛑 فض الخناقة!") — tap either fighting customer or floating action bubble!
      if (characters.isFightActive()) {
        const hitFightPill =
          fightHitZone !== null &&
          Math.abs(worldPt.x - fightHitZone.worldX) <= fightHitZone.halfW &&
          Math.abs(worldPt.y - fightHitZone.worldY) <= fightHitZone.halfH;
        const hitFightingCustomer = characters.hitTestFight(worldPt.x, worldPt.y);

        if (hitFightPill || hitFightingCustomer) {
          characters.breakFight(navGrid, particles);
          if (propsRef.current.onBreakFight) {
            propsRef.current.onBreakFight();
          } else if (isServerFightEvent) {
            onResolveEvent();
          }
          return;
        }
      }

      // 3. Active Live Event callout or highlighted target station
      if (activeEventType && !isServerFightEvent) {
        const hitEventPill =
          eventHitZone !== null &&
          Math.abs(worldPt.x - eventHitZone.worldX) <= eventHitZone.halfW &&
          Math.abs(worldPt.y - eventHitZone.worldY) <= eventHitZone.halfH;

        const targetStation = findEventTargetStation(stations, activeEventType);
        const hitEventStation = targetStation ? doesPointHitStation(worldPt.x, worldPt.y, gx, gy, targetStation) : false;

        if (hitEventPill || hitEventStation) {
          const targetNode = targetStation ? stationNodes.get(targetStation.id) : null;
          const fxX = targetNode ? targetNode.root.position.x : worldPt.x;
          const fxY = targetNode ? targetNode.root.position.y - 32 : worldPt.y;
          if (activeEventType === 'power_cut') {
            particles.spawnSparkBurst(fxX, fxY);
          } else if (activeEventType === 'match_rush') {
            particles.spawnMatchConfetti(fxX, fxY);
          } else {
            particles.spawnCoinBurst(fxX, fxY, undefined, 14);
          }
          onResolveEvent();
          return;
        }
      }

      // 4. Floating Golden Coin Collect Bubble over cafe_hq
      if (pendingCoins > 0 && coinHitZone) {
        if (
          Math.abs(worldPt.x - coinHitZone.worldX) <= coinHitZone.halfW &&
          Math.abs(worldPt.y - coinHitZone.worldY) <= coinHitZone.halfH
        ) {
          particles.spawnCoinBurst(coinHitZone.worldX, coinHitZone.worldY + 12, pendingCoins, 16);
          onCollectCoins();
          return;
        }
      }

      // 4.5. Interactive Customer Service Orders ("طلبات الزباين") — tap customer or order bubble to serve!
      const servedOrder = characters.tryServeOrderAt(worldPt.x, worldPt.y, particles);
      if (servedOrder) {
        propsRef.current.onServeCustomerOrder?.(servedOrder);
        return;
      }

      // 5. Hit-test placed stations (front-to-back depth order for intuitive sprite tapping!)
      const sortedNodes = Array.from(stationNodes.values()).sort(
        (a, b) => b.root.zIndex - a.root.zIndex,
      );
      for (const node of sortedNodes) {
        if (doesPointHitStation(worldPt.x, worldPt.y, gx, gy, node.station, node.visualHeight)) {
          // If tapping cafe_hq directly while coins are ready and it's already selected, collect!
          localSelectedStationId = node.station.id;
          onSelectStation(node.station);
          return;
        }
      }

      // 6. Tapped empty floor -> deselect
      localSelectedStationId = null;
      onSelectStation(null);
    };

    const doesPointHitStation = (
      wx: number,
      wy: number,
      gx: number,
      gy: number,
      st: PlacedStation,
      visualHeight = 74,
    ): boolean => {
      const cfg = STATIONS_CONFIG[st.type];
      const { w, h } = cfg.footprint;
      // Direct isometric footprint cell check
      if (gx >= st.x && gx < st.x + w && gy >= st.y && gy < st.y + h) {
        return true;
      }
      // Upper visual bounding box check (for tapping roofs/screens of tall stations)
      const center = getFootprintCenterScreen(st.x, st.y, w, h);
      const halfSpanX = (w + h) * HALF_TILE_W * 0.44;
      return (
        Math.abs(wx - center.x) <= halfSpanX &&
        wy <= center.y + (w + h) * HALF_TILE_H * 0.35 &&
        wy >= center.y - visualHeight * 0.82
      );
    };

    // -------------------------------------------------------------------------
    // Pointer Pan, Pinch Zoom, Wheel Zoom & Placement Hover
    // -------------------------------------------------------------------------

    const activePointers = new Map<number, { x: number; y: number }>();
    let dragPointerId: number | null = null;
    let dragStartClient = { x: 0, y: 0 };
    let dragStartCamera = { x: 0, y: 0 };
    let movedBeyondTap = false;
    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchWorldAnchor = { x: 0, y: 0 };

    const onPointerDown = (e: PointerEvent) => {
      if (!initialized) return;
      app.canvas.setPointerCapture?.(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 1) {
        dragPointerId = e.pointerId;
        dragStartClient = { x: e.clientX, y: e.clientY };
        dragStartCamera = { x: camera.x, y: camera.y };
        movedBeyondTap = false;
      } else if (activePointers.size === 2) {
        movedBeyondTap = true;
        dragPointerId = null;
        const pts = Array.from(activePointers.values());
        pinchStartDist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        pinchStartZoom = camera.zoom;
        const midX = (pts[0].x + pts[1].x) * 0.5;
        const midY = (pts[0].y + pts[1].y) * 0.5;
        pinchWorldAnchor = clientToWorld(midX, midY);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!initialized) return;

      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinchStartZoom * (dist / pinchStartDist)));
        const rect = app.canvas.getBoundingClientRect();
        const midSx = (pts[0].x + pts[1].x) * 0.5 - rect.left;
        const midSy = (pts[0].y + pts[1].y) * 0.5 - rect.top;

        camera.zoom = newZoom;
        camera.x = midSx - pinchWorldAnchor.x * newZoom;
        camera.y = midSy - pinchWorldAnchor.y * newZoom;
        clampCamera(app.screen.width, app.screen.height);
        applyCameraTransform();
        return;
      }

      if (dragPointerId === e.pointerId) {
        const dx = e.clientX - dragStartClient.x;
        const dy = e.clientY - dragStartClient.y;
        if (!movedBeyondTap && Math.hypot(dx, dy) > 8) {
          movedBeyondTap = true;
        }
        if (movedBeyondTap) {
          camera.x = dragStartCamera.x + dx;
          camera.y = dragStartCamera.y + dy;
          clampCamera(app.screen.width, app.screen.height);
          applyCameraTransform();
        }
        return;
      }

      // Desktop hover updates placement/move ghost tile smoothly
      if (propsRef.current.placementMode || propsRef.current.moveMode) {
        const worldPt = clientToWorld(e.clientX, e.clientY);
        const tile = screenToGridInt(worldPt.x, worldPt.y);
        if (isInsideMap(tile.gx, tile.gy)) {
          if (!ghostTile || ghostTile.gx !== tile.gx || ghostTile.gy !== tile.gy) {
            ghostTile = tile;
            refreshGhostPreview();
          }
        }
      }
    };

    const onPointerUpOrCancel = (e: PointerEvent) => {
      if (!initialized) return;
      const wasDragPointer = dragPointerId === e.pointerId;
      activePointers.delete(e.pointerId);

      if (wasDragPointer) {
        dragPointerId = null;
        if (!movedBeyondTap && e.type === 'pointerup') {
          handleTapAtClient(e.clientX, e.clientY);
        }
      }

      if (activePointers.size === 1) {
        // Smooth handoff back to 1-finger pan after lifting one finger from pinch
        const [remId, pt] = Array.from(activePointers.entries())[0];
        dragPointerId = remId;
        dragStartClient = { x: pt.x, y: pt.y };
        dragStartCamera = { x: camera.x, y: camera.y };
        movedBeyondTap = true;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!initialized) return;
      e.preventDefault();
      const rect = app.canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const beforeWorld = {
        x: (sx - camera.x) / camera.zoom,
        y: (sy - camera.y) / camera.zoom,
      };
      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.91;
      const dynMinZoom = Math.min(MIN_ZOOM, getMinZoom(app.screen.width, app.screen.height));
      const nextZoom = Math.max(dynMinZoom, Math.min(MAX_ZOOM, camera.zoom * zoomFactor));
      camera.zoom = nextZoom;
      camera.x = sx - beforeWorld.x * nextZoom;
      camera.y = sy - beforeWorld.y * nextZoom;
      clampCamera(app.screen.width, app.screen.height);
      applyCameraTransform();
    };

    // Pause ticker when browser tab is backgrounded to preserve mobile battery
    const onVisibilityChange = () => {
      if (!initialized) return;
      if (document.hidden) {
        app.ticker.stop();
      } else {
        app.ticker.start();
      }
    };

    const onResize = () => {
      if (!initialized || disposed) return;
      centerCameraOnCafe(app.screen.width, app.screen.height);
    };

    // -------------------------------------------------------------------------
    // Async PixiJS v8 Initialization (StrictMode-Safe)
    // -------------------------------------------------------------------------

    let unsubAssets: (() => void) | null = null;
    let resizeObserver: ResizeObserver | null = null;

    (async () => {
      try {
        await app.init({
          preference: 'webgl',
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          resizeTo: container,
        });
      } catch {
        // Fallback init without explicit webgl preference if device restricts context options
        if (disposed) return;
        await app.init({
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: Math.min(window.devicePixelRatio || 1, 2),
          resizeTo: container,
        });
      }

      if (disposed) {
        app.destroy(true, { children: true });
        return;
      }

      initialized = true;
      app.canvas.style.display = 'block';
      app.canvas.style.width = '100%';
      app.canvas.style.height = '100%';
      app.canvas.style.touchAction = 'none';
      container.innerHTML = '';
      container.appendChild(app.canvas);

      // Populate twinkling Cairo evening stars
      for (let i = 0; i < 36; i++) {
        const star = new Graphics();
        const r = i % 5 === 0 ? 2 : 1.2;
        star.circle(0, 0, r).fill(i % 4 === 0 ? 0xfef08a : 0xe0f2fe);
        star.position.set(
          Math.random() * Math.max(app.screen.width, 1200),
          Math.random() * Math.max(app.screen.height * 0.55, 420),
        );
        skyStarsLayer.addChild(star);
        stars.push({
          gfx: star,
          phase: Math.random() * Math.PI * 2,
          speed: 1.2 + Math.random() * 2.2,
          baseAlpha: 0.25 + Math.random() * 0.55,
        });
      }

      // Assemble stage hierarchy
      world.addChild(
        floorLayer,
        particles.underLayer,
        fightFloorRingGfx,
        ghostLayer,
        entityLayer,
        particles.overLayer,
        calloutLayer,
      );
      app.stage.addChild(skyStarsLayer, world, screenEventLayer);

      // Center camera on the 16x16 café
      centerCameraOnCafe(app.screen.width, app.screen.height);

      // Sync initial React state into Pixi world
      syncWorldFromProps();

      // Kick off runtime sprite manifest load & hot-upgrade visuals once ready
      unsubAssets = gameAssets.subscribe(() => {
        if (disposed) return;
        lastFloorSignature = '';
        syncWorldFromProps();
        characters.refreshVisuals();
      });
      void gameAssets.loadAll();

      // Attach pointer, wheel, visibility, and resize listeners
      const canvas = app.canvas;
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUpOrCancel);
      window.addEventListener('pointercancel', onPointerUpOrCancel);
      canvas.addEventListener('wheel', onWheel, { passive: false });
      document.addEventListener('visibilitychange', onVisibilityChange);

      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(() => onResize());
        resizeObserver.observe(container);
      }

      // Main 60 FPS ticker
      app.ticker.add((ticker) => {
        if (disposed) return;
        const dt = Math.min(ticker.deltaMS / 1000, 0.1);
        updateFrame(dt);

        // Animate waiting-chair customers & rotate seats dynamically with crowd busyness
        if (waitingSeats.length > 0) {
          waitingSwapTimer += dt;
          const p = propsRef.current;
          const targetOccupied = p.rushModeActive
            ? waitingSeats.length
            : Math.min(
                waitingSeats.length,
                Math.max(2, Math.floor(p.stations.length / 2) + (p.activeEvent ? 2 : 0)),
              );

          if (waitingSwapTimer >= 3.8) {
            waitingSwapTimer = 0;
            const currentOccupied = waitingSeats.filter((s) => s.occupied).length;
            if (currentOccupied < targetOccupied) {
              const empty = waitingSeats.filter((s) => !s.occupied);
              if (empty.length > 0) {
                empty[Math.floor(Math.random() * empty.length)].occupied = true;
              }
            } else if (currentOccupied > targetOccupied) {
              const full = waitingSeats.filter((s) => s.occupied);
              if (full.length > 0) {
                full[Math.floor(Math.random() * full.length)].occupied = false;
              }
            } else if (currentOccupied > 0 && currentOccupied < waitingSeats.length) {
              // Swap one seated customer in and one new customer onto an empty chair
              const full = waitingSeats.filter((s) => s.occupied);
              const empty = waitingSeats.filter((s) => !s.occupied);
              if (full.length > 0 && empty.length > 0) {
                full[Math.floor(Math.random() * full.length)].occupied = false;
                empty[Math.floor(Math.random() * empty.length)].occupied = true;
              }
            }
          }

          for (const seat of waitingSeats) {
            seat.phase += dt * 3.2;
            const targetAlpha = seat.occupied ? 1 : 0;
            seat.container.alpha += (targetAlpha - seat.container.alpha) * Math.min(1, dt * 6);
            seat.container.y = seat.baseY + Math.sin(seat.phase) * 1.4;
          }
        }
      });
    })();

    return () => {
      disposed = true;
      syncWorldRef.current = null;
      unsubAssets?.();
      resizeObserver?.disconnect();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUpOrCancel);
      window.removeEventListener('pointercancel', onPointerUpOrCancel);

      if (initialized) {
        const canvas = app.canvas;
        canvas.removeEventListener('pointerdown', onPointerDown);
        canvas.removeEventListener('wheel', onWheel);
        characters.destroy();
        particles.destroy();
        stationNodes.clear();
        app.destroy(true, { children: true });
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none overflow-hidden"
      style={{
        touchAction: 'none',
        background:
          'radial-gradient(circle at 22% 28%, rgba(245, 158, 11, 0.20) 0%, transparent 46%), ' +
          'radial-gradient(circle at 78% 26%, rgba(6, 182, 212, 0.22) 0%, transparent 48%), ' +
          'linear-gradient(170deg, #090d1f 0%, #151434 45%, #231637 78%, #2e192a 100%)',
      }}
      aria-label="خريطة القهوة والسايبر التفاعلية"
    />
  );
};

export default AhwaCyberCanvas;
