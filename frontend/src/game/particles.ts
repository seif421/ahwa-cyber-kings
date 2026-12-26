// =============================================================================
// Object-Pooled Ambient & Burst VFX Particle System (PixiJS v8)
// - Rising shisha smoke puffs over shisha_station
// - Rising mint tea steam over tea_bar
// - Pulsing RGB neon glow over gaming_pc / ps5_booth / fiber_router
// - Golden coin bursts & floating "+جنيه" labels
// - Power-cut sparks, match-rush confetti, construction puffs
// =============================================================================

import { Container, Graphics, Text } from 'pixi.js';
import { STATIONS_CONFIG } from '@shared/gameConfig';
import type { GameEventType, PlacedStation } from '@shared/types';
import { getFootprintCenterScreen } from './isoMath';

type ParticleKind = 'smoke' | 'steam' | 'coin' | 'spark' | 'confetti' | 'dust' | 'star';

interface PooledParticle {
  active: boolean;
  kind: ParticleKind;
  gfx: Graphics;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  lifetime: number;
  startScale: number;
  endScale: number;
  baseAlpha: number;
  swayPhase: number;
  swayAmp: number;
  spinSpeed: number;
}

interface FloatingLabel {
  active: boolean;
  text: Text;
  x: number;
  y: number;
  vy: number;
  age: number;
  lifetime: number;
}

const POOL_SIZE = 260;
const LABEL_POOL_SIZE = 24;

const RGB_NEON_COLORS = [0x06b6d4, 0xa855f7, 0xec4899, 0x22d3ee, 0x3b82f6];
const CONFETTI_COLORS = [0x22c55e, 0xfacc15, 0xffffff, 0x10b981, 0xf59e0b];
const FIGHT_STAR_COLORS = [0xef4444, 0xf97316, 0xfacc15, 0xfef08a];
const FIGHT_DUST_COLORS = [0xfef3c7, 0xfde68a, 0xd6d3d1, 0xfecaca];
const CALM_PEACE_COLORS = [0x22c55e, 0x10b981, 0x38bdf8, 0xfacc15, 0xffffff];

export class ParticleSystem {
  /** Ambient floor-level neon glow layer (rendered beneath stations/characters) */
  public readonly underLayer = new Container();
  /** Foreground smoke, steam, coin bursts, and floating Arabic "+جنيه" labels */
  public readonly overLayer = new Container();

  private pool: PooledParticle[] = [];
  private labels: FloatingLabel[] = [];
  private neonGlowGfx = new Graphics();
  private emitTimers = new Map<string, number>();
  private elapsed = 0;

  constructor() {
    this.underLayer.addChild(this.neonGlowGfx);
    this.underLayer.eventMode = 'none';
    this.overLayer.eventMode = 'none';

    for (let i = 0; i < POOL_SIZE; i++) {
      const gfx = new Graphics();
      gfx.visible = false;
      this.overLayer.addChild(gfx);
      this.pool.push({
        active: false,
        kind: 'smoke',
        gfx,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        age: 0,
        lifetime: 1,
        startScale: 1,
        endScale: 1,
        baseAlpha: 1,
        swayPhase: 0,
        swayAmp: 0,
        spinSpeed: 0,
      });
    }

    for (let i = 0; i < LABEL_POOL_SIZE; i++) {
      const text = new Text({
        text: '',
        resolution: 2,
        style: {
          fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
          fontSize: 16,
          fontWeight: '800',
          fill: 0xfde047,
          stroke: { color: 0x1c1917, width: 4 },
        },
      });
      text.anchor.set(0.5);
      text.visible = false;
      this.overLayer.addChild(text);
      this.labels.push({
        active: false,
        text,
        x: 0,
        y: 0,
        vy: -36,
        age: 0,
        lifetime: 1.4,
      });
    }
  }

  private acquireParticle(): PooledParticle | null {
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) return this.pool[i];
    }
    return null;
  }

  private spawnParticle(
    kind: ParticleKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    lifetime: number,
    opts: {
      color?: number;
      radius?: number;
      gravity?: number;
      startScale?: number;
      endScale?: number;
      baseAlpha?: number;
      swayAmp?: number;
      spinSpeed?: number;
    } = {},
  ): void {
    const p = this.acquireParticle();
    if (!p) return;

    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.gravity = opts.gravity ?? 0;
    p.age = 0;
    p.lifetime = lifetime;
    p.startScale = opts.startScale ?? 0.6;
    p.endScale = opts.endScale ?? 1.4;
    p.baseAlpha = opts.baseAlpha ?? 0.85;
    p.swayPhase = Math.random() * Math.PI * 2;
    p.swayAmp = opts.swayAmp ?? 0;
    p.spinSpeed = opts.spinSpeed ?? 0;

    const g = p.gfx;
    g.clear();
    g.rotation = 0;

    const r = opts.radius ?? 6;
    const col = opts.color ?? 0xffffff;

    if (kind === 'smoke') {
      g.circle(0, 0, r).fill({ color: col, alpha: 0.45 });
      g.circle(r * 0.35, -r * 0.25, r * 0.65).fill({ color: 0xf8fafc, alpha: 0.35 });
    } else if (kind === 'steam') {
      g.ellipse(0, 0, r * 0.65, r * 1.1).fill({ color: 0xfef3c7, alpha: 0.45 });
    } else if (kind === 'coin') {
      g.circle(0, 0, r).fill(0xfacc15).stroke({ width: 1.5, color: 0xb45309 });
      g.circle(0, 0, r * 0.55).fill(0xfef08a);
    } else if (kind === 'spark') {
      g.poly([0, -r, r * 0.45, 0, 0, r, -r * 0.45, 0]).fill(col);
    } else if (kind === 'confetti') {
      g.roundRect(-r, -r * 0.5, r * 2, r, 1).fill(col);
    } else if (kind === 'star') {
      const pts: number[] = [];
      const spikes = 5;
      for (let s = 0; s < spikes * 2; s++) {
        const rad = s % 2 === 0 ? r : r * 0.44;
        const a = (Math.PI * s) / spikes - Math.PI * 0.5;
        pts.push(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      g.poly(pts).fill(col).stroke({ width: 1.3, color: 0x7f1d1d, alpha: 0.9 });
    } else {
      g.circle(0, 0, r).fill({ color: col, alpha: 0.55 });
    }

    g.position.set(x, y);
    g.scale.set(p.startScale);
    g.alpha = p.baseAlpha;
    g.visible = true;
  }

  /**
   * Spawn a floating Arabic "+XXX جنيه" label rising smoothly from (x, y).
   */
  public spawnFloatingText(
    x: number,
    y: number,
    message: string,
    color = 0xfde047,
  ): void {
    for (let i = 0; i < this.labels.length; i++) {
      const slot = this.labels[i];
      if (!slot.active) {
        slot.active = true;
        slot.x = x;
        slot.y = y;
        slot.vy = -42;
        slot.age = 0;
        slot.lifetime = 1.45;
        slot.text.text = message;
        slot.text.style.fill = color;
        slot.text.position.set(x, y);
        slot.text.alpha = 1;
        slot.text.scale.set(0.85);
        slot.text.visible = true;
        return;
      }
    }
  }

  /**
   * Celebratory golden coin fountain + "+جنيه" text burst.
   */
  public spawnCoinBurst(x: number, y: number, amount?: number, count = 12): void {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.4;
      const speed = 75 + Math.random() * 95;
      this.spawnParticle(
        'coin',
        x + (Math.random() - 0.5) * 14,
        y + (Math.random() - 0.5) * 8,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 30,
        0.75 + Math.random() * 0.35,
        {
          radius: 5.5,
          gravity: 280,
          startScale: 0.9,
          endScale: 0.5,
          baseAlpha: 1,
          spinSpeed: (Math.random() - 0.5) * 10,
        },
      );
    }

    if (amount && amount > 0) {
      this.spawnFloatingText(x, y - 16, `+${Math.round(amount).toLocaleString('en-US')} جنيه`, 0xfde047);
    }
  }

  /**
   * Electric sparks burst when restoring power during a power_cut event.
   */
  public spawnSparkBurst(x: number, y: number): void {
    for (let i = 0; i < 18; i++) {
      const angle = (Math.PI * 2 * i) / 18 + (Math.random() - 0.5) * 0.25;
      const speed = 70 + Math.random() * 110;
      const col = i % 2 === 0 ? 0xfef08a : 0x38bdf8;
      this.spawnParticle(
        'spark',
        x,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed,
        0.5 + Math.random() * 0.3,
        {
          color: col,
          radius: 6.5,
          gravity: 110,
          startScale: 1.1,
          endScale: 0.2,
          baseAlpha: 1,
          spinSpeed: 8,
        },
      );
    }
    this.spawnFloatingText(x, y - 28, '⚡ النور رجع!', 0x38bdf8);
  }

  /**
   * Stadium green/gold confetti burst for match_rush resolution.
   */
  public spawnMatchConfetti(x: number, y: number): void {
    for (let i = 0; i < 24; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.9;
      const speed = 90 + Math.random() * 130;
      const col = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
      this.spawnParticle(
        'confetti',
        x + (Math.random() - 0.5) * 20,
        y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 40,
        1.0 + Math.random() * 0.5,
        {
          color: col,
          radius: 5,
          gravity: 190,
          startScale: 1,
          endScale: 0.7,
          baseAlpha: 1,
          spinSpeed: (Math.random() - 0.5) * 12,
        },
      );
    }
    this.spawnFloatingText(x, y - 28, '⚽ جوووون! مكافأة الماتش!', 0x4ade80);
  }

  /**
   * Warm golden dust burst when placing or moving a station.
   */
  public spawnBuildBurst(x: number, y: number): void {
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const speed = 35 + Math.random() * 45;
      this.spawnParticle(
        'dust',
        x + Math.cos(angle) * 14,
        y + Math.sin(angle) * 7,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed * 0.5 - 12,
        0.55 + Math.random() * 0.25,
        {
          color: 0xfde68a,
          radius: 7,
          startScale: 0.7,
          endScale: 1.7,
          baseAlpha: 0.7,
        },
      );
    }
  }

  /**
   * Celebratory coin + spark + XP/combo burst when serving a customer order on the map.
   */
  public spawnOrderServeBurst(
    x: number,
    y: number,
    combo: number,
    accentColor = 0xfacc15,
  ): void {
    const coinCount = Math.min(16, 8 + combo * 2);
    for (let i = 0; i < coinCount; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.5;
      const speed = 75 + Math.random() * 90;
      this.spawnParticle(
        'coin',
        x + (Math.random() - 0.5) * 16,
        y - 12 + (Math.random() - 0.5) * 8,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 35,
        0.72 + Math.random() * 0.3,
        {
          radius: 5.5,
          gravity: 270,
          startScale: 0.95,
          endScale: 0.5,
          baseAlpha: 1,
          spinSpeed: (Math.random() - 0.5) * 12,
        },
      );
    }

    const sparkCount = Math.min(14, 6 + combo * 2);
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.3;
      const speed = 55 + Math.random() * 75;
      this.spawnParticle(
        'spark',
        x,
        y - 26,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 18,
        0.48 + Math.random() * 0.25,
        {
          color: i % 2 === 0 ? accentColor : 0xfef08a,
          radius: 6,
          gravity: 90,
          startScale: 1.05,
          endScale: 0.25,
          baseAlpha: 1,
          spinSpeed: 9,
        },
      );
    }

    const comboTag = combo > 1 ? ` 🔥x${combo}` : '';
    this.spawnFloatingText(x, y - 42, `🪙 +XP خدمة سريعة!${comboTag}`, 0xfde047);
  }

  /**
   * Comical brawl cloud of swirling dust, anger sparks, and cartoon boxing stars
   * spawned repeatedly around fighting customers on the café floor.
   */
  public spawnFightDustBurst(x: number, y: number, showImpactText = false): void {
    // Swirling brawl dust puffs
    for (let i = 0; i < 9; i++) {
      const angle = (Math.PI * 2 * i) / 9 + (Math.random() - 0.5) * 0.45;
      const speed = 28 + Math.random() * 48;
      const col = FIGHT_DUST_COLORS[i % FIGHT_DUST_COLORS.length];
      this.spawnParticle(
        'dust',
        x + (Math.random() - 0.5) * 26,
        y + (Math.random() - 0.5) * 14,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed * 0.65 - 18,
        0.52 + Math.random() * 0.28,
        {
          color: col,
          radius: 7.5 + Math.random() * 3.5,
          startScale: 0.55,
          endScale: 1.75,
          baseAlpha: 0.78,
          swayAmp: 8,
          spinSpeed: (Math.random() - 0.5) * 6,
        },
      );
    }

    // Comic red/gold boxing stars bursting outward
    for (let i = 0; i < 6; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.4;
      const speed = 62 + Math.random() * 82;
      const col = FIGHT_STAR_COLORS[i % FIGHT_STAR_COLORS.length];
      this.spawnParticle(
        'star',
        x + (Math.random() - 0.5) * 20,
        y - 10 + (Math.random() - 0.5) * 10,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 22,
        0.55 + Math.random() * 0.25,
        {
          color: col,
          radius: 6.5 + Math.random() * 2.5,
          gravity: 170,
          startScale: 1.15,
          endScale: 0.3,
          baseAlpha: 1,
          spinSpeed: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6),
        },
      );
    }

    // Sharp fiery anger sparks
    for (let i = 0; i < 5; i++) {
      const angle = (Math.PI * 2 * i) / 5 + Math.random() * 0.6;
      const speed = 50 + Math.random() * 65;
      this.spawnParticle(
        'spark',
        x + (Math.random() - 0.5) * 16,
        y - 14,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 16,
        0.38 + Math.random() * 0.22,
        {
          color: i % 2 === 0 ? 0xef4444 : 0xfde047,
          radius: 6,
          gravity: 80,
          startScale: 1.1,
          endScale: 0.2,
          baseAlpha: 1,
          spinSpeed: 11,
        },
      );
    }

    if (showImpactText) {
      const impacts = ['💥 خناقة!', '🥊 طخ!', '💢 بوم!', '⚡ اهدوا يا جدعان!'];
      const label = impacts[Math.floor(Math.random() * impacts.length)];
      this.spawnFloatingText(x, y - 34, label, 0xfca5a5);
    }
  }

  /**
   * Celebratory calm/peace burst when the café boss breaks up a customer fight
   * and normal café business immediately resumes.
   */
  public spawnFightCalmBurst(x: number, y: number): void {
    // Cheerful emerald/gold/sky peace confetti fountain
    for (let i = 0; i < 20; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.9;
      const speed = 78 + Math.random() * 110;
      const col = CALM_PEACE_COLORS[i % CALM_PEACE_COLORS.length];
      this.spawnParticle(
        'confetti',
        x + (Math.random() - 0.5) * 28,
        y - 8,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 36,
        0.95 + Math.random() * 0.45,
        {
          color: col,
          radius: 5.2,
          gravity: 165,
          startScale: 1.0,
          endScale: 0.65,
          baseAlpha: 1,
          spinSpeed: (Math.random() - 0.5) * 11,
        },
      );
    }

    // Radiating emerald & golden peace sparkles
    for (let i = 0; i < 12; i++) {
      const angle = (Math.PI * 2 * i) / 12;
      const speed = 52 + Math.random() * 58;
      this.spawnParticle(
        'spark',
        x,
        y - 16,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 12,
        0.65 + Math.random() * 0.25,
        {
          color: i % 2 === 0 ? 0x4ade80 : 0xfef08a,
          radius: 6.5,
          gravity: 40,
          startScale: 1.15,
          endScale: 0.25,
          baseAlpha: 1,
          spinSpeed: 7,
        },
      );
    }

    // Soft mint clearing puffs
    for (let i = 0; i < 6; i++) {
      const angle = (Math.PI * 2 * i) / 6;
      this.spawnParticle(
        'dust',
        x + Math.cos(angle) * 16,
        y + Math.sin(angle) * 8,
        Math.cos(angle) * 30,
        -22 - Math.random() * 14,
        0.7,
        {
          color: 0xa7f3d0,
          radius: 7,
          startScale: 0.6,
          endScale: 1.6,
          baseAlpha: 0.65,
        },
      );
    }

    this.spawnFloatingText(x, y - 36, '🤝 اتفضّت الخناقة! الشغل رجع!', 0x4ade80);
  }

  /**
   * Advance all active particles, floating labels, ambient station emitters, and RGB neon glows.
   */
  public update(
    dt: number,
    stations: PlacedStation[],
    neonTheme: boolean,
    activeEventType: GameEventType | null,
  ): void {
    this.elapsed += dt;
    const isPowerCut = activeEventType === 'power_cut';

    // 1. Redraw ambient pulsing RGB neon floor halos under cyber stations
    this.neonGlowGfx.clear();
    if (!isPowerCut) {
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        if (st.status === 'building') continue;
        if (st.type !== 'gaming_pc' && st.type !== 'ps5_booth' && st.type !== 'fiber_router') {
          continue;
        }
        const cfg = STATIONS_CONFIG[st.type];
        const center = getFootprintCenterScreen(st.x, st.y, cfg.footprint.w, cfg.footprint.h);
        const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * (neonTheme ? 4.2 : 2.6) + i * 1.4);
        const colorIdx = neonTheme
          ? Math.floor(this.elapsed * 1.4 + i) % RGB_NEON_COLORS.length
          : st.type === 'ps5_booth'
            ? 4
            : st.type === 'fiber_router'
              ? 3
              : 0;
        const glowColor = RGB_NEON_COLORS[colorIdx];
        const rx = (cfg.footprint.w + cfg.footprint.h) * 26;
        const ry = rx * 0.5;
        const baseAlpha = neonTheme ? 0.24 + pulse * 0.18 : 0.12 + pulse * 0.1;

        this.neonGlowGfx.ellipse(center.x, center.y + 4, rx, ry).fill({
          color: glowColor,
          alpha: baseAlpha,
        });
        if (neonTheme) {
          this.neonGlowGfx.ellipse(center.x, center.y + 4, rx * 0.72, ry * 0.72).stroke({
            width: 2,
            color: RGB_NEON_COLORS[(colorIdx + 2) % RGB_NEON_COLORS.length],
            alpha: 0.35 + pulse * 0.3,
          });
        }
      }
    }

    // 2. Ambient emitters per station (shisha smoke, mint tea steam, construction dust)
    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const cfg = STATIONS_CONFIG[st.type];
      if (!cfg) continue;

      const timerKey = st.id;
      const nextTimer = (this.emitTimers.get(timerKey) ?? Math.random() * 0.4) - dt;
      if (nextTimer > 0) {
        this.emitTimers.set(timerKey, nextTimer);
        continue;
      }

      const center = getFootprintCenterScreen(st.x, st.y, cfg.footprint.w, cfg.footprint.h);
      const isUpgrading =
        st.status === 'building' ||
        st.status === 'upgrading' ||
        (st.upgradeEndsAt !== null && Date.parse(st.upgradeEndsAt) > Date.now());

      if (isUpgrading) {
        this.emitTimers.set(timerKey, 0.38 + Math.random() * 0.25);
        this.spawnParticle(
          'dust',
          center.x + (Math.random() - 0.5) * 34,
          center.y - 10 + (Math.random() - 0.5) * 14,
          (Math.random() - 0.5) * 18,
          -18 - Math.random() * 14,
          0.85,
          {
            color: 0xfbbf24,
            radius: 5.5,
            startScale: 0.5,
            endScale: 1.5,
            baseAlpha: 0.65,
          },
        );
      } else if (st.type === 'shisha_station') {
        this.emitTimers.set(timerKey, 0.34 + Math.random() * 0.22);
        this.spawnParticle(
          'smoke',
          center.x + (Math.random() - 0.5) * 16,
          center.y - 34,
          (Math.random() - 0.5) * 8,
          -20 - Math.random() * 10,
          1.9 + Math.random() * 0.6,
          {
            color: 0xe2e8f0,
            radius: 7.5,
            startScale: 0.45,
            endScale: 2.0,
            baseAlpha: 0.58,
            swayAmp: 12,
          },
        );
      } else if (st.type === 'tea_bar') {
        this.emitTimers.set(timerKey, 0.28 + Math.random() * 0.2);
        this.spawnParticle(
          'steam',
          center.x - 6 + (Math.random() - 0.5) * 24,
          center.y - 38,
          (Math.random() - 0.5) * 5,
          -24 - Math.random() * 10,
          1.35 + Math.random() * 0.4,
          {
            color: 0xfef9c3,
            radius: 5,
            startScale: 0.4,
            endScale: 1.5,
            baseAlpha: 0.55,
            swayAmp: 7,
          },
        );
      } else {
        this.emitTimers.set(timerKey, 1.5);
      }
    }

    // 3. Step pooled particles
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.lifetime) {
        p.active = false;
        p.gfx.visible = false;
        continue;
      }

      const t = p.age / p.lifetime;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      const swayX = p.swayAmp > 0 ? Math.sin(this.elapsed * 2.8 + p.swayPhase) * p.swayAmp * t : 0;
      p.gfx.position.set(p.x + swayX, p.y);
      p.gfx.scale.set(p.startScale + (p.endScale - p.startScale) * t);
      p.gfx.rotation += p.spinSpeed * dt;

      // Smooth fade-in then fade-out envelope
      const fadeIn = Math.min(1, t * 5);
      const fadeOut = 1 - Math.pow(t, 1.6);
      p.gfx.alpha = p.baseAlpha * fadeIn * fadeOut;
    }

    // 4. Step floating Arabic text labels
    for (let i = 0; i < this.labels.length; i++) {
      const slot = this.labels[i];
      if (!slot.active) continue;

      slot.age += dt;
      if (slot.age >= slot.lifetime) {
        slot.active = false;
        slot.text.visible = false;
        continue;
      }

      const t = slot.age / slot.lifetime;
      slot.y += slot.vy * dt * (1 - t * 0.45);
      slot.text.position.set(slot.x, slot.y);
      const pop = t < 0.15 ? 0.8 + (t / 0.15) * 0.3 : 1.1 - t * 0.1;
      slot.text.scale.set(pop);
      slot.text.alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
    }
  }

  public destroy(): void {
    this.emitTimers.clear();
    this.underLayer.destroy({ children: true });
    this.overLayer.destroy({ children: true });
  }
}
