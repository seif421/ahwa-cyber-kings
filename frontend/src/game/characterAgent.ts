// =============================================================================
// Egyptian Staff & Customer AI Agents (PixiJS v8)
// - Named Staff: المعلم حنفي، عبده ولعة، كابتن تامر، بلية
// - Named Customers: عم سيد دومينو، كريم فيفا، شادي فريمات، أحمد تفاحتين،
//   ميدو ستريم (VIP)، عم حسني كورة (+ dynamic crowd scaling with HQ & stations)
// - Smooth A* walking, ±3px walk-cycle hop & tilt, horizontal facing flip,
//   crisp Arabic nameplates & periodic Egyptian catchphrase bubbles
// =============================================================================

import { Container, Graphics, Text } from 'pixi.js';
import { CUSTOMER_LIST, STAFF_LIST, STATIONS_CONFIG } from '@shared/gameConfig';
import type {
  CharacterConfig,
  CharacterRole,
  CharacterSpriteKey,
  GameEventType,
  PlacedStation,
  StationType,
  ZoneType,
} from '@shared/types';
import { createCharacterVisual } from './assetLoader';
import { getIsoDepth, gridToScreen, type GridPoint } from './isoMath';
import {
  findNearestWalkable,
  findPath,
  getStationInteractionSpots,
  isCellWalkable,
  pickEntranceTile,
  pickRandomWalkableTile,
  type NavigationGrid,
} from './pathfinding';
import type { ParticleSystem } from './particles';

type AgentBehavior = 'walking' | 'using_station' | 'idle';

interface AgentProfile {
  key: string;
  nameAr: string;
  role: CharacterRole;
  spriteKey: CharacterSpriteKey;
  preferredZone: ZoneType;
  preferredStation: StationType;
  catchphrasesAr: string[];
  accentColor: string;
  isVip?: boolean;
  speed: number;
}

const EXTRA_CATCHPHRASES: Partial<Record<string, string[]>> = {
  belya: ['واحد شاي في الخمسينة!', 'شاي بالنعناع وصلحووو!'],
  kareem_fifa: ['الدراع بايظ!', 'الدراع بيلوّح يا كابتن!'],
  shady_fps: ['البنج 120 يا كابتن!', 'فين الفايبر يا جدعان؟'],
  ahmed_shisha: ['شيشة تفاحتين يا عبده!', 'غيّر الفحم يا عبده ولعة!'],
  am_sayed: ['واحد شاي في الخمسينة!', 'قفلناها بالبلاطة!'],
  am_hosny: ['جووون! علّي الصوت يا معلم!', 'يا سلام عالكورة!'],
};

const EXTRA_PATRONS: Array<Omit<AgentProfile, 'key' | 'role' | 'speed'>> = [
  {
    nameAr: 'زيزو طاولة',
    spriteKey: 'char_customer_ahwa',
    preferredZone: 'ahwa',
    preferredStation: 'domino_table',
    catchphrasesAr: ['واحد شاي في الخمسينة!', 'دور طاولة محبوسة يا معلم!'],
    accentColor: '#F59E0B',
  },
  {
    nameAr: 'طارق فايبر',
    spriteKey: 'char_customer_gamer',
    preferredZone: 'cyber',
    preferredStation: 'gaming_pc',
    catchphrasesAr: ['البنج 120 يا كابتن!', 'الجهاز ده نار!'],
    accentColor: '#06B6D4',
  },
  {
    nameAr: 'يوسف فيفا',
    spriteKey: 'char_customer_gamer',
    preferredZone: 'cyber',
    preferredStation: 'ps5_booth',
    catchphrasesAr: ['الدراع بايظ!', 'ماتش كمان على الـ PS5!'],
    accentColor: '#3B82F6',
  },
  {
    nameAr: 'هشام تفاحتين',
    spriteKey: 'char_customer_ahwa',
    preferredZone: 'ahwa',
    preferredStation: 'shisha_station',
    catchphrasesAr: ['شيشة تفاحتين يا عبده!', 'أحلى قعدة في مصر!'],
    accentColor: '#F43F5E',
  },
  {
    nameAr: 'محمود كورة',
    spriteKey: 'char_customer_ahwa',
    preferredZone: 'ahwa',
    preferredStation: 'match_tv',
    catchphrasesAr: ['الحكم ظلمنا!', 'شاي سريع قبل الشوط التاني!'],
    accentColor: '#22C55E',
  },
  {
    nameAr: 'إسلام رانك',
    spriteKey: 'char_customer_gamer',
    preferredZone: 'cyber',
    preferredStation: 'gaming_pc',
    catchphrasesAr: ['طلعت جراند ماستر!', 'الفريمات طيارة هنا!'],
    accentColor: '#8B5CF6',
  },
];

class CharacterAgent {
  public readonly profile: AgentProfile;
  public readonly root = new Container();

  private shadowGfx = new Graphics();
  private visualHolder = new Container();
  private nameplateContainer = new Container();
  private bubbleContainer = new Container();
  private bubbleBg = new Graphics();
  private bubbleText: Text;

  public gx: number;
  public gy: number;
  private path: GridPoint[] = [];
  private pathIdx = 0;
  private behavior: AgentBehavior = 'idle';
  private stateTimer = 0.5;
  private walkPhase = Math.random() * Math.PI * 2;
  private bubbleTimer = 0;
  private bubbleCooldown = 3 + Math.random() * 8;
  private targetStationId: string | null = null;
  private facingLeft = false;
  private usingSprite = false;

  constructor(profile: AgentProfile, startTile: GridPoint) {
    this.profile = profile;
    this.gx = startTile.gx;
    this.gy = startTile.gy;

    this.root.eventMode = 'none';

    // Ground contact shadow
    this.shadowGfx.ellipse(0, 2, 13, 6.5).fill({ color: 0x050816, alpha: 0.4 });
    this.root.addChild(this.shadowGfx);

    // Character body holder (flipped horizontally on walk direction)
    this.root.addChild(this.visualHolder);
    this.rebuildVisual();

    // Compact Arabic nameplate pill below feet
    this.buildNameplate();
    this.root.addChild(this.nameplateContainer);

    // Speech bubble (initially hidden)
    this.bubbleText = new Text({
      text: '',
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 11,
        fontWeight: '700',
        fill: 0x0f172a,
        align: 'center',
      },
    });
    this.bubbleText.anchor.set(0.5);
    this.bubbleContainer.addChild(this.bubbleBg, this.bubbleText);
    this.bubbleContainer.position.set(0, -68);
    this.bubbleContainer.visible = false;
    this.root.addChild(this.bubbleContainer);

    this.syncScreenPosition(0);
  }

  public rebuildVisual(): void {
    this.visualHolder.removeChildren();
    const res = createCharacterVisual(
      this.profile.spriteKey,
      this.profile.accentColor,
      this.profile.isVip,
    );
    this.visualHolder.addChild(res.container);
    this.usingSprite = res.usingSprite;
    this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
  }

  public isUsingSprite(): boolean {
    return this.usingSprite;
  }

  public isBubbleVisible(): boolean {
    return this.bubbleTimer > 0 && this.bubbleContainer.visible;
  }

  private buildNameplate(): void {
    const isStaff = this.profile.role === 'staff';
    const accent = parseInt(this.profile.accentColor.replace('#', ''), 16) || 0xf59e0b;

    const label = new Text({
      text: this.profile.isVip ? `👑 ${this.profile.nameAr}` : this.profile.nameAr,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 9.5,
        fontWeight: isStaff || this.profile.isVip ? '800' : '700',
        fill: this.profile.isVip ? 0xfde047 : isStaff ? 0xfef3c7 : 0xe2e8f0,
      },
    });
    label.anchor.set(0.5);

    const padX = 5;
    const w = Math.max(36, label.width + padX * 2);
    const h = 15;

    const pill = new Graphics();
    pill
      .roundRect(-w / 2, -h / 2, w, h, 7)
      .fill({ color: 0x0f172a, alpha: 0.78 })
      .stroke({ width: 1, color: accent, alpha: isStaff || this.profile.isVip ? 0.95 : 0.55 });

    this.nameplateContainer.addChild(pill, label);
    this.nameplateContainer.position.set(0, 12);
  }

  public showBubble(phrase: string, duration = 3.6): void {
    this.bubbleText.text = phrase;
    const padX = 9;
    const padY = 5;
    const w = Math.max(54, Math.min(185, this.bubbleText.width + padX * 2));
    const h = Math.max(22, this.bubbleText.height + padY * 2);

    this.bubbleBg.clear();
    this.bubbleBg
      .roundRect(-w / 2, -h / 2, w, h, 8)
      .fill({ color: 0xfffbeb, alpha: 0.96 })
      .stroke({ width: 1.5, color: 0xd97706, alpha: 0.95 });
    // Speech pointer triangle
    this.bubbleBg
      .poly([-5, h / 2 - 1, 5, h / 2 - 1, 0, h / 2 + 6])
      .fill({ color: 0xfffbeb, alpha: 0.96 });

    this.bubbleContainer.visible = true;
    this.bubbleContainer.alpha = 1;
    this.bubbleTimer = duration;
    this.bubbleCooldown = 7 + Math.random() * 10;
  }

  public update(
    dt: number,
    nav: NavigationGrid,
    stations: PlacedStation[],
    particles: ParticleSystem,
    activeEventType: GameEventType | null,
    canShowBubble: () => boolean,
  ): void {
    // Handle speech bubble timer
    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleContainer.visible = false;
      } else if (this.bubbleTimer < 0.4) {
        this.bubbleContainer.alpha = Math.max(0, this.bubbleTimer / 0.4);
      }
    } else {
      this.bubbleCooldown -= dt;
      if (this.bubbleCooldown <= 0) {
        if (canShowBubble()) {
          const phrase = this.pickCatchphrase(activeEventType);
          this.showBubble(phrase);
        } else {
          this.bubbleCooldown = 2 + Math.random() * 4;
        }
      }
    }

    // If standing on a tile that became blocked by a newly placed station, step out gracefully
    if (!isCellWalkable(nav, Math.round(this.gx), Math.round(this.gy))) {
      const safe = findNearestWalkable(nav, this.gx, this.gy, 5);
      if (safe) {
        this.gx = safe.gx;
        this.gy = safe.gy;
        this.path = [];
        this.behavior = 'idle';
        this.stateTimer = 0.2;
      }
    }

    if (this.behavior === 'walking') {
      this.updateWalking(dt, nav, stations);
    } else if (this.behavior === 'using_station') {
      this.stateTimer -= dt;
      // Subtle idle breathing bob while using station
      this.walkPhase += dt * 3.2;
      this.visualHolder.position.y = Math.sin(this.walkPhase) * 1.1;
      this.visualHolder.rotation = 0;

      if (this.stateTimer <= 0) {
        // Customers occasionally pop a small golden tip particle when finishing a session!
        if (this.profile.role === 'customer' && Math.random() < 0.42) {
          const screen = gridToScreen(this.gx + 0.5, this.gy + 0.5);
          const tip = this.profile.isVip ? 25 : 10;
          particles.spawnCoinBurst(screen.x, screen.y - 34, tip, 4);
        }
        this.behavior = 'idle';
        this.stateTimer = 0.6 + Math.random() * 1.4;
      }
    } else {
      // Idle -> pick next destination
      this.stateTimer -= dt;
      this.visualHolder.position.y = 0;
      this.visualHolder.rotation = 0;
      if (this.stateTimer <= 0) {
        this.pickNextTask(nav, stations, activeEventType);
      }
    }
  }

  private updateWalking(dt: number, nav: NavigationGrid, stations: PlacedStation[]): void {
    if (this.pathIdx >= this.path.length) {
      this.behavior = this.targetStationId ? 'using_station' : 'idle';
      this.stateTimer = this.targetStationId
        ? this.profile.role === 'staff'
          ? 2.8 + Math.random() * 2.5
          : 5.0 + Math.random() * 5.0
        : 1.0 + Math.random() * 2.0;

      // Face toward target station when arriving
      if (this.targetStationId) {
        const st = stations.find((s) => s.id === this.targetStationId);
        if (st) {
          const cfg = STATIONS_CONFIG[st.type];
          const targetScreen = gridToScreen(st.x + cfg.footprint.w * 0.5, st.y + cfg.footprint.h * 0.5);
          const myScreen = gridToScreen(this.gx + 0.5, this.gy + 0.5);
          this.facingLeft = targetScreen.x < myScreen.x;
          this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
        }
      }
      this.syncScreenPosition(0);
      return;
    }

    const next = this.path[this.pathIdx];
    const dx = next.gx - this.gx;
    const dy = next.gy - this.gy;
    const dist = Math.hypot(dx, dy);
    const step = this.profile.speed * dt;

    // Determine horizontal screen facing direction
    const screenDx = dx - dy;
    if (Math.abs(screenDx) > 0.01) {
      this.facingLeft = screenDx < 0;
      this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
    }

    if (dist <= step) {
      this.gx = next.gx;
      this.gy = next.gy;
      this.pathIdx += 1;
    } else {
      this.gx += (dx / dist) * step;
      this.gy += (dy / dist) * step;
    }

    // Smooth ±3px walk-cycle vertical hop + gentle tilt
    this.walkPhase += dt * 13;
    const hop = -Math.abs(Math.sin(this.walkPhase)) * 3.4;
    this.visualHolder.rotation = Math.sin(this.walkPhase) * 0.055;
    this.syncScreenPosition(hop);

    // If next cell suddenly got blocked, abort path gently
    if (this.pathIdx < this.path.length) {
      const upcoming = this.path[this.pathIdx];
      if (!isCellWalkable(nav, upcoming.gx, upcoming.gy)) {
        this.path = [];
        this.behavior = 'idle';
        this.stateTimer = 0.25;
      }
    }
  }

  private pickNextTask(
    nav: NavigationGrid,
    stations: PlacedStation[],
    activeEventType: GameEventType | null,
  ): void {
    const activeStations = stations.filter((s) => s.status !== 'building');

    let chosenStation: PlacedStation | null = null;

    // During match_rush, customers flock excitedly toward match_tv!
    if (activeEventType === 'match_rush' && this.profile.role === 'customer') {
      const tvs = activeStations.filter((s) => s.type === 'match_tv');
      if (tvs.length > 0 && Math.random() < 0.72) {
        chosenStation = tvs[Math.floor(Math.random() * tvs.length)];
      }
    }

    if (!chosenStation && activeStations.length > 0) {
      // Belya alternates between tea_bar and delivering to tables/cyber booths!
      if (this.profile.key === 'belya') {
        const teaBars = activeStations.filter((s) => s.type === 'tea_bar');
        const otherTables = activeStations.filter((s) => s.type !== 'tea_bar');
        const wasAtTea = activeStations.find((s) => s.id === this.targetStationId)?.type === 'tea_bar';
        const pool = wasAtTea && otherTables.length > 0 ? otherTables : teaBars.length > 0 ? teaBars : activeStations;
        chosenStation = pool[Math.floor(Math.random() * pool.length)];
      } else {
        // Prefer character's favorite station first, then preferred zone, then any active station
        const preferred = activeStations.filter((s) => s.type === this.profile.preferredStation);
        const zoneMatch = activeStations.filter(
          (s) => STATIONS_CONFIG[s.type]?.zone === this.profile.preferredZone,
        );

        if (preferred.length > 0 && Math.random() < 0.68) {
          chosenStation = preferred[Math.floor(Math.random() * preferred.length)];
        } else if (zoneMatch.length > 0 && Math.random() < 0.75) {
          chosenStation = zoneMatch[Math.floor(Math.random() * zoneMatch.length)];
        } else if (Math.random() < 0.8) {
          chosenStation = activeStations[Math.floor(Math.random() * activeStations.length)];
        }
      }
    }

    let destination: GridPoint | null = null;
    if (chosenStation) {
      const spots = getStationInteractionSpots(nav, chosenStation);
      if (spots.length > 0) {
        destination = spots[Math.floor(Math.random() * spots.length)];
        this.targetStationId = chosenStation.id;
      }
    }

    if (!destination) {
      this.targetStationId = null;
      destination = pickRandomWalkableTile(nav, this.profile.preferredZone);
    }

    if (!destination) {
      this.stateTimer = 1.5;
      return;
    }

    const newPath = findPath(nav, this.gx, this.gy, destination.gx, destination.gy);
    if (newPath.length > 0) {
      this.path = newPath;
      this.pathIdx = 0;
      this.behavior = 'walking';
    } else {
      this.behavior = this.targetStationId ? 'using_station' : 'idle';
      this.stateTimer = 2.0 + Math.random() * 2.5;
    }
  }

  private pickCatchphrase(activeEventType: GameEventType | null): string {
    if (activeEventType === 'power_cut' && Math.random() < 0.65) {
      return this.profile.role === 'staff'
        ? 'ثواني وهنشغّل المولد يا رجالة! ⚡'
        : 'النور قطع يا معلم! الماتش راح!';
    }
    if (activeEventType === 'match_rush' && Math.random() < 0.65) {
      return this.profile.role === 'staff'
        ? 'الشاي والطلبات شغالة نار وقت الماتش! ⚽'
        : 'جوووون! علّي الصوت يا معلم! ⚽';
    }

    const extras = EXTRA_CATCHPHRASES[this.profile.key] ?? [];
    const pool = [...extras, ...this.profile.catchphrasesAr];
    return pool[Math.floor(Math.random() * pool.length)] ?? 'أحلى قعدة!';
  }

  private syncScreenPosition(hopOffsetY: number): void {
    const pos = gridToScreen(this.gx + 0.5, this.gy + 0.5);
    this.root.position.set(pos.x, pos.y);
    this.visualHolder.position.y = hopOffsetY;
    this.root.zIndex = getIsoDepth(this.gx + 0.5, this.gy + 0.5);
  }

  public destroy(): void {
    this.root.destroy({ children: true });
  }
}

// =============================================================================
// CharacterManager — Synchronizes Staff & Dynamic Customers with Café State
// =============================================================================

export class CharacterManager {
  private agents = new Map<string, CharacterAgent>();
  private parentLayer: Container;

  constructor(parentLayer: Container) {
    this.parentLayer = parentLayer;
  }

  private toProfile(cfg: CharacterConfig): AgentProfile {
    return {
      key: cfg.id,
      nameAr: cfg.nameAr,
      role: cfg.role,
      spriteKey: cfg.spriteKey,
      preferredZone: cfg.preferredZone,
      preferredStation: cfg.preferredStation,
      catchphrasesAr: cfg.catchphrasesAr,
      accentColor: cfg.accentColor,
      isVip: cfg.isVip,
      speed: cfg.id === 'belya' ? 2.65 : cfg.role === 'staff' ? 1.85 : 1.5 + Math.random() * 0.4,
    };
  }

  /**
   * Reconcile the active set of Egyptian staff & customers whenever HQ level,
   * placed stations, or live event state changes.
   */
  public syncRoster(
    hqLevel: number,
    stations: PlacedStation[],
    nav: NavigationGrid,
    activeEventType: GameEventType | null,
  ): void {
    const desired = new Map<string, AgentProfile>();

    // 1. Always spawn core Egyptian Staff (المعلم حنفي، عبده ولعة، كابتن تامر، بلية)
    for (const staff of STAFF_LIST) {
      if (staff.unlockHqLevel <= hqLevel) {
        desired.set(staff.id, this.toProfile(staff));
      }
    }

    // 2. Scale customer count dynamically with HQ level, placed stations, and match_rush!
    const activeStationCount = stations.filter((s) => s.status !== 'building').length;
    const rushBonus = activeEventType === 'match_rush' ? 4 : 0;
    const targetCustomerCount = Math.min(
      12,
      Math.max(4, Math.floor(2 + hqLevel * 1.4 + activeStationCount * 0.65) + rushBonus),
    );

    // Add named Egyptian customers first
    const unlockedNamed = CUSTOMER_LIST.filter((c) => c.unlockHqLevel <= hqLevel || rushBonus > 0);
    let addedCustomers = 0;

    for (const cust of unlockedNamed) {
      if (addedCustomers >= targetCustomerCount) break;
      desired.set(cust.id, this.toProfile(cust));
      addedCustomers += 1;
    }

    // Fill additional crowd slots with extra regulars when café grows big or during match rush
    for (let i = 0; i < EXTRA_PATRONS.length && addedCustomers < targetCustomerCount; i++) {
      const extra = EXTRA_PATRONS[i];
      const key = `extra_patron_${i}`;
      desired.set(key, {
        ...extra,
        key,
        role: 'customer',
        speed: 1.45 + (i % 3) * 0.18,
      });
      addedCustomers += 1;
    }

    // Remove agents no longer in desired roster
    for (const [key, agent] of this.agents.entries()) {
      if (!desired.has(key)) {
        this.parentLayer.removeChild(agent.root);
        agent.destroy();
        this.agents.delete(key);
      }
    }

    // Spawn newly added agents at appropriate tiles (staff near preferred stations, customers at entrance)
    for (const [key, profile] of desired.entries()) {
      if (this.agents.has(key)) continue;

      let spawnTile: GridPoint | null = null;
      if (profile.role === 'staff') {
        const home = stations.find((s) => s.type === profile.preferredStation);
        if (home) {
          const spots = getStationInteractionSpots(nav, home);
          if (spots.length > 0) spawnTile = spots[0];
        }
        if (!spawnTile) {
          spawnTile = pickRandomWalkableTile(nav, profile.preferredZone);
        }
      } else {
        // Initial burst: scatter inside café; subsequent spawns walk in from entrance
        spawnTile =
          this.agents.size < 6
            ? pickRandomWalkableTile(nav, profile.preferredZone)
            : pickEntranceTile(nav);
      }

      const startTile = spawnTile ?? pickEntranceTile(nav);
      const agent = new CharacterAgent(profile, startTile);
      this.agents.set(key, agent);
      this.parentLayer.addChild(agent.root);
    }
  }

  /**
   * Hot-upgrade procedural fallback visuals once manifest textures finish loading.
   */
  public refreshVisuals(): void {
    for (const agent of this.agents.values()) {
      if (!agent.isUsingSprite()) {
        agent.rebuildVisual();
      }
    }
  }

  public update(
    dt: number,
    nav: NavigationGrid,
    stations: PlacedStation[],
    particles: ParticleSystem,
    activeEventType: GameEventType | null,
  ): void {
    let activeBubbles = 0;
    for (const agent of this.agents.values()) {
      if (agent.isBubbleVisible()) activeBubbles += 1;
    }

    const canShowBubble = () => {
      if (activeBubbles >= 2) return false;
      activeBubbles += 1;
      return true;
    };

    for (const agent of this.agents.values()) {
      agent.update(dt, nav, stations, particles, activeEventType, canShowBubble);
    }
  }

  public destroy(): void {
    for (const agent of this.agents.values()) {
      this.parentLayer.removeChild(agent.root);
      agent.destroy();
    }
    this.agents.clear();
  }
}
