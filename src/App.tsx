import { useCallback, useEffect, useRef, useState } from 'react';
import { GameOverlays } from './components/GameOverlays';
import { GunsmithScreen } from './components/GunsmithScreen';
import { MobileControls } from './components/MobileControls';
import { TacticalHud } from './components/TacticalHud';
import { FpsGameEngine } from './game/engine';
import {
  loadSavedLanguage,
  saveLanguage,
  syncDocumentLanguage,
  type LanguageCode,
} from './game/i18n';
import { loadSavedLoadouts, type AllLoadouts } from './game/loadout';
import { loadSavedNickname, saveNickname, validateNickname, type LobbySize } from './game/multiplayer';
import type { PerfMode } from './game/perfGovernor';
import type { HudSnapshot, RunStats, WeaponId } from './game/types';

function detectMobileView(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 900;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FpsGameEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [lastStats, setLastStats] = useState<RunStats | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(() => detectMobileView());
  const [gunsmithOpen, setGunsmithOpen] = useState(false);
  const [loadouts, setLoadouts] = useState<AllLoadouts>(() => loadSavedLoadouts());
  const [lang, setLang] = useState<LanguageCode>(() => loadSavedLanguage());
  const [nickname, setNickname] = useState<string>(() => loadSavedNickname());
  const [lobbySize, setLobbySize] = useState<LobbySize>(2);

  useEffect(() => {
    syncDocumentLanguage(lang);
    engineRef.current?.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    const update = () => setIsMobile(detectMobileView());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new FpsGameEngine(
      container,
      (snap) => {
        setHud(snap);
      },
      (stats) => {
        setLastStats(stats);
      }
    );
    engine.setLanguage(loadSavedLanguage());
    const savedNick = loadSavedNickname();
    if (savedNick) {
      engine.setPlayerCallsign(savedNick);
    }
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startGame();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleChangeLanguage = useCallback((next: LanguageCode) => {
    saveLanguage(next);
    setLang(next);
    syncDocumentLanguage(next);
    engineRef.current?.setLanguage(next);
  }, []);

  const handleStart = useCallback(() => {
    setGunsmithOpen(false);
    engineRef.current?.startGame();
  }, []);

  const handleOpenGunsmith = useCallback(() => {
    const current = engineRef.current?.getLoadouts();
    if (current) setLoadouts(current);
    setGunsmithOpen(true);
  }, []);

  const handleCloseGunsmith = useCallback(() => {
    setGunsmithOpen(false);
  }, []);

  const handleChangeLoadouts = useCallback((next: AllLoadouts) => {
    setLoadouts(next);
    engineRef.current?.setLoadouts(next);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseGame();
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.leaveMultiplayer();
  }, []);

  const handleChangeNickname = useCallback((next: string) => {
    setNickname(next);
    saveNickname(next);
    const trimmed = next.trim();
    if (trimmed) {
      engineRef.current?.setPlayerCallsign(trimmed);
    }
  }, []);

  const handleJoinPublic = useCallback(() => {
    const check = validateNickname(nickname);
    if (!check.ok) return;
    saveNickname(check.value);
    engineRef.current?.setPlayerCallsign(check.value);
    void engineRef.current?.startPublicMatch(lobbySize);
  }, [nickname, lobbySize]);

  const handleSetLobbySize = useCallback((size: LobbySize) => {
    setLobbySize(size);
    engineRef.current?.setPublicLobbySize(size);
  }, []);

  const handleHostPrivate = useCallback(() => {
    const check = validateNickname(nickname);
    if (!check.ok) return;
    saveNickname(check.value);
    engineRef.current?.setPlayerCallsign(check.value);
    void engineRef.current?.hostPrivateMatch();
  }, [nickname]);

  const handleJoinPrivate = useCallback((code: string) => {
    const check = validateNickname(nickname);
    if (!check.ok) return;
    saveNickname(check.value);
    engineRef.current?.setPlayerCallsign(check.value);
    void engineRef.current?.joinPrivateMatch(code);
  }, [nickname]);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleToggleHaptics = useCallback(() => {
    engineRef.current?.toggleHaptics();
  }, []);

  const handleToggleShadows = useCallback(() => {
    engineRef.current?.toggleShadows();
  }, []);

  const handleSetPerfMode = useCallback((mode: PerfMode) => {
    engineRef.current?.setPerfMode(mode);
  }, []);

  const handleRerunBenchmark = useCallback(() => {
    engineRef.current?.rerunPerfBenchmark();
  }, []);

  const handleSwitchWeapon = useCallback((id: WeaponId) => {
    engineRef.current?.switchWeapon(id);
  }, []);

  const handleTouchMove = useCallback((x: number, y: number) => {
    engineRef.current?.setTouchMove(x, y);
  }, []);

  const handleTouchLook = useCallback((dx: number, dy: number) => {
    engineRef.current?.addTouchLook(dx, dy);
  }, []);

  const handleTouchFire = useCallback((active: boolean) => {
    engineRef.current?.setTouchFire(active);
  }, []);

  const handleToggleAds = useCallback(() => {
    engineRef.current?.toggleTouchAds();
  }, []);

  const handleReload = useCallback(() => {
    engineRef.current?.startReload();
  }, []);

  const handleGrenade = useCallback(() => {
    engineRef.current?.throwGrenade();
  }, []);

  const handleToggleCrouch = useCallback(() => {
    engineRef.current?.toggleCrouch();
  }, []);

  const handleJump = useCallback(() => {
    engineRef.current?.jump();
  }, []);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#121417]">
      {/* Isolated WebGL canvas host */}
      <div
        ref={mountRef}
        data-testid="game-canvas-host"
        className="h-full w-full"
      />

      {hud && hud.state === 'playing' && (
        <TacticalHud
          hud={hud}
          lang={lang}
          isMobile={isMobile}
          onPause={handlePause}
          onToggleMute={handleToggleMute}
          onToggleHaptics={handleToggleHaptics}
          onToggleShadows={handleToggleShadows}
          onSwitchWeapon={handleSwitchWeapon}
        />
      )}

      {hud && hud.state === 'playing' && isMobile && (
        <MobileControls
          hud={hud}
          lang={lang}
          onMove={handleTouchMove}
          onLook={handleTouchLook}
          onFire={handleTouchFire}
          onToggleAds={handleToggleAds}
          onReload={handleReload}
          onGrenade={handleGrenade}
          onToggleCrouch={handleToggleCrouch}
          onJump={handleJump}
        />
      )}

      {hud && !gunsmithOpen && (
        <GameOverlays
          state={hud.state}
          lang={lang}
          bestScore={hud.bestScore}
          lastStats={lastStats}
          mp={hud.mp}
          nickname={nickname}
          perf={{
            mode: hud.perfMode,
            tier: hud.perfTier,
            benchmarking: hud.perfBenchmarking,
            lastAvgFps: hud.perfLastAvgFps,
            lastAvgFrameMs: hud.perfLastAvgFrameMs,
            fps: hud.fps,
            frameMs: hud.frameMs,
          }}
          isMobile={isMobile}
          onChangeLanguage={handleChangeLanguage}
          onChangeNickname={handleChangeNickname}
          onStart={handleStart}
          onJoinPublic={handleJoinPublic}
          onSetLobbySize={handleSetLobbySize}
          onHostPrivate={handleHostPrivate}
          onJoinPrivate={handleJoinPrivate}
          onResume={handleResume}
          onReturnTitle={handleReturnTitle}
          onOpenGunsmith={handleOpenGunsmith}
          onSetPerfMode={handleSetPerfMode}
          onRerunBenchmark={handleRerunBenchmark}
        />
      )}

      {gunsmithOpen && (
        <GunsmithScreen
          lang={lang}
          initialLoadouts={loadouts}
          onChangeLanguage={handleChangeLanguage}
          onChangeLoadouts={handleChangeLoadouts}
          onClose={handleCloseGunsmith}
          onDeploy={handleStart}
        />
      )}
    </main>
  );
}
