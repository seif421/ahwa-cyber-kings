import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { subscribeNetworkStatus, subscribeUnauthorized } from './api/client';
import {
  ActiveGameplayHud,
  type ServedOrderFeedback,
} from './components/ActiveGameplayHud';
import { AdminModal } from './components/AdminModal';
import { AuthScreen } from './components/AuthScreen';
import { BottomDock } from './components/BottomDock';
import { BuildDrawer } from './components/BuildDrawer';
import { CharactersModal } from './components/CharactersModal';
import { IncomingRaidBanner } from './components/IncomingRaidBanner';
import { InstallModal } from './components/InstallModal';
import { ProfileModal } from './components/ProfileModal';
import { LeaderboardModal } from './components/LeaderboardModal';
import { LiveEventBanner } from './components/LiveEventBanner';
import { OfflineGuard } from './components/OfflineGuard';
import { PaymentShopModal } from './components/PaymentShopModal';
import { PlacementBanner } from './components/PlacementBanner';
import { PvpModal } from './components/PvpModal';
import { SpriteImage } from './components/SpriteImage';
import { StationInspector } from './components/StationInspector';
import { ToastStack } from './components/ToastStack';
import { TopHud } from './components/TopHud';
import {
  AhwaCyberCanvas,
  type ActiveLiveEvent,
  type ServedCustomerOrderPayload,
} from './game/AhwaCyberCanvas';
import { initAudioOnFirstGesture } from './game/ahwaAudio';
import { useGameStore, type BeforeInstallPromptEvent } from './store/useGameStore';

export const App: React.FC = () => {
  const token = useGameStore((s) => s.token);
  const isBootstrapping = useGameStore((s) => s.isBootstrapping);
  const player = useGameStore((s) => s.player);
  const stations = useGameStore((s) => s.stations);
  const pendingCoins = useGameStore((s) => s.pendingCoins);
  const placementMode = useGameStore((s) => s.placementMode);
  const moveMode = useGameStore((s) => s.moveMode);
  const activeEvent = useGameStore((s) => s.activeEvent);
  const isCustomerFightActive = useGameStore((s) => s.isCustomerFightActive);
  const selectedStationId = useGameStore((s) => s.selectedStationId);
  const rushHourEndsAtMs = useGameStore((s) => s.rushHourEndsAtMs);
  const tickMs = useGameStore((s) => s.tickMs);

  const syncWithServer = useGameStore((s) => s.syncWithServer);
  const tickLiveState = useGameStore((s) => s.tickLiveState);
  const selectStation = useGameStore((s) => s.selectStation);
  const confirmPlaceAt = useGameStore((s) => s.confirmPlaceAt);
  const confirmMoveTo = useGameStore((s) => s.confirmMoveTo);
  const collectCoins = useGameStore((s) => s.collectCoins);
  const resolveActiveEvent = useGameStore((s) => s.resolveActiveEvent);
  const triggerLocalFight = useGameStore((s) => s.triggerLocalFight);
  const breakCustomerFight = useGameStore((s) => s.breakCustomerFight);
  const serveCustomerOrder = useGameStore((s) => s.serveCustomerOrder);
  const setOnlineStatus = useGameStore((s) => s.setOnlineStatus);
  const logout = useGameStore((s) => s.logout);
  const setDeferredInstallPrompt = useGameStore((s) => s.setDeferredInstallPrompt);

  const [lastServedFeedback, setLastServedFeedback] = useState<ServedOrderFeedback | null>(null);

  const rushModeActive = Boolean(rushHourEndsAtMs && rushHourEndsAtMs > tickMs);

  const handleServeCustomerOrder = useCallback(
    (order: ServedCustomerOrderPayload) => {
      void serveCustomerOrder(order.orderType, order.combo).then((res) => {
        if (!res) return;
        setLastServedFeedback({
          id: Date.now(),
          orderType: res.orderType,
          rewardCoins: res.rewardCoins,
          rewardXp: res.rewardXp,
          rewardGems: res.rewardGems,
          combo: res.combo,
          rushHourActive: res.rushHourActive,
        });
      });
    },
    [serveCustomerOrder],
  );

  // Wire global online/offline listeners, API network/auth subscriptions, audio gesture unlock, and PWA install prompt
  useEffect(() => {
    initAudioOnFirstGesture();
    const handleOnline = () => {
      setOnlineStatus(true, null);
      if (useGameStore.getState().token) {
        void syncWithServer(true);
      }
    };
    const handleOffline = () => {
      setOnlineStatus(
        false,
        'لا يوجد اتصال بالإنترنت — اللعبة تتطلب اتصال دائم بالواي فاي أو البيانات',
      );
    };
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    // Direct owner admin URL (?owner=1)
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('owner') === '1' || window.location.pathname === '/owner-admin') {
        useGameStore.getState().openModal('admin');
      }
    } catch {
      // ignore
    }

    const unsubNet = subscribeNetworkStatus((online, reasonAr) => {
      setOnlineStatus(online, reasonAr ?? null);
    });
    const unsubAuth = subscribeUnauthorized(() => {
      logout(true);
    });

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      unsubNet();
      unsubAuth();
    };
  }, [setOnlineStatus, syncWithServer, logout, setDeferredInstallPrompt]);

  // Initial sync when token is present on load
  useEffect(() => {
    if (token && !player) {
      void syncWithServer(false);
    }
  }, [token, player, syncWithServer]);

  // 1-second live coin ticker + countdown watcher & 45-second authoritative server heartbeat
  useEffect(() => {
    if (!token || !player) return;

    const tickId = window.setInterval(() => {
      tickLiveState();
    }, 1000);

    const syncId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void syncWithServer(true);
      }
    }, 45_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void syncWithServer(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(tickId);
      window.clearInterval(syncId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [token, player, tickLiveState, syncWithServer]);

  // Adapt server ActiveGameEvent to AhwaCyberCanvas ActiveLiveEvent prop contract
  const canvasActiveEvent: ActiveLiveEvent | null = useMemo(() => {
    if (!activeEvent || activeEvent.resolved) return null;
    const expiresAt = Date.parse(activeEvent.endsAt);
    return {
      id: activeEvent.id,
      type: activeEvent.type,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + 60_000,
      endsAt: activeEvent.endsAt,
      titleAr: activeEvent.titleAr,
      hintAr: activeEvent.descriptionAr,
      descriptionAr: activeEvent.descriptionAr,
      resolved: activeEvent.resolved,
    };
  }, [activeEvent]);

  return (
    <div dir="rtl" className="relative h-full w-full overflow-hidden bg-[#090d16] text-slate-100">
      {!token ? (
        <AuthScreen />
      ) : isBootstrapping || !player ? (
        <div className="flex h-full w-full flex-col items-center justify-center bg-[#070b14] p-6 text-center">
          <SpriteImage
            spriteKey="app_icon"
            alt="قهوة وسايبر"
            className="h-20 w-20 rounded-2xl border-2 border-amber-400/60 shadow-2xl animate-float-slow"
            imgClassName="h-full w-full object-cover rounded-2xl"
          />
          <h1 className="mt-4 text-2xl font-black text-amber-300">قهوة وسايبر</h1>
          <p className="mt-1.5 text-xs font-bold text-slate-400">
            جاري تجهيز القهوة وتشغيل أجهزة السايبر...
          </p>
          <div className="mt-4 h-1.5 w-44 overflow-hidden rounded-full bg-slate-800">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-gradient-to-l from-amber-400 to-cyan-400" />
          </div>
        </div>
      ) : (
        <>
          {/* Full-screen PixiJS 2D Isometric World */}
          <div className="absolute inset-0 z-0">
            <AhwaCyberCanvas
              player={player}
              stations={stations}
              pendingCoins={pendingCoins}
              placementMode={placementMode}
              moveMode={moveMode}
              activeEvent={canvasActiveEvent}
              selectedStationId={selectedStationId}
              rushModeActive={rushModeActive}
              fightActive={isCustomerFightActive}
              onSelectStation={(st) => selectStation(st)}
              onPlaceAt={(gridX, gridY) => void confirmPlaceAt(gridX, gridY)}
              onMoveTo={(stationId, gridX, gridY) =>
                void confirmMoveTo(stationId, gridX, gridY)
              }
              onCollectCoins={() => void collectCoins()}
              onResolveEvent={() => void resolveActiveEvent()}
              onFightStarted={triggerLocalFight}
              onBreakFight={() => void breakCustomerFight('map')}
              onServeCustomerOrder={handleServeCustomerOrder}
            />
          </div>

          {/* HUD Overlays */}
          <TopHud />
          <IncomingRaidBanner />
          <LiveEventBanner />
          <ActiveGameplayHud lastServedFeedback={lastServedFeedback} />
          <PlacementBanner />
          <StationInspector />
          <BottomDock />

          {/* Core Modals & Drawers */}
          <BuildDrawer />
          <CharactersModal />
          <PvpModal />
          <LeaderboardModal />
          <PaymentShopModal />
          <AdminModal />
          <InstallModal />
          <ProfileModal />
        </>
      )}

      {/* Always-on Global Overlays */}
      <ToastStack />
      <OfflineGuard />
    </div>
  );
};

export default App;
