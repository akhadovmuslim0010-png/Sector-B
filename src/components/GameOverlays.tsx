import { useRef, useState } from 'react';
import { Check, Copy, Gauge, Globe, KeyRound, Loader2, LogIn, RefreshCw, SlidersHorizontal, User, X } from 'lucide-react';
import {
  formatLocalizedRoomCode,
  getTranslations,
  localizeMpError,
  type LanguageCode,
} from '../game/i18n';
import {
  NICKNAME_MAX_LEN,
  sanitizeNickname,
  validateNickname,
  type LobbySize,
  type MpSnapshot,
} from '../game/multiplayer';
import type { PerfMode, PerfTier } from '../game/perfGovernor';
import type { GameState, RunStats } from '../game/types';
import { LanguageSwitcher } from './LanguageSwitcher';

interface PerfControlState {
  mode: PerfMode;
  tier: PerfTier;
  benchmarking: boolean;
  lastAvgFps: number;
  lastAvgFrameMs: number;
  fps: number;
  frameMs: number;
}

interface GameOverlaysProps {
  state: GameState;
  lang: LanguageCode;
  bestScore: number;
  lastStats: RunStats | null;
  mp: MpSnapshot;
  nickname: string;
  perf: PerfControlState;
  isMobile?: boolean;
  onChangeLanguage: (lang: LanguageCode) => void;
  onChangeNickname: (name: string) => void;
  onStart: () => void;
  onJoinPublic: () => void;
  onSetLobbySize: (size: LobbySize) => void;
  onHostPrivate: () => void;
  onJoinPrivate: (code: string) => void;
  onResume: () => void;
  onReturnTitle: () => void;
  onOpenGunsmith: () => void;
  onSetPerfMode: (mode: PerfMode) => void;
  onRerunBenchmark: () => void;
}

const PERF_MODE_IDS: PerfMode[] = ['auto', 'high', 'medium', 'low'];

export function GameOverlays({
  state,
  lang,
  bestScore,
  lastStats,
  mp,
  nickname,
  perf,
  isMobile = false,
  onChangeLanguage,
  onChangeNickname,
  onStart,
  onJoinPublic,
  onSetLobbySize,
  onHostPrivate,
  onJoinPrivate,
  onResume,
  onReturnTitle,
  onOpenGunsmith,
  onSetPerfMode,
  onRerunBenchmark,
}: GameOverlaysProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [perfOpen, setPerfOpen] = useState(false);
  const [nicknameErrorKey, setNicknameErrorKey] = useState<'nicknameRequired' | 'nicknameTooShort' | null>(null);
  const nicknameInputRef = useRef<HTMLInputElement | null>(null);
  const t = getTranslations(lang);
  const mpError = localizeMpError(lang, mp.errorMessage);
  const nicknameError = nicknameErrorKey ? t.mp.errors[nicknameErrorKey] : null;
  const displayRoomCode = formatLocalizedRoomCode(lang, mp.roomCode);

  const ensureValidNickname = (): boolean => {
    const check = validateNickname(nickname);
    if (!check.ok) {
      setNicknameErrorKey(check.errorKey ?? 'nicknameRequired');
      nicknameInputRef.current?.focus();
      return false;
    }
    setNicknameErrorKey(null);
    if (check.value !== nickname) {
      onChangeNickname(check.value);
    }
    return true;
  };

  if (state === 'playing') return null;

  const renderPerfPanel = () => (
    <div
      data-testid="perf-settings-panel"
      className="flex flex-col gap-2.5 border border-white/15 bg-black/40 p-3 font-mono-hud"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.14em] text-zinc-300">
          <Gauge className="h-3.5 w-3.5 text-amber-400" />
          {t.perf.lockTitle}
        </span>
        <span
          className={`text-[10px] font-semibold tabular-nums ${
            perf.benchmarking
              ? 'text-sky-300'
              : perf.tier === 'high'
                ? 'text-emerald-300'
                : perf.tier === 'medium'
                  ? 'text-amber-300'
                  : 'text-red-300'
          }`}
        >
          {perf.benchmarking
            ? t.perf.benchmarking
            : `${perf.mode === 'auto' ? t.perf.autoLabel : t.perf.manualLabel}: ${t.perf.tiers[perf.tier]}`}
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1" role="group" aria-label={t.perf.profileLabel}>
        {PERF_MODE_IDS.map((modeId) => {
          const active = perf.mode === modeId;
          return (
            <button
              key={modeId}
              type="button"
              data-perf-mode={modeId}
              aria-pressed={active}
              onClick={() => onSetPerfMode(modeId)}
              className={`cursor-pointer border px-1.5 py-1.5 text-[10px] font-semibold tracking-wider transition-colors ${
                active
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-zinc-950/60 text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
              }`}
            >
              {t.perf.modes[modeId]}
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[9px] text-zinc-400">
        <span className="tabular-nums whitespace-nowrap">
          {perf.lastAvgFps > 0
            ? `${t.perf.lastTest}: ${perf.lastAvgFps} ${t.perf.fpsUnit} (${perf.lastAvgFrameMs.toFixed(1)} ${t.perf.msUnit})`
            : `${t.perf.live}: ${perf.fps} ${t.perf.fpsUnit} (${Math.round(perf.frameMs)} ${t.perf.msUnit})`}
        </span>
        <button
          type="button"
          data-testid="rerun-benchmark-btn"
          disabled={perf.benchmarking}
          onClick={onRerunBenchmark}
          className="flex cursor-pointer items-center gap-1 whitespace-nowrap border border-white/20 bg-white/5 px-2 py-1 text-[9px] font-semibold tracking-wider text-zinc-100 transition-colors hover:border-amber-400/60 hover:bg-amber-500/15 hover:text-amber-200 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={`h-2.5 w-2.5 shrink-0 ${perf.benchmarking ? 'animate-spin' : ''}`} />
          {t.perf.rerun}
        </button>
      </div>
    </div>
  );

  const isConnecting = mp.status === 'connecting';

  const copyCode = (code: string) => {
    if (!code) return;
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (state === 'title') {
    return (
      <div
        className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between overflow-y-auto p-6 sm:p-12"
        style={{
          paddingTop: 'max(1.5rem, env(safe-area-inset-top))',
          paddingBottom: 'max(1.5rem, env(safe-area-inset-bottom))',
          paddingLeft: 'max(1.5rem, env(safe-area-inset-left))',
          paddingRight: 'max(1.5rem, env(safe-area-inset-right))',
        }}
      >
        {/* Subtle left-bottom scrim so typography is razor crisp over sunlit battlefield */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'linear-gradient(95deg, rgba(12,14,18,0.84) 0%, rgba(12,14,18,0.44) 48%, rgba(12,14,18,0.08) 100%)',
          }}
        />

        {/* Top row: quiet tactical emblem + language switcher + compact 45+ FPS badge/popover */}
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <svg viewBox="0 0 36 36" className="h-8 w-8 text-amber-400 sm:h-9 sm:w-9" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="M18 3L31 10v16L18 33 5 26V10L18 3z" />
              <circle cx="18" cy="18" r="4.5" fill="currentColor" fillOpacity="0.3" />
              <path d="M18 8v5M18 23v5M8 18h5M23 18h5" />
            </svg>
            <span className="font-mono-hud hud-text-shadow text-[10px] font-medium tracking-[0.2em] text-zinc-300 sm:text-xs sm:tracking-[0.22em]">
              {t.brand.eyebrow}
            </span>
          </div>

          <div className="pointer-events-auto relative flex flex-col items-end gap-1.5">
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <LanguageSwitcher
                lang={lang}
                ariaLabel={t.langSwitcherAria}
                onChange={onChangeLanguage}
                compact={isMobile}
              />
              <button
                type="button"
                data-testid="title-perf-toggle"
                aria-expanded={perfOpen}
                onClick={() => setPerfOpen((v) => !v)}
                className="flex cursor-pointer items-center gap-1.5 border border-white/15 bg-zinc-950/75 px-2.5 py-1.5 font-mono-hud text-[10px] tracking-[0.06em] text-zinc-200 shadow-lg transition-colors hover:border-amber-400/50 hover:text-white"
              >
                <Gauge className="h-3.5 w-3.5 text-amber-400" />
                <span className="tabular-nums">
                  {`45+ | ${perf.benchmarking ? t.perf.benchShort : `${perf.mode === 'auto' ? t.perf.autoLabel : t.perf.manualLabel}: ${t.perf.tiers[perf.tier]}`} | ${perf.fps} ${t.perf.fpsUnit} (${Math.round(perf.frameMs)} ${t.perf.msUnit})`}
                </span>
                {perfOpen && <X className="ml-0.5 h-3 w-3 text-zinc-400" />}
              </button>
            </div>
            {perfOpen && (
              <div className="w-[min(352px,90vw)] border border-white/15 bg-zinc-950/92 p-1 shadow-2xl">
                {renderPerfPanel()}
              </div>
            )}
          </div>
        </div>

        {/* Lower-left asymmetric Title Lockup + Multiplayer Lobby Choices */}
        <div className="relative z-10 mb-3 flex w-full max-w-md flex-col items-start gap-3.5 sm:mb-5 sm:gap-4">
          <div className="flex flex-col items-start">
            <h1
              aria-label={t.brand.logoWord}
              className="whitespace-nowrap font-display text-[clamp(3.25rem,9vw,5.75rem)] font-bold leading-none tracking-[0.06em] text-[#f4f5f6] drop-shadow-[0_3px_10px_rgba(0,0,0,0.75)]"
            >
              {t.brand.sectorPrefix}{' '}
              <span className="text-amber-500">B</span>
            </h1>
            <div className="mt-2 h-[3px] w-32 bg-amber-500" />
          </div>

          {mp.inLobby && mp.mode === 'public' ? (
            <div
              data-testid="public-lobby-panel"
              className="pointer-events-auto flex w-full flex-col gap-3 border border-amber-400/40 bg-zinc-950/88 p-4 shadow-2xl sm:p-5"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-amber-400" />
                  <span className="font-display text-xl font-bold tracking-[0.12em] text-white">
                    {t.mp.lobbyTitle}
                  </span>
                </div>
                <span
                  data-testid="lobby-count-badge"
                  className="font-mono-hud border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold tracking-wider text-amber-300 tabular-nums"
                >
                  {mp.lobbyPlayers.length} / {mp.lobbyTarget}
                </span>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-mono-hud text-[10px] font-semibold tracking-[0.16em] text-zinc-400">
                  {t.mp.lobbyPlayersLabel}
                </span>
                <div className="grid grid-cols-3 gap-1.5" role="group" aria-label={t.mp.lobbyPlayersLabel}>
                  {([2, 3, 4] as const).map((size) => {
                    const selected = mp.lobbyTarget === size;
                    const waiting = mp.lobbyCounts[size] ?? 0;
                    return (
                      <button
                        key={size}
                        type="button"
                        data-lobby-size={size}
                        aria-pressed={selected}
                        onClick={() => onSetLobbySize(size)}
                        className={`flex min-h-[44px] cursor-pointer flex-col items-center justify-center border font-display text-lg font-bold tracking-wider transition-colors ${
                          selected
                            ? 'border-amber-400 bg-amber-500 text-zinc-950'
                            : 'border-white/20 bg-zinc-900/80 text-zinc-200 hover:border-amber-400/50 hover:text-white'
                        }`}
                      >
                        <span className="leading-none">{size}</span>
                        {waiting > 0 && (
                          <span
                            className={`font-mono-hud mt-0.5 text-[9px] font-semibold leading-none tabular-nums ${
                              selected ? 'text-zinc-900/80' : 'text-amber-300/90'
                            }`}
                          >
                            {waiting}/{size}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                {Array.from({ length: mp.lobbyTarget }).map((_, idx) => {
                  const p = mp.lobbyPlayers[idx];
                  if (p) {
                    const isSelf = p.id === mp.peerId;
                    return (
                      <div
                        key={p.id}
                        data-testid="lobby-player-slot"
                        className={`flex min-h-[38px] items-center justify-between border px-3 py-1.5 font-mono-hud text-xs ${
                          isSelf
                            ? 'border-sky-400/50 bg-sky-500/12 text-white'
                            : 'border-white/15 bg-black/40 text-zinc-200'
                        }`}
                      >
                        <span className="flex items-center gap-2 font-semibold tracking-wide">
                          <User className={`h-3.5 w-3.5 ${isSelf ? 'text-sky-300' : 'text-amber-400'}`} />
                          {p.name}
                        </span>
                        {p.isHost && (
                          <span className="text-[9px] font-bold tracking-[0.16em] text-amber-300">
                            {t.pause.host}
                          </span>
                        )}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={`empty-${idx}`}
                      className="flex min-h-[38px] items-center gap-2 border border-dashed border-white/15 bg-black/25 px-3 py-1.5 font-mono-hud text-[11px] tracking-wider text-zinc-500"
                    >
                      <Loader2 className="h-3 w-3 animate-spin text-zinc-500" />
                      <span>{t.mp.lobbyWaitingSlot}</span>
                    </div>
                  );
                })}
              </div>

              <div className="font-mono-hud flex items-center justify-between gap-2 pt-0.5 text-[11px] tracking-wider text-amber-300">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  {mp.lobbyPlayers.length >= mp.lobbyTarget
                    ? t.mp.lobbyStarting
                    : t.mp.lobbyWaitingMore
                        .replace('{count}', String(mp.lobbyPlayers.length))
                        .replace('{target}', String(mp.lobbyTarget))}
                </span>
              </div>

              {mp.errorMessage && mpError && (
                <div className="font-mono-hud border-l-2 border-red-500 bg-zinc-950/85 px-2.5 py-1.5 text-[11px] text-red-300">
                  {mpError}
                </div>
              )}

              <button
                type="button"
                data-testid="lobby-leave-btn"
                onClick={onReturnTitle}
                className="min-h-[42px] w-full cursor-pointer border border-white/20 bg-white/5 font-display text-sm font-bold tracking-[0.14em] text-zinc-200 transition-colors hover:border-red-400/50 hover:bg-red-500/15 hover:text-white"
              >
                {t.mp.lobbyLeave}
              </button>
            </div>
          ) : (
          <div className="pointer-events-auto flex w-full flex-col gap-2">
            {/* Nickname / Callsign required for multiplayer */}
            <div className="flex flex-col gap-1">
              <label
                htmlFor="mp-nickname-input"
                className="font-mono-hud hud-text-shadow flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.16em] text-zinc-300"
              >
                <User className="h-3 w-3 text-amber-400" />
                {t.title.nicknameLabel}
              </label>
              <input
                ref={nicknameInputRef}
                id="mp-nickname-input"
                type="text"
                value={nickname}
                maxLength={NICKNAME_MAX_LEN}
                autoComplete="nickname"
                disabled={isConnecting}
                placeholder={t.title.nicknamePlaceholder}
                aria-label={t.title.nicknameAria}
                aria-invalid={Boolean(nicknameError)}
                data-testid="mp-nickname-input"
                onChange={(e) => {
                  const cleaned = sanitizeNickname(e.target.value);
                  onChangeNickname(cleaned);
                  if (nicknameErrorKey && validateNickname(cleaned).ok) {
                    setNicknameErrorKey(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    ensureValidNickname();
                  }
                }}
                className={`min-h-[42px] w-full border bg-zinc-950/82 px-3.5 text-sm font-medium tracking-[0.04em] text-white placeholder:font-mono-hud placeholder:text-[11px] placeholder:tracking-[0.12em] placeholder:text-zinc-500 focus:outline-none disabled:opacity-60 ${
                  nicknameError
                    ? 'border-red-500/80 focus:border-red-400'
                    : 'border-white/25 focus:border-amber-400'
                }`}
              />
              {nicknameError && (
                <div
                  role="alert"
                  data-testid="mp-nickname-error"
                  className="font-mono-hud border-l-2 border-red-500 bg-zinc-950/85 px-2.5 py-1 text-[11px] text-red-300"
                >
                  {nicknameError}
                </div>
              )}
            </div>

            {/* 1. Public Quick Match */}
            <button
              type="button"
              disabled={isConnecting}
              data-mp="public"
              onClick={(e) => {
                e.currentTarget.blur();
                if (!ensureValidNickname()) return;
                onJoinPublic();
              }}
              className="flex min-h-[46px] w-full cursor-pointer items-center justify-between bg-amber-500 px-5 py-2.5 font-display text-lg font-bold tracking-[0.12em] text-zinc-950 shadow-xl transition-colors hover:bg-amber-400 active:scale-[0.99] disabled:cursor-wait disabled:opacity-75"
            >
              <span className="flex items-center gap-2.5">
                {isConnecting && mp.mode === 'public' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Globe className="h-4 w-4" />
                )}
                {t.title.publicRoom}
              </span>
              <span className="font-mono-hud text-[10px] font-semibold tracking-widest text-zinc-900/80">
                {t.mp.lobbyBadge}
              </span>
            </button>

            {/* 2. Create Private Room */}
            <button
              type="button"
              disabled={isConnecting}
              data-mp="private-host"
              onClick={(e) => {
                e.currentTarget.blur();
                if (!ensureValidNickname()) return;
                onHostPrivate();
              }}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between border border-white/25 bg-zinc-950/75 px-5 py-2 font-display text-base font-bold tracking-[0.12em] text-zinc-100 transition-colors hover:border-amber-400/60 hover:bg-zinc-900/90 disabled:cursor-wait disabled:opacity-75"
            >
              <span className="flex items-center gap-2.5">
                {isConnecting && mp.mode === 'private_host' ? (
                  <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                ) : (
                  <KeyRound className="h-4 w-4 text-amber-400" />
                )}
                {t.title.createPrivate}
              </span>
              <span className="font-mono-hud text-[10px] tracking-widest text-zinc-400">
                {t.title.getCode}
              </span>
            </button>

            {/* Weapon Loadout & Camouflage Gunsmith */}
            <button
              type="button"
              disabled={isConnecting}
              data-open-gunsmith="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenGunsmith();
              }}
              className="flex min-h-[44px] w-full cursor-pointer items-center justify-between border border-teal-400/45 bg-zinc-950/78 px-5 py-2 font-display text-base font-bold tracking-[0.12em] text-teal-200 transition-colors hover:border-teal-300 hover:bg-teal-950/70 hover:text-white disabled:cursor-wait disabled:opacity-75"
            >
              <span className="flex items-center gap-2.5">
                <SlidersHorizontal className="h-4 w-4 text-teal-400" />
                {t.title.loadout}
              </span>
              <span className="font-mono-hud text-[10px] tracking-widest text-teal-300/80">
                {t.title.modify}
              </span>
            </button>

            {/* 3. Join Private Room */}
            <form
              className="flex w-full gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (!isConnecting && joinCode.trim().length > 0) {
                  if (!ensureValidNickname()) return;
                  onJoinPrivate(joinCode);
                }
              }}
            >
              <input
                type="text"
                value={joinCode}
                maxLength={8}
                disabled={isConnecting}
                placeholder={t.title.roomCodePlaceholder}
                aria-label={t.title.roomCodeAria}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                className="font-mono-hud min-h-[42px] flex-1 border border-white/20 bg-zinc-950/80 px-3.5 text-xs font-semibold tracking-[0.16em] text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={isConnecting || joinCode.trim().length < 4}
                data-mp="private-join"
                className="flex min-h-[42px] cursor-pointer items-center gap-1.5 border border-sky-400/55 bg-zinc-950/85 px-4 font-display text-sm font-bold tracking-[0.12em] text-sky-300 transition-colors hover:bg-sky-500/30 hover:text-white disabled:cursor-not-allowed disabled:border-white/20 disabled:text-zinc-400"
              >
                {isConnecting && mp.mode === 'private_join' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                {t.title.join}
              </button>
            </form>

            {/* Live connection feedback / error */}
            {mp.status === 'connecting' && (
              <div className="font-mono-hud hud-text-shadow flex items-center justify-between gap-2 pt-0.5 text-[11px] tracking-wider text-amber-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                  <span>
                    {mp.mode === 'public'
                      ? t.title.connectingPublic
                      : mp.mode === 'private_host'
                        ? `${t.title.creatingPrivate} (${displayRoomCode})...`
                        : `${t.title.joiningRoom} (${displayRoomCode})...`}
                  </span>
                </span>
                <button
                  type="button"
                  data-testid="lobby-cancel-btn"
                  onClick={onReturnTitle}
                  className="cursor-pointer border border-white/25 bg-zinc-950/75 px-2.5 py-1 text-[10px] font-semibold tracking-wider text-zinc-200 transition-colors hover:border-red-400/60 hover:bg-red-500/20 hover:text-white"
                >
                  {t.mp.lobbyLeave}
                </button>
              </div>
            )}
            {mp.status === 'error' && mpError && (
              <div className="font-mono-hud border-l-2 border-red-500 bg-zinc-950/80 px-2.5 py-1.5 text-[11px] text-red-300">
                {mpError}
              </div>
            )}

            {/* Quiet standalone single-player action & best score */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                data-start="true"
                disabled={isConnecting}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStart();
                }}
                className="font-mono-hud hud-text-shadow cursor-pointer border-b border-zinc-400/50 pb-0.5 text-[11px] font-semibold tracking-[0.16em] text-zinc-200 transition-colors hover:border-amber-400 hover:text-amber-300 disabled:opacity-50"
              >
                {t.title.playOffline}
              </button>
              {bestScore > 0 && (
                <div className="font-mono-hud hud-text-shadow text-[11px] tracking-wider text-zinc-300">
                  {t.title.best}: <span className="font-semibold text-white">{bestScore}</span>
                </div>
              )}
            </div>
          </div>
          )}
        </div>

        {/* Flat single-line control hint in bottom safe margin */}
        <div className="relative z-10 font-mono-hud hud-text-shadow text-[10px] leading-relaxed tracking-wider text-zinc-300/90 sm:text-[11px]">
          {isMobile ? t.title.mobileControlsHint : t.title.desktopControlsHint}
        </div>
      </div>
    );
  }

  if (state === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-4">
        <div className="hud-bar-bg flex w-full max-w-sm flex-col gap-5 border border-white/15 p-6 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col gap-1">
              <span className="font-mono-hud text-[11px] tracking-[0.18em] text-zinc-400">{t.brand.logoWord}</span>
              <h2 className="font-display text-4xl font-bold tracking-wider text-white">{t.pause.title}</h2>
            </div>
            <LanguageSwitcher
              lang={lang}
              ariaLabel={t.langSwitcherAria}
              onChange={onChangeLanguage}
              compact
            />
          </div>

          {mp.active && (
            <div className="flex items-center justify-between border border-white/15 bg-black/35 px-3 py-2 font-mono-hud text-xs">
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] tracking-widest text-zinc-400">
                  {mp.role === 'host' ? t.pause.host : t.pause.client} · {mp.playerCount} {t.pause.player}
                  {nickname.trim() ? ` · ${nickname.trim()}` : ''}
                </span>
                <span className="font-bold tracking-[0.16em] text-amber-300">{displayRoomCode}</span>
              </div>
              <button
                type="button"
                onClick={() => copyCode(mp.roomCode)}
                className="flex cursor-pointer items-center gap-1 border border-white/20 px-2 py-1 text-[10px] text-zinc-200 hover:bg-white/10"
              >
                {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copied ? t.pause.copied : t.pause.code}
              </button>
            </div>
          )}

          {renderPerfPanel()}

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onResume}
              className="min-h-[48px] cursor-pointer bg-amber-500 py-3 font-display text-lg font-bold tracking-[0.12em] text-zinc-950 transition-colors hover:bg-amber-400"
            >
              {t.pause.resume}
            </button>
            {mp.role !== 'client' && (
              <button
                type="button"
                onClick={onStart}
                className="min-h-[48px] cursor-pointer border border-white/20 bg-white/10 py-2.5 font-display text-base font-semibold tracking-[0.12em] text-white transition-colors hover:bg-white/20"
              >
                {t.pause.restart}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenGunsmith}
              className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 border border-teal-400/40 bg-teal-950/35 py-2.5 font-display text-base font-semibold tracking-[0.12em] text-teal-200 transition-colors hover:border-teal-300 hover:bg-teal-900/50 hover:text-white"
            >
              <SlidersHorizontal className="h-4 w-4" />
              {t.pause.loadout}
            </button>
            <button
              type="button"
              onClick={onReturnTitle}
              className="min-h-[48px] cursor-pointer border border-white/10 py-2.5 font-display text-base font-semibold tracking-[0.12em] text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              {mp.active ? t.pause.leaveRoom : t.pause.mainMenu}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Victory / Game Over Modal
  const isVictory = lastStats?.outcome === 'victory';
  const secs = Math.floor(lastStats?.elapsed ?? 0);
  const timeFmt = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
      <div className="hud-bar-bg flex w-full max-w-md flex-col gap-5 border border-white/20 p-6 shadow-2xl sm:gap-6 sm:p-8">
        <div className="flex flex-col gap-1">
          <span
            className={`font-mono-hud text-xs font-semibold tracking-[0.2em] ${
              isVictory ? 'text-sky-400' : 'text-red-400'
            }`}
          >
            {isVictory ? t.gameover.victoryTitle : t.gameover.defeatTitle}
          </span>
          <h2 className="font-display text-4xl font-bold tracking-wider text-white sm:text-5xl">
            {isVictory ? t.gameover.victoryBadge : t.gameover.defeatBadge}
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-3 border-y border-white/10 py-4 font-mono-hud">
          <div>
            <div className="text-[10px] tracking-widest text-zinc-400">{t.gameover.scoreBest}</div>
            <div className="mt-0.5 text-2xl font-bold text-white">
              {lastStats?.score ?? 0}
              <span className="ml-1.5 text-sm font-normal text-zinc-400">/ {lastStats?.bestScore ?? bestScore}</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] tracking-widest text-zinc-400">{t.gameover.eliminations}</div>
            <div className="mt-0.5 text-2xl font-bold text-white">
              {lastStats?.kills ?? 0}
              <span className="ml-1.5 text-xs font-normal text-amber-400">
                ({lastStats?.headshots ?? 0} {t.gameover.headshotsShort})
              </span>
            </div>
          </div>
          <div>
            <div className="text-[10px] tracking-widest text-zinc-400">{t.gameover.accuracy}</div>
            <div className="mt-0.5 text-xl font-semibold text-white">{lastStats?.accuracy ?? 0}%</div>
          </div>
          <div>
            <div className="text-[10px] tracking-widest text-zinc-400">{t.gameover.duration}</div>
            <div className="mt-0.5 text-xl font-semibold text-white">{timeFmt}</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="min-h-[48px] cursor-pointer bg-amber-500 py-3.5 font-display text-xl font-bold tracking-[0.14em] text-zinc-950 transition-colors hover:bg-amber-400"
          >
            {isVictory ? t.gameover.playAgain : t.gameover.retry}
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="min-h-[48px] cursor-pointer border border-white/15 py-2.5 font-display text-base font-semibold tracking-[0.12em] text-zinc-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            {t.gameover.mainMenu}
          </button>
        </div>
      </div>
    </div>
  );
}
