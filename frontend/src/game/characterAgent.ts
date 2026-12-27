// =============================================================================
// Egyptian Staff & Customer AI Agents (PixiJS v8)
// - Named Staff: المعلم حنفي، عبده ولعة، كابتن تامر، بلية
// - Named Customers: عم سيد دومينو، كريم فيفا، شادي فريمات، أحمد تفاحتين،
//   ميدو ستريم (VIP)، عم حسني كورة (+ dynamic crowd scaling with HQ & stations)
// - Smooth A* walking, ±3px walk-cycle hop & tilt, horizontal facing flip,
//   crisp Arabic nameplates, large ~5.2s readable Egyptian speech bubbles,
//   and interactive tap-to-serve Customer Orders ("طلبات الزباين")!
// =============================================================================

import { Container, Graphics, Text } from 'pixi.js';
import { CUSTOMER_LIST, STAFF_LIST, STATIONS_CONFIG } from '@shared/gameConfig';
import type {
  CharacterConfig,
  CharacterRole,
  CharacterSpriteKey,
  CustomerOrderType,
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

export type { CustomerOrderType };

export interface ServedCustomerOrder {
  orderType: CustomerOrderType;
  combo: number;
  worldX: number;
  worldY: number;
}

export interface FightVisualAnchor {
  midX: number;
  midY: number;
  radiusX: number;
  radiusY: number;
  brawling: boolean;
}

type AgentBehavior = 'walking' | 'using_station' | 'idle' | 'fighting_approach' | 'fighting';
type BubbleTheme = 'default' | 'happy' | 'angry';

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

interface ActiveCustomerOrder {
  type: CustomerOrderType;
  remaining: number;
  duration: number;
  halfW: number;
  halfH: number;
  pulsePhase: number;
}

interface OrderVisualMeta {
  labelAr: string;
  borderColor: number;
  bgColor: number;
  glowColor: number;
}

const ORDER_META: Record<CustomerOrderType, OrderVisualMeta> = {
  tea: {
    labelAr: '☕ شاي بالنعناع',
    borderColor: 0xf59e0b,
    bgColor: 0x451a03,
    glowColor: 0xfde68a,
  },
  shisha: {
    labelAr: '💨 فحم شيشة',
    borderColor: 0xf43f5e,
    bgColor: 0x4c0519,
    glowColor: 0xfecdd3,
  },
  gaming: {
    labelAr: '🎮 شحن PS5',
    borderColor: 0x3b82f6,
    bgColor: 0x172554,
    glowColor: 0xbfdbfe,
  },
  router: {
    labelAr: '🔌 صلح اللاج',
    borderColor: 0x06b6d4,
    bgColor: 0x083344,
    glowColor: 0xa5f3fc,
  },
  vip_snack: {
    labelAr: '🧃 عصير قصب',
    borderColor: 0x10b981,
    bgColor: 0x022c22,
    glowColor: 0xa7f3d0,
  },
};

const SERVE_THANK_YOU_PHRASES = [
  'تسلم إيدك يا معلم! 💛',
  'أحلى خدمة في مصر! ⭐',
  'مظبوطة على الشعرة! 👌',
  'عاش يا بطل، بقشيشك جاهز! 🔥',
  'يا سلام عالروْقان! ✨',
];

const ORDER_EXPIRED_PHRASES = [
  'الشاي برد يا معلم! 😅',
  'طولت علينا يا كابتن!',
  'فين الطلب يا بلية؟',
];

const FIGHT_SHOUT_PHRASES = [
  'بطّل غش في الدومينو!',
  'ده الكرسي بتاعي يا كابتن!',
  'النت فصل بسببك!',
  'تعالى لي برّه!',
  'الدراع بايظ بسببك يا عم!',
  'شديت فيشة الراوتر ليه؟!',
];

const FIGHT_RECONCILE_PHRASES: [string, string] = [
  'حقك عليّا يا معلم 🤝',
  'صلّي على النبي، الشغل رجع!',
];

const FIGHT_SPECTATOR_PHRASES = [
  'يا ساتر! فضّوها يا جدعان! 😱',
  'الشغل واقف بسبب الخناقة! 🛑',
  'صلّوا على النبي يا شباب!',
  'حوش يا معلم حنفي! 😰',
];

const FIGHT_INTERVAL_MIN_SEC = 300;
const FIGHT_INTERVAL_MAX_SEC = 300;

const BUBBLE_DEFAULT_DURATION = 5.2; // ~5.2 seconds visibility
const BUBBLE_FADE_IN_SEC = 0.28;
const BUBBLE_FADE_OUT_SEC = 0.55;
const COMBO_WINDOW_SEC = 12;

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
  {
    nameAr: 'أشرف شاي',
    spriteKey: 'char_customer_ahwa',
    preferredZone: 'ahwa',
    preferredStation: 'tea_bar',
    catchphrasesAr: ['كوباية شاي بالنعناع ترد الروح!', 'أحلى قهوة في الحتة!'],
    accentColor: '#EAB308',
  },
  {
    nameAr: 'مازن فريمات',
    spriteKey: 'char_customer_gamer',
    preferredZone: 'cyber',
    preferredStation: 'gaming_pc',
    catchphrasesAr: ['السيرفر طلقة هنا!', 'مين يدخل رانك؟'],
    accentColor: '#A855F7',
  },
];

class CharacterAgent {
  public readonly profile: AgentProfile;
  public readonly root = new Container();

  private shadowGfx = new Graphics();
  private orderRingGfx = new Graphics();
  private visualHolder = new Container();
  private nameplateContainer = new Container();

  // Speech bubble (larger, high-res, ~5.2s duration)
  private bubbleContainer = new Container();
  private bubbleBg = new Graphics();
  private bubbleText: Text;
  private bubbleDuration = BUBBLE_DEFAULT_DURATION;
  private bubbleAge = 0;
  private bubbleTimer = 0;
  private bubbleCooldown = 1.5 + Math.random() * 5.5;

  // Interactive tap-to-serve Customer Order bubble
  private orderContainer = new Container();
  private orderBg = new Graphics();
  private orderTimerBar = new Graphics();
  private orderText: Text;
  private activeOrder: ActiveCustomerOrder | null = null;

  public gx: number;
  public gy: number;
  private path: GridPoint[] = [];
  private pathIdx = 0;
  private behavior: AgentBehavior = 'idle';
  private stateTimer = 0.5;
  private walkPhase = Math.random() * Math.PI * 2;
  private targetStationId: string | null = null;
  private facingLeft = false;
  private usingSprite = false;

  // Customer Fight ("خناقة في القهوة") state
  private fightSide: 'left' | 'right' | null = null;
  private fightPhase = 0;
  private fightTargetTile: GridPoint | null = null;
  private bubbleHalfW = 54;
  private bubbleHalfH = 20;

  constructor(profile: AgentProfile, startTile: GridPoint) {
    this.profile = profile;
    this.gx = startTile.gx;
    this.gy = startTile.gy;

    this.root.eventMode = 'none';

    // Ground contact shadow + glowing order ring under feet
    this.shadowGfx.ellipse(0, 2, 13, 6.5).fill({ color: 0x050816, alpha: 0.4 });
    this.root.addChild(this.orderRingGfx, this.shadowGfx);

    // Character body holder (flipped horizontally on walk direction)
    this.root.addChild(this.visualHolder);
    this.rebuildVisual();

    // Compact Arabic nameplate pill below feet
    this.buildNameplate();
    this.root.addChild(this.nameplateContainer);

    // Large, crisp high-resolution Arabic speech bubble (initially hidden)
    this.bubbleText = new Text({
      text: '',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 15,
        fontWeight: '800',
        fill: 0x0f172a,
        align: 'center',
        wordWrap: true,
        wordWrapWidth: 215,
        lineHeight: 20,
      },
    });
    this.bubbleText.anchor.set(0.5);
    this.bubbleContainer.addChild(this.bubbleBg, this.bubbleText);
    this.bubbleContainer.position.set(0, -78);
    this.bubbleContainer.visible = false;
    this.root.addChild(this.bubbleContainer);

    // Interactive Customer Order bubble (initially hidden)
    this.orderText = new Text({
      text: '',
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 14,
        fontWeight: '800',
        fill: 0xffffff,
        align: 'center',
        stroke: { color: 0x0f172a, width: 2.5 },
      },
    });
    this.orderText.anchor.set(0.5);
    this.orderText.position.set(0, -4);
    this.orderContainer.addChild(this.orderBg, this.orderTimerBar, this.orderText);
    this.orderContainer.position.set(0, -86);
    this.orderContainer.visible = false;
    this.root.addChild(this.orderContainer);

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

  public hasActiveOrder(): boolean {
    return this.activeOrder !== null;
  }

  private buildNameplate(): void {
    const isStaff = this.profile.role === 'staff';
    const accent = parseInt(this.profile.accentColor.replace('#', ''), 16) || 0xf59e0b;

    const label = new Text({
      text: this.profile.isVip ? `👑 ${this.profile.nameAr}` : this.profile.nameAr,
      resolution: 2,
      style: {
        fontFamily: 'Cairo, Tajawal, system-ui, sans-serif',
        fontSize: 18,
        fontWeight: '800',
        fill: this.profile.isVip ? 0xfde047 : isStaff ? 0xfef3c7 : 0xf8fafc,
      },
    });
    label.anchor.set(0.5);

    const padX = 10;
    const w = Math.max(56, label.width + padX * 2);
    const h = 26;

    const pill = new Graphics();
    pill
      .roundRect(-w / 2, -h / 2, w, h, 11)
      .fill({ color: 0x0f172a, alpha: 0.88 })
      .stroke({ width: 1.5, color: accent, alpha: isStaff || this.profile.isVip ? 0.95 : 0.65 });

    this.nameplateContainer.addChild(pill, label);
    this.nameplateContainer.position.set(0, 18);
  }

  public showBubble(
    phrase: string,
    duration = BUBBLE_DEFAULT_DURATION,
    theme: BubbleTheme = 'default',
    offsetX = 0,
  ): void {
    // Don't cover an active order bubble with idle chatter (angry/happy fight bubbles override)
    if (this.activeOrder && theme === 'default') return;

    this.bubbleText.text = phrase;
    this.bubbleText.style.fill =
      theme === 'angry' ? 0x991b1b : theme === 'happy' ? 0x064e3b : 0x0f172a;

    const padX = 14;
    const padY = 8;
    const w = Math.max(88, Math.min(246, this.bubbleText.width + padX * 2));
    const h = Math.max(34, this.bubbleText.height + padY * 2);
    this.bubbleHalfW = w * 0.5;
    this.bubbleHalfH = h * 0.5;

    const fillColor =
      theme === 'angry' ? 0xfff1f2 : theme === 'happy' ? 0xecfdf5 : 0xfffdf5;
    const borderColor =
      theme === 'angry' ? 0xef4444 : theme === 'happy' ? 0x10b981 : 0xd97706;

    this.bubbleBg.clear();
    // Subtle drop shadow
    this.bubbleBg
      .roundRect(-w / 2 + 2, -h / 2 + 4, w, h, 12)
      .fill({ color: 0x020617, alpha: 0.34 });
    // Main high-contrast pill card
    this.bubbleBg
      .roundRect(-w / 2, -h / 2, w, h, 12)
      .fill({ color: fillColor, alpha: 0.98 })
      .stroke({ width: theme === 'angry' ? 2.6 : 2.2, color: borderColor, alpha: 0.98 });
    // Pointer tail
    this.bubbleBg
      .poly([-7, h / 2 - 1, 7, h / 2 - 1, 0, h / 2 + 8])
      .fill({ color: fillColor, alpha: 0.98 });
    this.bubbleBg
      .moveTo(-7, h / 2)
      .lineTo(0, h / 2 + 8)
      .lineTo(7, h / 2)
      .stroke({ width: 2, color: borderColor, alpha: 0.95 });

    this.bubbleContainer.position.set(offsetX, -76 - h * 0.22);
    this.bubbleContainer.visible = true;
    this.bubbleContainer.alpha = 0;
    this.bubbleContainer.scale.set(0.86);
    this.bubbleDuration = duration;
    this.bubbleAge = 0;
    this.bubbleTimer = duration;
    this.bubbleCooldown = 6.5 + Math.random() * 8.5;
  }

  public isFighting(): boolean {
    return this.behavior === 'fighting_approach' || this.behavior === 'fighting';
  }

  public isInActiveBrawl(): boolean {
    return this.behavior === 'fighting';
  }

  public getWorldPos(): { x: number; y: number } {
    return { x: this.root.position.x, y: this.root.position.y };
  }

  public clearOrderSilently(): void {
    this.activeOrder = null;
    this.orderContainer.visible = false;
    this.orderRingGfx.clear();
  }

  public startFightApproach(
    side: 'left' | 'right',
    targetTile: GridPoint,
    nav: NavigationGrid,
    initialShout?: string,
  ): void {
    this.clearOrderSilently();
    this.fightSide = side;
    this.fightTargetTile = targetTile;
    this.fightPhase = side === 'left' ? 0 : Math.PI * 0.65;
    this.targetStationId = null;

    const newPath = findPath(nav, this.gx, this.gy, targetTile.gx, targetTile.gy);
    this.path = newPath;
    this.pathIdx = 0;

    if (newPath.length === 0 && Math.hypot(targetTile.gx - this.gx, targetTile.gy - this.gy) < 0.35) {
      this.enterFightBrawl();
    } else {
      this.behavior = 'fighting_approach';
    }

    if (initialShout) {
      this.showBubble(initialShout, 3.4, 'angry', side === 'left' ? -24 : 24);
    }
  }

  public enterFightBrawl(): void {
    if (this.fightTargetTile) {
      const dist = Math.hypot(this.fightTargetTile.gx - this.gx, this.fightTargetTile.gy - this.gy);
      if (dist <= 1.6) {
        this.gx = this.fightTargetTile.gx;
        this.gy = this.fightTargetTile.gy;
      }
    }
    this.path = [];
    this.pathIdx = 0;
    this.behavior = 'fighting';
    this.facingLeft = this.fightSide === 'right';
    this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
    this.syncScreenPosition(0);
  }

  public calmDownFromFight(
    nav: NavigationGrid,
    stepAwayTarget: GridPoint | null,
    reconcilePhrase: string,
  ): void {
    const prevSide = this.fightSide;
    this.fightSide = null;
    this.fightTargetTile = null;
    this.fightPhase = 0;
    this.orderRingGfx.clear();
    this.visualHolder.position.set(0, 0);
    this.visualHolder.rotation = 0;
    this.visualHolder.scale.y = 1;

    // Show celebratory ~5.2s Arabic reconciliation bubble!
    this.showBubble(reconcilePhrase, 5.2, 'happy', prevSide === 'left' ? -16 : 16);

    if (stepAwayTarget) {
      const awayPath = findPath(nav, this.gx, this.gy, stepAwayTarget.gx, stepAwayTarget.gy);
      if (awayPath.length > 0) {
        this.path = awayPath;
        this.pathIdx = 0;
        this.targetStationId = null;
        this.behavior = 'walking';
        this.syncScreenPosition(0);
        return;
      }
    }

    this.path = [];
    this.pathIdx = 0;
    this.behavior = 'idle';
    this.stateTimer = 1.6 + Math.random() * 1.4;
    this.syncScreenPosition(0);
  }

  public hitTestFightBody(worldX: number, worldY: number): boolean {
    if (!this.isFighting()) return false;
    const cx = this.root.position.x;
    const cy = this.root.position.y;

    // Generous body hit-box around the fighting character
    if (Math.abs(worldX - cx) <= 34 && worldY <= cy + 20 && worldY >= cy - 70) {
      return true;
    }

    // Also allow tapping their angry speech bubble
    if (this.bubbleContainer.visible && this.bubbleTimer > 0) {
      const bx = cx + this.bubbleContainer.position.x;
      const by = cy + this.bubbleContainer.position.y;
      if (
        Math.abs(worldX - bx) <= this.bubbleHalfW + 10 &&
        Math.abs(worldY - by) <= this.bubbleHalfH + 10
      ) {
        return true;
      }
    }

    return false;
  }

  public assignOrder(type: CustomerOrderType, duration = 14): void {
    if (this.profile.role !== 'customer') return;
    // Hide normal speech bubble so order card stands out cleanly
    this.bubbleTimer = 0;
    this.bubbleContainer.visible = false;

    const meta = ORDER_META[type];
    this.orderText.text = meta.labelAr;

    const padX = 15;
    const w = Math.max(122, this.orderText.width + padX * 2);
    const h = 42;

    this.activeOrder = {
      type,
      remaining: duration,
      duration,
      halfW: w * 0.5,
      halfH: h * 0.5,
      pulsePhase: Math.random() * Math.PI * 2,
    };

    this.drawOrderCard(meta, w, h, 1, 0.5);
    this.orderContainer.visible = true;
    this.orderContainer.alpha = 1;
  }

  private drawOrderCard(
    meta: OrderVisualMeta,
    w: number,
    h: number,
    pct: number,
    pulse: number,
  ): void {
    const urgent = pct < 0.3;
    const borderCol = urgent ? 0xef4444 : meta.borderColor;
    const glowCol = urgent ? 0xfca5a5 : meta.glowColor;

    this.orderBg.clear();
    // Outer pulsing glow aura
    this.orderBg
      .roundRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 16)
      .fill({ color: glowCol, alpha: 0.18 + pulse * 0.2 });
    // Drop shadow
    this.orderBg
      .roundRect(-w / 2 + 2, -h / 2 + 4, w, h, 13)
      .fill({ color: 0x020617, alpha: 0.45 });
    // Card body
    this.orderBg
      .roundRect(-w / 2, -h / 2, w, h, 13)
      .fill({ color: meta.bgColor, alpha: 0.96 })
      .stroke({ width: 2.4, color: borderCol, alpha: 0.98 });
    // Pointer tail
    this.orderBg
      .poly([-7, h / 2 - 1, 7, h / 2 - 1, 0, h / 2 + 8])
      .fill({ color: meta.bgColor, alpha: 0.96 });
    this.orderBg
      .moveTo(-7, h / 2)
      .lineTo(0, h / 2 + 8)
      .lineTo(7, h / 2)
      .stroke({ width: 2.2, color: borderCol, alpha: 0.95 });

    // Countdown progress bar along bottom of pill
    const barW = w - 20;
    const barH = 5;
    const barY = h / 2 - 10;
    const fillCol = pct > 0.5 ? 0x22c55e : pct > 0.25 ? 0xfacc15 : 0xef4444;

    this.orderTimerBar.clear();
    this.orderTimerBar
      .roundRect(-barW / 2, barY, barW, barH, 2.5)
      .fill({ color: 0x0f172a, alpha: 0.85 });
    if (pct > 0.01) {
      this.orderTimerBar
        .roundRect(-barW / 2, barY, Math.max(4, barW * pct), barH, 2.5)
        .fill(fillCol);
    }
  }

  public hitTestOrder(worldX: number, worldY: number): boolean {
    if (!this.activeOrder || !this.orderContainer.visible) return false;
    const cx = this.root.position.x;
    const cy = this.root.position.y;

    // 1. Generous hit-test on the floating Order Bubble itself
    const bx = cx + this.orderContainer.position.x;
    const by = cy + this.orderContainer.position.y;
    if (
      Math.abs(worldX - bx) <= this.activeOrder.halfW + 12 &&
      Math.abs(worldY - by) <= this.activeOrder.halfH + 12
    ) {
      return true;
    }

    // 2. Also allow tapping directly on the customer's body
    if (Math.abs(worldX - cx) <= 28 && worldY <= cy + 16 && worldY >= cy - 64) {
      return true;
    }

    return false;
  }

  public serveOrder(particles: ParticleSystem, combo: number): ServedCustomerOrder | null {
    if (!this.activeOrder) return null;
    const orderType = this.activeOrder.type;
    const meta = ORDER_META[orderType];
    const worldX = this.root.position.x;
    const worldY = this.root.position.y;

    this.activeOrder = null;
    this.orderContainer.visible = false;
    this.orderRingGfx.clear();

    // Celebratory particles + happy 5-second Arabic thank-you bubble!
    particles.spawnOrderServeBurst(worldX, worldY - 22, combo, meta.borderColor);
    const thanks =
      SERVE_THANK_YOU_PHRASES[Math.floor(Math.random() * SERVE_THANK_YOU_PHRASES.length)];
    this.showBubble(thanks, 5.0, 'happy');

    return { orderType, combo, worldX, worldY };
  }

  public pickOrderTypeForAgent(): CustomerOrderType {
    if (this.profile.isVip && Math.random() < 0.55) {
      return 'vip_snack';
    }
    if (this.profile.preferredStation === 'shisha_station') {
      return Math.random() < 0.7 ? 'shisha' : 'tea';
    }
    if (this.profile.preferredStation === 'ps5_booth') {
      return Math.random() < 0.7 ? 'gaming' : 'router';
    }
    if (this.profile.preferredStation === 'fiber_router' || this.profile.preferredStation === 'gaming_pc') {
      return Math.random() < 0.55 ? 'router' : 'gaming';
    }
    if (this.profile.preferredZone === 'cyber') {
      const cyberPool: CustomerOrderType[] = ['gaming', 'router', 'vip_snack'];
      return cyberPool[Math.floor(Math.random() * cyberPool.length)];
    }
    const ahwaPool: CustomerOrderType[] = ['tea', 'shisha', 'vip_snack'];
    return ahwaPool[Math.floor(Math.random() * ahwaPool.length)];
  }

  public update(
    dt: number,
    nav: NavigationGrid,
    stations: PlacedStation[],
    particles: ParticleSystem,
    activeEventType: GameEventType | null,
    canShowBubble: () => boolean,
    onOrderExpired: () => void,
    businessPaused = false,
  ): void {
    const fighting = this.isFighting();

    // 1. Update active tap-to-serve Customer Order bubble (paused & hidden during café fights!)
    if (fighting) {
      // Pulsing red danger ring under each fighting customer's feet
      this.fightPhase += dt;
      const pulse = 0.5 + 0.5 * Math.sin(this.fightPhase * 10);
      this.orderRingGfx.clear();
      const ringR = 18 + pulse * 5;
      this.orderRingGfx
        .ellipse(0, 2, ringR, ringR * 0.5)
        .fill({ color: 0xef4444, alpha: 0.22 + pulse * 0.16 })
        .stroke({ width: 2.5, color: 0xfca5a5, alpha: 0.92 });
      this.orderContainer.visible = false;
    } else if (this.activeOrder) {
      if (businessPaused) {
        // Freeze countdown & hide order card while business is paused by a customer fight
        this.orderContainer.visible = false;
        this.orderRingGfx.clear();
      } else {
        this.orderContainer.visible = true;
        this.activeOrder.remaining -= dt;
        this.activeOrder.pulsePhase += dt * (this.activeOrder.remaining < 4 ? 9.5 : 5.2);
        const pct = Math.max(0, this.activeOrder.remaining / this.activeOrder.duration);
        const pulse = 0.5 + 0.5 * Math.sin(this.activeOrder.pulsePhase);
        const meta = ORDER_META[this.activeOrder.type];

        if (this.activeOrder.remaining <= 0) {
          this.activeOrder = null;
          this.orderContainer.visible = false;
          this.orderRingGfx.clear();
          onOrderExpired();
          const expiredLine =
            ORDER_EXPIRED_PHRASES[Math.floor(Math.random() * ORDER_EXPIRED_PHRASES.length)];
          this.showBubble(expiredLine, 4.2, 'default');
        } else {
          const bob = Math.sin(this.activeOrder.pulsePhase) * 3.5;
          this.orderContainer.position.set(0, -88 + bob);
          const scalePop = 1 + pulse * (pct < 0.3 ? 0.065 : 0.03);
          this.orderContainer.scale.set(scalePop);
          this.drawOrderCard(
            meta,
            this.activeOrder.halfW * 2,
            this.activeOrder.halfH * 2,
            pct,
            pulse,
          );

          // Pulsing ground highlight ring under customer's feet
          this.orderRingGfx.clear();
          const ringR = 17 + pulse * 4;
          this.orderRingGfx
            .ellipse(0, 2, ringR, ringR * 0.5)
            .fill({ color: meta.borderColor, alpha: 0.16 + pulse * 0.14 })
            .stroke({ width: 2.2, color: pct < 0.3 ? 0xef4444 : meta.borderColor, alpha: 0.9 });
        }
      }
    } else {
      this.orderRingGfx.clear();
    }

    // 2. Handle speech bubble timer (~5.2s with smooth fade-in & fade-out)
    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      this.bubbleAge += dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleContainer.visible = false;
      } else {
        if (this.bubbleAge < BUBBLE_FADE_IN_SEC) {
          const tIn = Math.min(1, this.bubbleAge / BUBBLE_FADE_IN_SEC);
          this.bubbleContainer.alpha = tIn;
          this.bubbleContainer.scale.set(0.86 + 0.14 * tIn);
        } else if (this.bubbleTimer < BUBBLE_FADE_OUT_SEC) {
          const tOut = Math.max(0, this.bubbleTimer / BUBBLE_FADE_OUT_SEC);
          this.bubbleContainer.alpha = tOut;
          this.bubbleContainer.scale.set(0.94 + 0.06 * tOut);
        } else {
          this.bubbleContainer.alpha = 1;
          this.bubbleContainer.scale.set(1);
        }
      }
    } else if (!fighting && (!this.activeOrder || businessPaused)) {
      this.bubbleCooldown -= dt;
      if (this.bubbleCooldown <= 0) {
        if (canShowBubble()) {
          const phrase = this.pickCatchphrase(activeEventType, businessPaused);
          this.showBubble(phrase, BUBBLE_DEFAULT_DURATION);
        } else {
          this.bubbleCooldown = 2 + Math.random() * 4;
        }
      }
    }

    // 3. If standing on a tile that became blocked by a newly placed station, step out gracefully
    if (!fighting && !isCellWalkable(nav, Math.round(this.gx), Math.round(this.gy))) {
      const safe = findNearestWalkable(nav, this.gx, this.gy, 6);
      if (safe) {
        this.gx = safe.gx;
        this.gy = safe.gy;
        this.path = [];
        this.behavior = 'idle';
        this.stateTimer = 0.2;
      }
    }

    // 4. Movement, fighting, & station usage FSM
    if (this.behavior === 'fighting_approach') {
      this.updateFightApproach(dt);
    } else if (this.behavior === 'fighting') {
      // Energetic comical brawl jitter, lunges, and cartoon tilt facing rival
      this.facingLeft = this.fightSide === 'right';
      this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
      const dir = this.fightSide === 'left' ? 1 : -1;
      const lungeX = Math.sin(this.fightPhase * 15) * 6.5 * dir;
      const jitterX = (Math.random() - 0.5) * 3.0;
      const hopY = -Math.abs(Math.sin(this.fightPhase * 18)) * 6.8;
      this.visualHolder.position.set(lungeX + jitterX, hopY);
      this.visualHolder.rotation = Math.sin(this.fightPhase * 22) * 0.22 * dir;
      this.visualHolder.scale.y = 0.94 + Math.abs(Math.sin(this.fightPhase * 18)) * 0.12;
      this.syncScreenPosition(hopY, lungeX + jitterX);
    } else if (this.behavior === 'walking') {
      this.visualHolder.position.x = 0;
      this.visualHolder.scale.y = 1;
      this.updateWalking(dt, nav, stations);
    } else if (this.behavior === 'using_station') {
      this.stateTimer -= dt;
      // Subtle idle breathing bob while using station
      this.walkPhase += dt * 3.2;
      this.visualHolder.position.set(0, Math.sin(this.walkPhase) * 1.1);
      this.visualHolder.rotation = 0;
      this.visualHolder.scale.y = 1;

      if (this.stateTimer <= 0) {
        // Customers pop a small golden tip particle when finishing a session (only when business isn't paused!)
        if (!businessPaused && this.profile.role === 'customer' && Math.random() < 0.42) {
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
      this.visualHolder.position.set(0, 0);
      this.visualHolder.rotation = 0;
      this.visualHolder.scale.y = 1;
      if (this.stateTimer <= 0) {
        this.pickNextTask(nav, stations, activeEventType);
      }
    }
  }

  private updateFightApproach(dt: number): void {
    const rushSpeed = this.profile.speed * 1.95;

    if (this.pathIdx < this.path.length) {
      const next = this.path[this.pathIdx];
      const dx = next.gx - this.gx;
      const dy = next.gy - this.gy;
      const dist = Math.hypot(dx, dy);
      const step = rushSpeed * dt;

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
    } else if (this.fightTargetTile) {
      // Direct short hop fallback if A* couldn't route around a tight corner
      const dx = this.fightTargetTile.gx - this.gx;
      const dy = this.fightTargetTile.gy - this.gy;
      const dist = Math.hypot(dx, dy);
      const step = rushSpeed * dt;
      if (dist <= step) {
        this.gx = this.fightTargetTile.gx;
        this.gy = this.fightTargetTile.gy;
        this.enterFightBrawl();
        return;
      }
      const screenDx = dx - dy;
      if (Math.abs(screenDx) > 0.01) {
        this.facingLeft = screenDx < 0;
        this.visualHolder.scale.x = this.facingLeft ? -1 : 1;
      }
      this.gx += (dx / dist) * step;
      this.gy += (dy / dist) * step;
    } else {
      this.enterFightBrawl();
      return;
    }

    if (this.pathIdx >= this.path.length && this.fightTargetTile) {
      if (Math.hypot(this.fightTargetTile.gx - this.gx, this.fightTargetTile.gy - this.gy) < 0.2) {
        this.enterFightBrawl();
        return;
      }
    }

    // Fast angry sprint bounce
    this.walkPhase += dt * 20;
    const hop = -Math.abs(Math.sin(this.walkPhase)) * 5.2;
    this.visualHolder.rotation = Math.sin(this.walkPhase) * 0.12;
    this.syncScreenPosition(hop);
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

  private pickCatchphrase(activeEventType: GameEventType | null, businessPaused = false): string {
    if (businessPaused && Math.random() < 0.78) {
      return FIGHT_SPECTATOR_PHRASES[Math.floor(Math.random() * FIGHT_SPECTATOR_PHRASES.length)];
    }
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

  private syncScreenPosition(hopOffsetY: number, offsetX = 0): void {
    const pos = gridToScreen(this.gx + 0.5, this.gy + 0.5);
    this.root.position.set(pos.x, pos.y);
    this.visualHolder.position.set(offsetX, hopOffsetY);
    // Boost zIndex for fighting customers and active order bubbles so they stay crisp & readable
    const zBoost = this.isFighting() ? 60 : this.activeOrder ? 40 : 0;
    this.root.zIndex = getIsoDepth(this.gx + 0.5, this.gy + 0.5) + zBoost;
  }

  public destroy(): void {
    this.root.destroy({ children: true });
  }
}

// =============================================================================
// CharacterManager — Synchronizes Staff, Dynamic Customers, Orders & Fights
// =============================================================================

interface ActiveCustomerFightState {
  fighterAKey: string;
  fighterBKey: string;
  elapsed: number;
  dustTimer: number;
  dustBurstCount: number;
  shoutTimer: number;
  nextShouter: 'A' | 'B';
  lastPhraseIdx: number;
  brawlStarted: boolean;
}

const CONVERSATION_EXCHANGES: ReadonlyArray<[string, string]> = [
  ['واحد شاي بالنعناع يا معلم! ☕', 'عيني يا باشا.. ثواني ويكون عندك!'],
  ['هتلاعبني فيفا ولا خايف؟ 🎮', 'يلا بينا.. هغلبك 5 صفر! 😎'],
  ['الماتش النهاردة نار! ⚽', 'والشاشة هنا 4K يا معلم 🔥'],
  ['الشيشة التفاحتين هنا عالمية 💨', 'طبعاً دي من إيد عبده ولعة!'],
  ['الفنجال ده مظبوط أوي يا برنس ☕', 'أحلى قهوة في المحافظة كلها 👑'],
  ['النت هنا صاروخ مفيش لاج 🚀', 'الراوتر الجيمنج شغال تمام!'],
  ['تعالى دور دومينو على حسابي 🎲', 'ماشي بس من غير زعل لو خسرت 😂'],
  ['الجو هنا رايق أوي النهاردة ✨', 'أحلى قعدة مع الصحاب والله!'],
  ['شفت الـ PS5 الجديد؟ 🎮', 'لسه مجربه.. حاجة خيال يا صاحبي!'],
  ['عصير المانجا هنا حكاية 🥭', 'فريش ومثلّج على الآخر!'],
  ['هات كمان حجرين يا معلم 💨', 'حاضر يا باشا جايلك هوا!'],
  ['البلياردو فاضي ولا عليه دور؟ 🎱', 'فاضي يلا نلعب جيم سريع!'],
];

export class CharacterManager {
  private agents = new Map<string, CharacterAgent>();
  private parentLayer: Container;

  // Interactive Customer Service Orders state
  private orderSpawnTimer = 2.2;
  private comboStreak = 0;
  private timeSinceLastServe = 999;

  // Character-to-Character Egyptian Dialogue state
  private nextConversationTimer = 4.5;
  private pendingReply: { speakerId: string; line: string; delaySec: number } | null = null;
  private lastConversationIdx = -1;

  // Customer Fight ("خناقة في القهوة! 🥊") state
  private fightState: ActiveCustomerFightState | null = null;
  private nextPeriodicFightTimer =
    FIGHT_INTERVAL_MIN_SEC + Math.random() * (FIGHT_INTERVAL_MAX_SEC - FIGHT_INTERVAL_MIN_SEC);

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
      14,
      Math.max(5, Math.floor(3 + hqLevel * 1.5 + activeStationCount * 0.65) + rushBonus),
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

    // Remove agents no longer in desired roster (never despawn active fighters!)
    for (const [key, agent] of this.agents.entries()) {
      if (
        this.fightState &&
        (key === this.fightState.fighterAKey || key === this.fightState.fighterBKey)
      ) {
        continue;
      }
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
          this.agents.size < 8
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

  // ---------------------------------------------------------------------------
  // Customer Fight ("خناقة في القهوة! 🥊") System
  // ---------------------------------------------------------------------------

  public isFightActive(): boolean {
    return this.fightState !== null;
  }

  private findFightSpotPair(nav: NavigationGrid, anchorX: number, anchorY: number): [GridPoint, GridPoint] {
    const { minX, maxX, minY, maxY } = nav.bounds;
    const cx = Math.max(minX, Math.min(maxX, Math.round(anchorX)));
    const cy = Math.max(minY, Math.min(maxY, Math.round(anchorY)));

    // Preferred relative offsets:
    // 1. (+1, -1): exact horizontal face-to-face on isometric screen (same Y, 72px apart)
    // 2. (+1, 0) / (0, -1): tight diagonal face-off
    const neighborOffsets: Array<{ dx: number; dy: number; priority: number }> = [
      { dx: 1, dy: -1, priority: 0 },
      { dx: 1, dy: 0, priority: 1 },
      { dx: 0, dy: -1, priority: 1 },
    ];

    let bestPair: [GridPoint, GridPoint] | null = null;
    let bestScore = Infinity;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!isCellWalkable(nav, x, y)) continue;
        for (const off of neighborOffsets) {
          const nx = x + off.dx;
          const ny = y + off.dy;
          if (nx < minX || nx > maxX || ny < minY || ny > maxY) continue;
          if (!isCellWalkable(nav, nx, ny)) continue;

          const score = Math.hypot(x - cx, y - cy) + off.priority * 2.5;
          if (score < bestScore) {
            bestScore = score;
            const s1 = gridToScreen(x + 0.5, y + 0.5);
            const s2 = gridToScreen(nx + 0.5, ny + 0.5);
            bestPair =
              s1.x <= s2.x
                ? [
                    { gx: x, gy: y },
                    { gx: nx, gy: ny },
                  ]
                : [
                    { gx: nx, gy: ny },
                    { gx: x, gy: y },
                  ];
          }
        }
      }
    }

    if (bestPair) return bestPair;

    const fallback =
      findNearestWalkable(nav, cx, cy, 6) ??
      pickRandomWalkableTile(nav) ?? { gx: cx, gy: cy };
    return [fallback, fallback];
  }

  /**
   * Immediately start a comical Egyptian café fight between 2 customers!
   */
  public startFight(nav: NavigationGrid, particles: ParticleSystem): boolean {
    if (this.fightState) return true;

    const customers = Array.from(this.agents.values()).filter(
      (a) => a.profile.role === 'customer',
    );
    if (customers.length < 2) return false;

    const first = customers[Math.floor(Math.random() * customers.length)];
    // Prefer a second customer relatively close to the first so they rush together snappily
    const others = customers
      .filter((c) => c.profile.key !== first.profile.key)
      .sort(
        (a, b) =>
          Math.hypot(a.gx - first.gx, a.gy - first.gy) -
          Math.hypot(b.gx - first.gx, b.gy - first.gy),
      );
    const secondPool = others.slice(0, Math.min(3, others.length));
    const second = secondPool[Math.floor(Math.random() * secondPool.length)];

    const midGx = (first.gx + second.gx) * 0.5;
    const midGy = (first.gy + second.gy) * 0.5;
    const [spotLeft, spotRight] = this.findFightSpotPair(nav, midGx, midGy);

    // Assign left/right by current screen X so characters don't cross awkwardly
    const firstScreen = first.getWorldPos();
    const secondScreen = second.getWorldPos();
    const fighterA = firstScreen.x <= secondScreen.x ? first : second;
    const fighterB = fighterA === first ? second : first;

    const firstPhraseIdx = Math.floor(Math.random() * FIGHT_SHOUT_PHRASES.length);
    const firstPhrase = FIGHT_SHOUT_PHRASES[firstPhraseIdx];

    fighterA.startFightApproach('left', spotLeft, nav, firstPhrase);
    fighterB.startFightApproach('right', spotRight, nav);

    this.fightState = {
      fighterAKey: fighterA.profile.key,
      fighterBKey: fighterB.profile.key,
      elapsed: 0,
      dustTimer: 0.35,
      dustBurstCount: 0,
      shoutTimer: 1.35,
      nextShouter: 'B',
      lastPhraseIdx: firstPhraseIdx,
      brawlStarted: fighterA.isInActiveBrawl() && fighterB.isInActiveBrawl(),
    };

    // Immediate opening dust + impact puff at the clash zone
    const pA = fighterA.getWorldPos();
    const pB = fighterB.getWorldPos();
    particles.spawnFightDustBurst((pA.x + pB.x) * 0.5, (pA.y + pB.y) * 0.5 - 18, true);

    return true;
  }

  /**
   * Break up the active customer fight: calm burst VFX, step apart, ~5s Arabic
   * reconciliation bubbles, and immediate resumption of customer orders!
   */
  public breakFight(nav: NavigationGrid, particles: ParticleSystem): boolean {
    if (!this.fightState) return false;

    const fighterA = this.agents.get(this.fightState.fighterAKey);
    const fighterB = this.agents.get(this.fightState.fighterBKey);

    if (fighterA && fighterB) {
      const pA = fighterA.getWorldPos();
      const pB = fighterB.getWorldPos();
      const midX = (pA.x + pB.x) * 0.5;
      const midY = (pA.y + pB.y) * 0.5;
      particles.spawnFightCalmBurst(midX, midY - 22);

      // Step apart to distinct walkable tiles on opposite sides
      const awayA =
        findNearestWalkable(nav, fighterA.gx - 2, fighterA.gy + 2, 4) ??
        pickRandomWalkableTile(nav, fighterA.profile.preferredZone);
      const awayB =
        findNearestWalkable(nav, fighterB.gx + 2, fighterB.gy - 2, 4) ??
        pickRandomWalkableTile(nav, fighterB.profile.preferredZone);

      fighterA.calmDownFromFight(nav, awayA, FIGHT_RECONCILE_PHRASES[0]);
      fighterB.calmDownFromFight(nav, awayB, FIGHT_RECONCILE_PHRASES[1]);
    } else if (fighterA) {
      const pA = fighterA.getWorldPos();
      particles.spawnFightCalmBurst(pA.x, pA.y - 22);
      fighterA.calmDownFromFight(nav, pickRandomWalkableTile(nav), FIGHT_RECONCILE_PHRASES[0]);
    } else if (fighterB) {
      const pB = fighterB.getWorldPos();
      particles.spawnFightCalmBurst(pB.x, pB.y - 22);
      fighterB.calmDownFromFight(nav, pickRandomWalkableTile(nav), FIGHT_RECONCILE_PHRASES[1]);
    }

    this.fightState = null;
    // Schedule next periodic fight in 35–55 seconds
    this.nextPeriodicFightTimer =
      FIGHT_INTERVAL_MIN_SEC + Math.random() * (FIGHT_INTERVAL_MAX_SEC - FIGHT_INTERVAL_MIN_SEC);
    // Resume customer orders immediately!
    this.orderSpawnTimer = Math.min(this.orderSpawnTimer, 1.1);

    return true;
  }

  /**
   * World-space anchor & ground ellipse enclosing the active fighting pair
   * for rendering the pulsing red danger ring and floating "🛑 فض الخناقة!" button.
   */
  public getFightVisualAnchor(): FightVisualAnchor | null {
    if (!this.fightState) return null;
    const fighterA = this.agents.get(this.fightState.fighterAKey);
    const fighterB = this.agents.get(this.fightState.fighterBKey);
    if (!fighterA || !fighterB) return null;

    const pA = fighterA.getWorldPos();
    const pB = fighterB.getWorldPos();
    const midX = (pA.x + pB.x) * 0.5;
    const midY = (pA.y + pB.y) * 0.5;
    const spanX = Math.abs(pB.x - pA.x);
    const radiusX = Math.max(46, Math.min(96, spanX * 0.55 + 26));
    const radiusY = radiusX * 0.52;

    return {
      midX,
      midY,
      radiusX,
      radiusY,
      brawling: this.fightState.brawlStarted,
    };
  }

  /**
   * Hit-test either fighting customer (body, angry speech bubble, or brawl zone).
   */
  public hitTestFight(worldX: number, worldY: number): boolean {
    if (!this.fightState) return false;
    const fighterA = this.agents.get(this.fightState.fighterAKey);
    const fighterB = this.agents.get(this.fightState.fighterBKey);

    if (fighterA?.hitTestFightBody(worldX, worldY)) return true;
    if (fighterB?.hitTestFightBody(worldX, worldY)) return true;

    const anchor = this.getFightVisualAnchor();
    if (anchor) {
      const dx = (worldX - anchor.midX) / (anchor.radiusX + 12);
      const dy = (worldY - (anchor.midY - 20)) / (anchor.radiusY + 34);
      if (dx * dx + dy * dy <= 1) return true;
    }

    return false;
  }

  /**
   * Attempt to serve a customer with an active Order Bubble at world coordinates (worldX, worldY).
   * Paused while a customer fight is active until the boss breaks up the fight!
   */
  public tryServeOrderAt(
    worldX: number,
    worldY: number,
    particles: ParticleSystem,
  ): ServedCustomerOrder | null {
    if (this.fightState) return null;

    const candidates = Array.from(this.agents.values())
      .filter((a) => a.hasActiveOrder())
      .sort((a, b) => b.root.zIndex - a.root.zIndex);

    for (const agent of candidates) {
      if (agent.hitTestOrder(worldX, worldY)) {
        if (this.timeSinceLastServe <= COMBO_WINDOW_SEC) {
          this.comboStreak = Math.min(20, this.comboStreak + 1);
        } else {
          this.comboStreak = 1;
        }
        this.timeSinceLastServe = 0;
        return agent.serveOrder(particles, this.comboStreak);
      }
    }

    return null;
  }

  public update(
    dt: number,
    nav: NavigationGrid,
    stations: PlacedStation[],
    particles: ParticleSystem,
    activeEventType: GameEventType | null,
    rushModeActive = false,
    onPeriodicFightStarted?: () => void,
  ): void {
    const fightActive = this.fightState !== null;

    if (!fightActive) {
      this.timeSinceLastServe += dt;
      if (this.timeSinceLastServe > COMBO_WINDOW_SEC) {
        this.comboStreak = 0;
      }
    }

    // 1. Gather active customers, orders, and speech bubbles
    const customers: CharacterAgent[] = [];
    let activeOrderCount = 0;
    let activeBubbles = 0;

    for (const agent of this.agents.values()) {
      if (agent.isBubbleVisible()) activeBubbles += 1;
      if (agent.profile.role === 'customer') {
        customers.push(agent);
        if (agent.hasActiveOrder()) activeOrderCount += 1;
      }
    }

    // 2. Active Customer Fight choreography OR periodic fight countdown
    if (this.fightState) {
      const fighterA = this.agents.get(this.fightState.fighterAKey);
      const fighterB = this.agents.get(this.fightState.fighterBKey);

      if (!fighterA || !fighterB) {
        this.fightState = null;
      } else {
        this.fightState.elapsed += dt;

        if (
          !this.fightState.brawlStarted &&
          ((fighterA.isInActiveBrawl() && fighterB.isInActiveBrawl()) ||
            this.fightState.elapsed >= 2.2)
        ) {
          fighterA.enterFightBrawl();
          fighterB.enterFightBrawl();
          this.fightState.brawlStarted = true;
          const pA = fighterA.getWorldPos();
          const pB = fighterB.getWorldPos();
          particles.spawnFightDustBurst((pA.x + pB.x) * 0.5, (pA.y + pB.y) * 0.5 - 20, true);
        }

        // Periodic comic brawl dust + boxing stars while fighting
        if (this.fightState.brawlStarted) {
          this.fightState.dustTimer -= dt;
          if (this.fightState.dustTimer <= 0) {
            this.fightState.dustTimer = 0.48 + Math.random() * 0.16;
            this.fightState.dustBurstCount += 1;
            const pA = fighterA.getWorldPos();
            const pB = fighterB.getWorldPos();
            const showImpact = this.fightState.dustBurstCount % 3 === 0;
            particles.spawnFightDustBurst(
              (pA.x + pB.x) * 0.5,
              (pA.y + pB.y) * 0.5 - 18,
              showImpact,
            );
          }
        }

        // Alternate hilarious Egyptian Arabic fight shout bubbles between the 2 fighters
        this.fightState.shoutTimer -= dt;
        if (this.fightState.shoutTimer <= 0) {
          let nextIdx = Math.floor(Math.random() * FIGHT_SHOUT_PHRASES.length);
          if (nextIdx === this.fightState.lastPhraseIdx) {
            nextIdx = (nextIdx + 1) % FIGHT_SHOUT_PHRASES.length;
          }
          this.fightState.lastPhraseIdx = nextIdx;
          const phrase = FIGHT_SHOUT_PHRASES[nextIdx];

          if (this.fightState.nextShouter === 'A') {
            fighterA.showBubble(phrase, 3.2, 'angry', -24);
            this.fightState.nextShouter = 'B';
          } else {
            fighterB.showBubble(phrase, 3.2, 'angry', 24);
            this.fightState.nextShouter = 'A';
          }
          this.fightState.shoutTimer = 2.25;
        }
      }
    } else {
      // Periodically spawn interactive Customer Service Orders ("طلبات الزباين")
      const maxConcurrentOrders = rushModeActive ? 5 : 3;
      this.orderSpawnTimer -= dt;
      if (this.orderSpawnTimer <= 0) {
        const eligible = customers.filter((c) => !c.hasActiveOrder() && !c.isFighting());
        if (activeOrderCount < maxConcurrentOrders && eligible.length > 0) {
          const chosen = eligible[Math.floor(Math.random() * eligible.length)];
          const orderType = chosen.pickOrderTypeForAgent();
          const duration = rushModeActive ? 12.5 : 14.5;
          chosen.assignOrder(orderType, duration);
          activeOrderCount += 1;
        }
        // Next spawn cadence: ~2.0-3.2s during Rush Hour, ~5.2-7.8s normally
        this.orderSpawnTimer = rushModeActive
          ? 1.9 + Math.random() * 1.3
          : 5.2 + Math.random() * 2.6;
      }

      // Periodically start a comical Egyptian café fight every ~35–55 seconds
      if (customers.length >= 2 && activeEventType !== 'power_cut') {
        this.nextPeriodicFightTimer -= dt;
        if (this.nextPeriodicFightTimer <= 0) {
          const started = this.startFight(nav, particles);
          if (started) {
            onPeriodicFightStarted?.();
          } else {
            this.nextPeriodicFightTimer = 10;
          }
        }
      }
      // Live Character-to-Character Egyptian Conversations (حوارات بين الشخصيات)
      if (this.pendingReply) {
        this.pendingReply.delaySec -= dt;
        if (this.pendingReply.delaySec <= 0) {
          const replier = this.agents.get(this.pendingReply.speakerId);
          if (replier && !replier.hasActiveOrder() && !replier.isFighting()) {
            replier.showBubble(this.pendingReply.line, 5.2, 'happy');
          }
          this.pendingReply = null;
        }
      } else {
        this.nextConversationTimer -= dt;
        if (this.nextConversationTimer <= 0) {
          const talkers = Array.from(this.agents.entries()).filter(
            ([, a]) => !a.hasActiveOrder() && !a.isFighting(),
          );
          if (talkers.length >= 2) {
            const [firstId, first] = talkers[Math.floor(Math.random() * talkers.length)];
            // Pick a nearby second character so they visually converse with each other
            let secondId = talkers.find(([id]) => id !== firstId)![0];
            let bestDist = Infinity;
            for (const [candId, cand] of talkers) {
              if (candId === firstId) continue;
              const d = Math.hypot(cand.root.x - first.root.x, cand.root.y - first.root.y);
              if (d < bestDist) {
                bestDist = d;
                secondId = candId;
              }
            }
            let idx = Math.floor(Math.random() * CONVERSATION_EXCHANGES.length);
            if (idx === this.lastConversationIdx) {
              idx = (idx + 1) % CONVERSATION_EXCHANGES.length;
            }
            this.lastConversationIdx = idx;
            const [lineA, lineB] = CONVERSATION_EXCHANGES[idx];
            first.showBubble(lineA, 5.2, 'default');
            this.pendingReply = { speakerId: secondId, line: lineB, delaySec: 1.7 };
          }
          this.nextConversationTimer = 7.5 + Math.random() * 4.0;
        }
      }
    }

    const isPausedNow = this.fightState !== null;

    const canShowBubble = () => {
      if (activeBubbles >= (isPausedNow ? 4 : 3)) return false;
      activeBubbles += 1;
      return true;
    };

    const onOrderExpired = () => {
      this.comboStreak = 0;
    };

    for (const agent of this.agents.values()) {
      agent.update(
        dt,
        nav,
        stations,
        particles,
        activeEventType,
        canShowBubble,
        onOrderExpired,
        isPausedNow,
      );
    }
  }

  public destroy(): void {
    this.fightState = null;
    for (const agent of this.agents.values()) {
      this.parentLayer.removeChild(agent.root);
      agent.destroy();
    }
    this.agents.clear();
  }
}
