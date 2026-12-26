// =============================================================================
// Runtime Sprite Manifest Loader (PixiJS v8) + Rich Stylized Isometric Fallbacks
// Loads /assets/manifest.json dynamically and gracefully falls back to detailed
// procedural PixiJS v8 isometric visuals if any sprite is missing or loading.
// =============================================================================

import { Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { STATIONS_CONFIG } from '@shared/gameConfig';
import type {
  CharacterSpriteKey,
  SpriteKey,
  SpriteManifestEntry,
  StationType,
} from '@shared/types';
import { HALF_TILE_H, HALF_TILE_W } from './isoMath';

export interface LoadedSpriteAsset {
  texture: Texture;
  entry: SpriteManifestEntry;
}

class GameAssetLoader {
  private manifest: Partial<Record<SpriteKey, SpriteManifestEntry>> = {};
  private textures = new Map<SpriteKey, Texture>();
  private loadPromise: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private loaded = false;

  /**
   * Kick off fetching /assets/manifest.json and loading all referenced textures.
   * Safe to call multiple times; never throws.
   */
  public loadAll(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = this.performLoad().finally(() => {
      this.loaded = true;
      this.notifyListeners();
    });

    return this.loadPromise;
  }

  /**
   * Subscribe to asset load completion (for hot-upgrading fallback graphics to sprites).
   */
  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    if (this.loaded && this.textures.size > 0) {
      listener();
    }
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getAsset(key: SpriteKey): LoadedSpriteAsset | null {
    const texture = this.textures.get(key);
    const entry = this.manifest[key];
    if (!texture || !entry) return null;
    return { texture, entry };
  }

  public hasTexture(key: SpriteKey): boolean {
    return this.textures.has(key);
  }

  private notifyListeners(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  private async performLoad(): Promise<void> {
    let rawManifest: unknown;
    try {
      const res = await fetch('/assets/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const contentType = res.headers.get('content-type') ?? '';
      if (!contentType.includes('json')) {
        // Guard against SPA HTML fallback when manifest.json does not exist yet
        const txt = await res.text();
        if (!txt.trim().startsWith('{')) return;
        rawManifest = JSON.parse(txt);
      } else {
        rawManifest = await res.json();
      }
    } catch {
      return;
    }

    if (!rawManifest || typeof rawManifest !== 'object') return;
    const entries = Object.entries(rawManifest as Record<string, unknown>);

    const tasks = entries.map(async ([rawKey, val]) => {
      if (!val || typeof val !== 'object') return;
      const entry = val as Partial<SpriteManifestEntry>;
      if (typeof entry.url !== 'string' || !entry.url) return;

      const key = rawKey as SpriteKey;
      const normalized: SpriteManifestEntry = {
        url: entry.url,
        width: typeof entry.width === 'number' && entry.width > 0 ? entry.width : 256,
        height: typeof entry.height === 'number' && entry.height > 0 ? entry.height : 256,
        anchorX: typeof entry.anchorX === 'number' ? entry.anchorX : 0.5,
        anchorY: typeof entry.anchorY === 'number' ? entry.anchorY : 0.78,
      };
      this.manifest[key] = normalized;

      try {
        // Verify response is actually an image before handing to Pixi Assets.load
        const head = await fetch(normalized.url, { method: 'HEAD' }).catch(() => null);
        if (head && (!head.ok || (head.headers.get('content-type') ?? '').includes('text/html'))) {
          return;
        }
        const texture = await Assets.load<Texture>(normalized.url);
        if (texture && texture.width > 0 && texture.height > 0) {
          this.textures.set(key, texture);
        }
      } catch {
        // Silently keep procedural fallback for this key
      }
    });

    await Promise.allSettled(tasks);
  }
}

export const gameAssets = new GameAssetLoader();

// =============================================================================
// Station Visual Factory (Custom Sprite OR Rich Isometric Procedural Fallback)
// =============================================================================

export interface StationVisualResult {
  container: Container;
  visualHeight: number;
  usingSprite: boolean;
}

/**
 * Create the visual representation for a placed station centered around its footprint's
 * screen center (local origin (0, 0) corresponds to footprint center in screen coordinates).
 */
export function createStationVisual(
  type: StationType,
  level: number,
  neonTheme: boolean,
): StationVisualResult {
  const container = new Container();
  const cfg = STATIONS_CONFIG[type];
  const { w, h } = cfg.footprint;

  // Soft isometric contact shadow underneath the footprint
  const shadow = new Graphics();
  const topY = -((w + h) * 0.5) * HALF_TILE_H;
  const botY = ((w + h) * 0.5) * HALF_TILE_H;
  const leftX = -h * HALF_TILE_W;
  const rightX = w * HALF_TILE_W;
  const shiftX = (w - h) * HALF_TILE_W * 0.5;
  shadow
    .poly([
      -shiftX,
      topY + 4,
      rightX - shiftX - 3,
      (w - h) * HALF_TILE_H * 0.5 + 4,
      shiftX,
      botY + 5,
      leftX - shiftX + 3,
      (h - w) * HALF_TILE_H * 0.5 + 4,
    ])
    .fill({ color: 0x050816, alpha: 0.36 });
  container.addChild(shadow);

  // Use custom art sprite if available
  const loaded = gameAssets.getAsset(cfg.spriteKey);
  if (loaded) {
    const sprite = new Sprite(loaded.texture);
    sprite.anchor.set(loaded.entry.anchorX, loaded.entry.anchorY);

    // Scale harmoniously to the isometric diamond span: (w + h) * HALF_TILE_W
    const targetSpan = (w + h) * HALF_TILE_W * (w === 1 && h === 1 ? 1.18 : 1.06);
    const scale = targetSpan / Math.max(loaded.texture.width, 1);
    sprite.scale.set(scale);

    // Place anchor so the bottom vertex (~0.98) of the 256x256 sprite sits flush on the footprint's bottom corner
    const baseOffsetY = ((w + h) * 0.5) * HALF_TILE_H * 0.16;
    sprite.position.set(0, baseOffsetY);
    container.addChild(sprite);

    const visualHeight = Math.max(58, loaded.texture.height * scale * loaded.entry.anchorY);
    return { container, visualHeight, usingSprite: true };
  }

  // Rich procedural isometric fallback art
  const fallback = buildProceduralStation(type, level, neonTheme, w, h);
  container.addChild(fallback.graphics);
  return { container, visualHeight: fallback.height, usingSprite: false };
}

/**
 * Draw an isometric 3D box centered around (cx, cy) with half-extents (rx, ry) and height `z`.
 */
function drawIsoBox(
  g: Graphics,
  cx: number,
  cy: number,
  dxRight: number,
  dyRight: number,
  dxLeft: number,
  dyLeft: number,
  height: number,
  topColor: number,
  leftColor: number,
  rightColor: number,
  strokeColor = 0x1e1b2e,
): void {
  const bx = cx;
  const by = cy;
  const lx = bx - dxLeft;
  const ly = by - dyLeft;
  const rx = bx + dxRight;
  const ry = by - dyRight;
  const tx = bx + dxRight - dxLeft;
  const ty = by - dyRight - dyLeft;

  // Left visible face
  g.poly([bx, by, lx, ly, lx, ly - height, bx, by - height])
    .fill(leftColor)
    .stroke({ width: 1.5, color: strokeColor, alpha: 0.75 });

  // Right visible face
  g.poly([bx, by, rx, ry, rx, ry - height, bx, by - height])
    .fill(rightColor)
    .stroke({ width: 1.5, color: strokeColor, alpha: 0.75 });

  // Top face
  g.poly([tx, ty - height, rx, ry - height, bx, by - height, lx, ly - height])
    .fill(topColor)
    .stroke({ width: 1.5, color: strokeColor, alpha: 0.75 });
}

function buildProceduralStation(
  type: StationType,
  level: number,
  neonTheme: boolean,
  w: number,
  h: number,
): { graphics: Graphics; height: number } {
  const g = new Graphics();
  const baseY = ((w + h) * 0.5) * HALF_TILE_H * 0.78;
  const goldTrim = level >= 4 ? 0xfde047 : 0xf59e0b;

  switch (type) {
    case 'cafe_hq': {
      // Ornate Egyptian wooden cashier counter & safe + brass fanoos lantern
      drawIsoBox(g, 0, baseY - 2, 62, 31, 62, 31, 10, 0x92400e, 0x78350f, 0x5c260a);
      // Main wooden kiosk counter
      drawIsoBox(g, 0, baseY - 12, 48, 24, 48, 24, 34, 0xd97706, 0x9a3412, 0x7c2d12);
      // Ornate awning roof (striped gold & crimson Egyptian canopy)
      drawIsoBox(g, 0, baseY - 46, 54, 27, 54, 27, 12, 0xb91c1c, 0x991b1b, 0x7f1d1d);
      // Gold trim stripe on roof
      g.poly([-54, baseY - 46 - 27, 0, baseY - 46, 54, baseY - 46 - 27, 0, baseY - 46 - 54])
        .stroke({ width: 2.5, color: goldTrim, alpha: 0.95 });
      // Brass safe & glowing register screen
      drawIsoBox(g, -10, baseY - 32, 16, 8, 14, 7, 14, 0xfbbf24, 0xb45309, 0x92400e);
      // Glowing Egyptian fanoos lantern hanging at front corner
      g.circle(0, baseY - 40, 8).fill({ color: 0xfef08a, alpha: 0.35 });
      g.poly([0, baseY - 49, 6, baseY - 42, 4, baseY - 34, -4, baseY - 34, -6, baseY - 42])
        .fill(0xfacc15)
        .stroke({ width: 1.5, color: 0x78350f });
      return { graphics: g, height: 108 };
    }

    case 'tea_bar': {
      // Traditional Egyptian Ahwa النصبة with brass samovar & mint tea glasses
      drawIsoBox(g, 4, baseY - 2, 54, 27, 30, 15, 24, 0xb45309, 0x92400e, 0x78350f);
      // Marble counter top
      drawIsoBox(g, 4, baseY - 26, 56, 28, 32, 16, 4, 0xfef3c7, 0xd6d3d1, 0xa8a29e);
      // Tall brass samovar (قدرة الشاي)
      g.roundRect(-16, baseY - 62, 18, 28, 6)
        .fill(0xf59e0b)
        .stroke({ width: 1.5, color: 0x78350f });
      g.circle(-7, baseY - 64, 7).fill(0xfde047).stroke({ width: 1.5, color: 0x78350f });
      // Mint tea glasses with amber tea + green mint leaf
      for (let i = 0; i < 3; i++) {
        const gx = 10 + i * 11;
        const gy = baseY - 40 - i * 4;
        g.roundRect(gx, gy, 7, 10, 2).fill(0xd97706).stroke({ width: 1, color: 0xffffff, alpha: 0.85 });
        g.circle(gx + 3.5, gy + 1, 2.5).fill(0x22c55e);
      }
      return { graphics: g, height: 84 };
    }

    case 'shisha_station': {
      // Shisha Corner: ornate rug + glowing coal brazier + brass hookah
      g.poly([0, baseY - 34, 34, baseY - 17, 0, baseY, -34, baseY - 17])
        .fill({ color: 0x991b1b, alpha: 0.9 })
        .stroke({ width: 2, color: 0xf59e0b });
      // Glowing charcoal brazier
      g.ellipse(-12, baseY - 14, 10, 6).fill(0x27272a).stroke({ width: 1.5, color: 0x52525b });
      g.ellipse(-12, baseY - 16, 7, 4).fill(0xef4444);
      g.circle(-11, baseY - 17, 3).fill(0xfacc15);
      // Tall ornate brass hookah (شيشة)
      g.circle(10, baseY - 18, 9).fill(0x0ea5e9).stroke({ width: 1.5, color: 0x0c4a6e });
      g.rect(8, baseY - 48, 4, 24).fill(0xf59e0b).stroke({ width: 1, color: 0x78350f });
      g.roundRect(5, baseY - 54, 10, 7, 2).fill(0xb91c1c);
      g.circle(10, baseY - 56, 3.5).fill(0xf97316);
      // Curved shisha hose
      g.moveTo(14, baseY - 26).bezierCurveTo(26, baseY - 24, 28, baseY - 12, 18, baseY - 10)
        .stroke({ width: 2.5, color: 0xdc2626 });
      return { graphics: g, height: 74 };
    }

    case 'domino_table': {
      // Classic wooden Egyptian café table with 4 chairs & domino tiles
      const chairOffsets = [
        [-28, -28],
        [28, -28],
        [-28, -8],
        [28, -8],
      ];
      for (const [ox, oy] of chairOffsets) {
        drawIsoBox(g, ox, baseY + oy, 11, 5.5, 11, 5.5, 12, 0x92400e, 0x78350f, 0x5c260a);
      }
      // Center table
      drawIsoBox(g, 0, baseY - 16, 26, 13, 26, 13, 18, 0xd97706, 0x92400e, 0x78350f);
      // White domino tiles & tea glasses on top
      g.roundRect(-8, baseY - 40, 7, 4, 1).fill(0xffffff);
      g.roundRect(1, baseY - 38, 7, 4, 1).fill(0xffffff);
      g.circle(-12, baseY - 35, 3).fill(0xf59e0b);
      g.circle(12, baseY - 35, 3).fill(0xf59e0b);
      return { graphics: g, height: 64 };
    }

    case 'match_tv': {
      // Big stadium flatscreen TV + café bench
      drawIsoBox(g, 2, baseY - 4, 52, 26, 24, 12, 14, 0x334155, 0x1e293b, 0x0f172a);
      // Elevated TV frame angled along isometric X axis
      g.poly([-34, baseY - 42, 26, baseY - 72, 26, baseY - 34, -34, baseY - 4])
        .fill(0x0f172a)
        .stroke({ width: 2.5, color: 0x38bdf8 });
      // Bright football pitch screen
      g.poly([-30, baseY - 41, 22, baseY - 67, 22, baseY - 37, -30, baseY - 11])
        .fill(0x16a34a);
      // Pitch center line & circle
      g.moveTo(-4, baseY - 54).lineTo(-4, baseY - 24).stroke({ width: 1.5, color: 0xffffff, alpha: 0.85 });
      g.circle(-4, baseY - 39, 5).stroke({ width: 1.5, color: 0xffffff, alpha: 0.85 });
      // Tiny glowing LIVE red dot
      g.circle(16, baseY - 60, 2.5).fill(0xef4444);
      return { graphics: g, height: 92 };
    }

    case 'gaming_pc': {
      // Dual neon RGB Gaming PC desk rig
      const accent = neonTheme ? 0xe879f9 : 0x06b6d4;
      const accent2 = neonTheme ? 0x22d3ee : 0x8b5cf6;
      // Dark carbon desk
      drawIsoBox(g, 4, baseY - 2, 54, 27, 28, 14, 20, 0x1e293b, 0x0f172a, 0x020617);
      // Glowing RGB neon desk strip
      g.moveTo(-24, baseY - 36).lineTo(4, baseY - 22).lineTo(58, baseY - 49)
        .stroke({ width: 2.5, color: accent });
      // Dual glowing monitors
      for (let i = 0; i < 2; i++) {
        const ox = -12 + i * 24;
        const oy = baseY - 34 - i * 12;
        g.poly([ox, oy, ox + 18, oy - 9, ox + 18, oy - 25, ox, oy - 16])
          .fill(0x0f172a)
          .stroke({ width: 1.5, color: i === 0 ? accent : accent2 });
        g.poly([ox + 2, oy - 2, ox + 16, oy - 9, ox + 16, oy - 22, ox + 2, oy - 15])
          .fill({ color: i === 0 ? accent : accent2, alpha: 0.72 });
      }
      // RGB PC Tower on right
      drawIsoBox(g, 44, baseY - 44, 10, 5, 8, 4, 18, 0x334155, 0x1e1b4b, 0x0f172a);
      g.circle(46, baseY - 52, 2.5).fill(accent);
      g.circle(46, baseY - 58, 2.5).fill(accent2);
      return { graphics: g, height: 82 };
    }

    case 'ps5_booth': {
      // Cozy neon lounge couch + white PS5 + 4K screen
      const neon = neonTheme ? 0xf43f5e : 0x3b82f6;
      // Dark lounge platform with neon rim
      drawIsoBox(g, 0, baseY - 2, 60, 30, 60, 30, 6, 0x1e1b4b, 0x0f172a, 0x020617);
      // Plush gamer sofa
      drawIsoBox(g, -14, baseY - 12, 28, 14, 18, 9, 16, 0x4338ca, 0x312e81, 0x1e1b4b);
      // Big 4K TV opposite sofa
      g.poly([4, baseY - 36, 46, baseY - 57, 46, baseY - 29, 4, baseY - 8])
        .fill(0x020617)
        .stroke({ width: 2, color: neon });
      g.poly([7, baseY - 35, 43, baseY - 53, 43, baseY - 32, 7, baseY - 14])
        .fill({ color: 0x2563eb, alpha: 0.85 });
      // Iconic tall white PS5 console with glowing blue LED line
      g.roundRect(-2, baseY - 54, 9, 22, 3).fill(0xf8fafc).stroke({ width: 1, color: 0x334155 });
      g.moveTo(2.5, baseY - 52).lineTo(2.5, baseY - 34).stroke({ width: 1.5, color: 0x38bdf8 });
      return { graphics: g, height: 86 };
    }

    case 'fiber_router': {
      // Glowing cyan fiber Wi-Fi router tower
      drawIsoBox(g, 0, baseY - 4, 24, 12, 24, 12, 28, 0x0f172a, 0x1e293b, 0x020617);
      // Glowing cyan fiber core & antennas
      g.rect(-3, baseY - 46, 6, 22).fill(0x06b6d4);
      g.moveTo(-10, baseY - 42).lineTo(-14, baseY - 62).stroke({ width: 2.5, color: 0x38bdf8 });
      g.moveTo(10, baseY - 42).lineTo(14, baseY - 62).stroke({ width: 2.5, color: 0x38bdf8 });
      g.circle(0, baseY - 60, 5).fill(0x22d3ee);
      g.circle(0, baseY - 60, 12).stroke({ width: 1.5, color: 0x22d3ee, alpha: 0.55 });
      return { graphics: g, height: 80 };
    }

    case 'ac_generator': {
      // Rugged yellow backup power generator + cool split AC unit
      drawIsoBox(g, -6, baseY - 4, 30, 15, 22, 11, 22, 0xfacc15, 0xca8a04, 0xa16207);
      // Dark engine vent & lightning stripe
      g.roundRect(-14, baseY - 24, 14, 10, 2).fill(0x1f2937);
      // White split AC unit beside it
      drawIsoBox(g, 28, baseY - 22, 22, 11, 16, 8, 24, 0xf8fafc, 0xcbd5e1, 0x94a3b8);
      g.circle(26, baseY - 34, 7).fill(0x334155).stroke({ width: 1.5, color: 0x38bdf8 });
      return { graphics: g, height: 74 };
    }

    case 'juice_bar': {
      // Fresh Egyptian sugarcane & mango juice stand
      drawIsoBox(g, 0, baseY - 2, 28, 14, 28, 14, 22, 0x15803d, 0x166534, 0x14532d);
      drawIsoBox(g, 0, baseY - 24, 30, 15, 30, 15, 4, 0xfef9c3, 0xd9f99d, 0xbef264);
      g.roundRect(-10, baseY - 44, 10, 16, 3).fill(0x84cc16).stroke({ width: 1.5, color: 0x365314 });
      g.roundRect(4, baseY - 42, 10, 14, 3).fill(0xf59e0b).stroke({ width: 1.5, color: 0x78350f });
      return { graphics: g, height: 68 };
    }

    case 'billiard_table': {
      // Classic green felt billiard table with wooden rails
      drawIsoBox(g, 0, baseY - 2, 54, 27, 28, 14, 16, 0x78350f, 0x5c260a, 0x451a03);
      drawIsoBox(g, 0, baseY - 18, 48, 24, 24, 12, 4, 0x16a34a, 0x15803d, 0x166534);
      // Billiard balls
      g.circle(-8, baseY - 26, 2.5).fill(0xffffff);
      g.circle(4, baseY - 24, 2.5).fill(0xef4444);
      g.circle(9, baseY - 27, 2.5).fill(0xfacc15);
      return { graphics: g, height: 64 };
    }

    case 'vr_pod': {
      // Futuristic VR gaming pod with glowing visor arch
      drawIsoBox(g, 0, baseY - 2, 50, 25, 28, 14, 10, 0x312e81, 0x1e1b4b, 0x0f172a);
      g.roundRect(-18, baseY - 52, 36, 34, 12)
        .fill(0x1e293b)
        .stroke({ width: 2.5, color: neonTheme ? 0xe879f9 : 0x22d3ee });
      g.roundRect(-10, baseY - 42, 20, 10, 4).fill(neonTheme ? 0xd946ef : 0x06b6d4);
      return { graphics: g, height: 80 };
    }

    case 'streaming_booth': {
      // Glass-walled esports streaming studio with ring light & mic
      drawIsoBox(g, 0, baseY - 2, 58, 29, 58, 29, 32, 0x1e1b4b, 0x1e293b, 0x0f172a);
      drawIsoBox(g, 0, baseY - 34, 60, 30, 60, 30, 5, 0xec4899, 0x9333ea, 0x6b21a8);
      // Ring light glow
      g.circle(0, baseY - 24, 10).stroke({ width: 3, color: 0xf472b6 });
      g.circle(0, baseY - 24, 4).fill(0x22d3ee);
      return { graphics: g, height: 96 };
    }
  }
}

// =============================================================================
// Character Visual Factory (Custom Sprite OR Expressive Egyptian Cartoon Fallback)
// =============================================================================

export interface CharacterPalette {
  bodyColor: number;
  accentColor: number;
  skinColor: number;
  headwear?: 'fez' | 'cap' | 'headset' | 'crown' | 'none';
  prop?: 'tray' | 'tongs' | 'ledger' | 'controller' | 'none';
}

const CHARACTER_PALETTES: Record<CharacterSpriteKey, CharacterPalette> = {
  char_hanafy: {
    bodyColor: 0xd97706,
    accentColor: 0x78350f,
    skinColor: 0xf1c27d,
    headwear: 'fez',
    prop: 'ledger',
  },
  char_abdo: {
    bodyColor: 0xb91c1c,
    accentColor: 0xf97316,
    skinColor: 0xe0ac69,
    headwear: 'cap',
    prop: 'tongs',
  },
  char_tamer: {
    bodyColor: 0x0e7490,
    accentColor: 0x22d3ee,
    skinColor: 0xf1c27d,
    headwear: 'headset',
    prop: 'none',
  },
  char_belya: {
    bodyColor: 0x059669,
    accentColor: 0xfde047,
    skinColor: 0xf1c27d,
    headwear: 'none',
    prop: 'tray',
  },
  char_sayed: {
    bodyColor: 0x9f1239,
    accentColor: 0xfbbf24,
    skinColor: 0xf1c27d,
    headwear: 'fez',
    prop: 'tray',
  },
  char_mido: {
    bodyColor: 0x0f172a,
    accentColor: 0x22d3ee,
    skinColor: 0xe0ac69,
    headwear: 'headset',
    prop: 'controller',
  },
  char_customer_ahwa: {
    bodyColor: 0x475569,
    accentColor: 0xf59e0b,
    skinColor: 0xe0ac69,
    headwear: 'none',
    prop: 'none',
  },
  char_customer_gamer: {
    bodyColor: 0x6d28d9,
    accentColor: 0x38bdf8,
    skinColor: 0xf1c27d,
    headwear: 'headset',
    prop: 'controller',
  },
};

export function createCharacterVisual(
  spriteKey: CharacterSpriteKey,
  accentHex?: string,
  isVip?: boolean,
): { container: Container; usingSprite: boolean } {
  const container = new Container();

  const loaded = gameAssets.getAsset(spriteKey);
  if (loaded) {
    const sprite = new Sprite(loaded.texture);
    sprite.anchor.set(loaded.entry.anchorX, loaded.entry.anchorY);
    const targetHeight = 56;
    const scale = targetHeight / Math.max(loaded.texture.height, 1);
    sprite.scale.set(scale);
    container.addChild(sprite);
    return { container, usingSprite: true };
  }

  // Stylized charming cartoon Egyptian character fallback
  const palette = CHARACTER_PALETTES[spriteKey] ?? CHARACTER_PALETTES.char_customer_ahwa;
  const customBody = accentHex ? parseInt(accentHex.replace('#', ''), 16) : palette.bodyColor;
  const bodyCol = Number.isFinite(customBody) ? customBody : palette.bodyColor;

  const g = new Graphics();

  // Legs / shoes
  g.roundRect(-6, -11, 5, 11, 2).fill(0x1e293b);
  g.roundRect(1, -11, 5, 11, 2).fill(0x1e293b);

  // Torso / galabeya / hoodie
  g.roundRect(-10, -30, 20, 22, 7)
    .fill(bodyCol)
    .stroke({ width: 1.8, color: 0x0f172a });

  // Vest / stripe detail
  g.roundRect(-5, -28, 10, 16, 3).fill({ color: palette.accentColor, alpha: 0.75 });

  // Head
  g.circle(0, -37, 9.5)
    .fill(palette.skinColor)
    .stroke({ width: 1.8, color: 0x0f172a });

  // Expressive eyes
  g.circle(-3, -38, 1.5).fill(0x0f172a);
  g.circle(3.5, -38, 1.5).fill(0x0f172a);

  // Mustache for Hanafy / classic Ahwa regulars
  if (spriteKey === 'char_hanafy' || spriteKey === 'char_customer_ahwa') {
    g.roundRect(-4.5, -34.5, 9, 2.6, 1.3).fill(0x1f2937);
  } else {
    // Cheerful smile
    g.moveTo(-2.5, -34).lineTo(3, -34).stroke({ width: 1.5, color: 0x7c2d12 });
  }

  // Headwear / VIP crown
  if (isVip) {
    g.poly([-7, -45, -5, -52, -1, -48, 0, -53, 2, -48, 5, -52, 7, -45])
      .fill(0xfacc15)
      .stroke({ width: 1.2, color: 0x92400e });
  } else if (palette.headwear === 'fez') {
    g.poly([-7, -44, -5, -52, 5, -52, 7, -44])
      .fill(0xb91c1c)
      .stroke({ width: 1.3, color: 0x450a0a });
  } else if (palette.headwear === 'headset') {
    g.moveTo(-10.5, -38).arc(0, -38, 10.5, Math.PI, 0).stroke({ width: 2.4, color: 0x22d3ee });
    g.circle(-10, -37, 3).fill(0x06b6d4);
    g.circle(10, -37, 3).fill(0x06b6d4);
  } else if (palette.headwear === 'cap') {
    g.roundRect(-8, -46, 16, 5, 3).fill(0x1f2937);
    g.rect(3, -44, 8, 2.5).fill(0x1f2937);
  }

  // Signature handheld props
  if (palette.prop === 'tray') {
    // Belya balancing brass tea tray with glowing mint tea glass!
    g.ellipse(13, -24, 9, 3.5).fill(0xfbbf24).stroke({ width: 1, color: 0x78350f });
    g.roundRect(10, -31, 5, 7, 1).fill(0xd97706);
  } else if (palette.prop === 'tongs') {
    // Abdo Walaa glowing coal tongs
    g.moveTo(9, -22).lineTo(17, -28).stroke({ width: 2, color: 0x94a3b8 });
    g.circle(18, -29, 3).fill(0xef4444);
  } else if (palette.prop === 'ledger') {
    g.roundRect(8, -26, 8, 10, 1.5).fill(0xfef3c7).stroke({ width: 1, color: 0x92400e });
  } else if (palette.prop === 'controller') {
    g.roundRect(7, -22, 9, 5, 2).fill(0xf8fafc).stroke({ width: 1, color: 0x3b82f6 });
  }

  container.addChild(g);
  return { container, usingSprite: false };
}
