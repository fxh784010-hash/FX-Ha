import { useState } from 'react';
import {
  Car,
  Check,
  Compass,
  Copy,
  Eye,
  EyeOff,
  Map as MapIcon,
  Pause,
  RefreshCw,
  RotateCcw,
  Settings,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { getGarageQuestPromptText } from '../engine/garageQuest';
import type { PlayerStateSnapshot } from '../engine/types';
import type { MultiplayerHudSnapshot } from '../multiplayer/multiplayerClient';
import { Minimap } from './Minimap';

interface GameHUDProps {
  snapshot: PlayerStateSnapshot;
  mp: MultiplayerHudSnapshot;
  showFps: boolean;
  muted: boolean;
  hudHidden: boolean;
  onToggleHud: () => void;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onOpenMap: () => void;
  onInteract: () => void;
  onToggleVehicle: () => void;
  onSafeRespawn: () => void;
  onRetryReconnect: () => void;
  onLeaveMultiplayer: () => void;
}

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function GameHUD({
  snapshot,
  mp,
  showFps,
  muted,
  hudHidden,
  onToggleHud,
  onToggleMute,
  onOpenPause,
  onOpenMap,
  onInteract,
  onToggleVehicle,
  onSafeRespawn,
  onRetryReconnect,
  onLeaveMultiplayer,
}: GameHUDProps) {
  const [copiedRoomId, setCopiedRoomId] = useState(false);

  if (hudHidden) {
    return (
      <div className="fixed top-4 right-4 z-20 pointer-events-auto">
        <button
          type="button"
          onClick={onToggleHud}
          aria-label="إظهار الواجهة · Show HUD"
          title="إظهار الواجهة · Show HUD (H)"
          className="w-11 h-11 rounded-lg bg-[#0b0f16]/80 hover:bg-[#161e2c] border border-white/15 flex items-center justify-center text-slate-200 shadow-lg cursor-pointer"
        >
          <Eye className="w-5 h-5" />
        </button>
      </div>
    );
  }

  const handleCopyRoomId = () => {
    if (!mp.roomInfo?.roomId) return;
    navigator.clipboard?.writeText(mp.roomInfo.roomId).catch(() => {});
    setCopiedRoomId(true);
    window.setTimeout(() => setCopiedRoomId(false), 1600);
  };

  const garagePrompt = getGarageQuestPromptText(snapshot.garageQuest);
  const nearestQuestDist =
    snapshot.questMarkers.length > 0
      ? Math.round(
          Math.min(
            ...snapshot.questMarkers.map((qm) =>
              Math.hypot(qm.x - snapshot.x, qm.z - snapshot.z),
            ),
          ),
        )
      : null;
  const activeMission = snapshot.missions.find((m) => !m.completed) ?? null;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-5">
      {/* Top Row: Left Identity, Money & Quest | Right Minimap & Controls */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex flex-col gap-1.5 pointer-events-auto max-w-[245px] sm:max-w-xs">
          <div className="bg-[#0b0f16]/82 border border-white/12 rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-xs sm:text-base font-bold tracking-wider text-amber-400">
                  FX: LOST HORIZON
                </span>
                {showFps && (
                  <>
                    <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                    <span className="font-mono-hud text-[10px] sm:text-xs text-sky-400">
                      {snapshot.fps} FPS
                    </span>
                  </>
                )}
              </div>
              <span
                data-testid="hud-money"
                className="font-mono-hud text-[11px] sm:text-xs font-bold text-emerald-300"
              >
                ${snapshot.money}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-xs text-slate-300">
              <span className="font-medium text-white">{snapshot.biomeLabelAr}</span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="font-mono-hud text-slate-300">
                {formatClock(snapshot.timeOfDay)}
              </span>
              <span className="text-slate-500" aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono-hud text-amber-300">
                <Compass className="w-3 h-3" />
                {snapshot.discoveredCount}/{snapshot.totalLandmarks}
              </span>
              <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
              <span className="font-mono-hud text-purple-300 hidden sm:inline">
                أثري {snapshot.hiddenFoundCount}/{snapshot.totalHiddenCount}
              </span>
            </div>
          </div>

          {mp.mode === 'online' && (
            <div
              data-testid="hud-mp-status"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] shadow border ${
                mp.status === 'connected'
                  ? 'bg-[#0b0f16]/86 border-emerald-500/40 text-slate-100'
                  : mp.status === 'reconnecting' || mp.status === 'connecting'
                    ? 'bg-amber-950/80 border-amber-400/50 text-amber-100'
                    : 'bg-rose-950/85 border-rose-500/55 text-rose-100'
              }`}
            >
              {mp.status === 'connected' && mp.roomInfo ? (
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="font-semibold text-emerald-300">متصل</span>
                    <span className="text-slate-500" aria-hidden="true">·</span>
                    <span className="truncate text-slate-200 max-w-[100px] sm:max-w-[130px]">
                      {mp.roomInfo.roomTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      data-testid="hud-player-count"
                      className="inline-flex items-center gap-1 font-mono-hud text-sky-300 font-semibold"
                    >
                      <Users className="w-3 h-3" />
                      {mp.roomInfo.playerCount}/{mp.roomInfo.maxClients}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRoomId}
                      title={`نسخ رمز الغرفة: ${mp.roomInfo.roomId}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/8 hover:bg-white/15 font-mono-hud text-[10px] text-slate-200 cursor-pointer"
                    >
                      <span>{mp.roomInfo.roomId}</span>
                      {copiedRoomId ? (
                        <Check className="w-3 h-3 text-emerald-400" />
                      ) : (
                        <Copy className="w-3 h-3 text-slate-400" />
                      )}
                    </button>
                  </div>
                </div>
              ) : mp.status === 'reconnecting' || mp.status === 'connecting' ? (
                <div className="flex items-center gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-amber-300 animate-spin shrink-0" />
                  <span>
                    {mp.status === 'connecting'
                      ? 'جاري الاتصال بالغرفة...'
                      : `انقطع الاتصال — جاري إعادة المحاولة (${mp.reconnectAttempt})...`}
                  </span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-rose-200">
                    <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="truncate">{mp.errorMessage ?? 'تعذّر الاتصال بالخادم'}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onRetryReconnect}
                      className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-[10px] cursor-pointer"
                    >
                      إعادة المحاولة
                    </button>
                    <button
                      type="button"
                      onClick={onLeaveMultiplayer}
                      className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-100 text-[10px] cursor-pointer"
                    >
                      عودة للفردي
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {garagePrompt ? (
            <div
              data-testid="garage-quest-tracker"
              className="flex items-start gap-2 bg-[#0b0f16]/82 border border-amber-400/35 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-100 shadow"
            >
              <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 font-semibold text-amber-300">
                  <span className="truncate">{garagePrompt.titleAr}</span>
                  {nearestQuestDist !== null && (
                    <span className="font-mono-hud text-[10px] text-sky-300 shrink-0">
                      {nearestQuestDist}m
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-slate-300 truncate">
                  {garagePrompt.subtitleAr}
                </p>
              </div>
            </div>
          ) : activeMission ? (
            <div className="hidden sm:flex items-center gap-2 bg-[#0b0f16]/75 border border-white/10 rounded-lg px-3 py-1.5 text-[11px] text-slate-200">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
              <span className="truncate">{activeMission.titleAr}</span>
            </div>
          ) : null}
        </div>

        {/* Top-Right Minimap & Square Icon Controls */}
        <div className="flex items-start gap-2 pointer-events-auto">
          <div className="grid grid-cols-2 lg:flex lg:flex-col gap-1.5">
            <button
              type="button"
              onClick={onOpenMap}
              aria-label="فتح الخريطة · World Map"
              title="الخريطة · World Map (M)"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#0b0f16]/82 hover:bg-[#182234] border border-amber-400/35 flex items-center justify-center text-amber-300 shadow cursor-pointer"
            >
              <MapIcon className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              aria-label="إيقاف مؤقت وإعدادات · Pause & Settings"
              title="Settings / Pause (Esc)"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#0b0f16]/82 hover:bg-[#182234] border border-white/15 flex items-center justify-center text-slate-100 shadow cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'تشغيل الصوت · Unmute' : 'كتم الصوت · Mute'}
              title="Mute / Sound"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#0b0f16]/82 hover:bg-[#182234] border border-white/15 flex items-center justify-center text-slate-100 shadow cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleHud}
              aria-label="إخفاء الواجهة · Hide HUD"
              title="Hide HUD (H)"
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-[#0b0f16]/82 hover:bg-[#182234] border border-white/15 flex items-center justify-center text-slate-100 shadow cursor-pointer"
            >
              <EyeOff className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              aria-label="قائمة الإيقاف · Pause"
              title="Pause (P)"
              className="hidden sm:flex w-10 h-10 rounded-lg bg-[#0b0f16]/82 hover:bg-[#182234] border border-white/15 items-center justify-center text-slate-100 shadow cursor-pointer"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenMap}
            aria-label="تكبير الخريطة · Open Full Map"
            className="rounded-full cursor-pointer"
          >
            <Minimap
              playerX={snapshot.x}
              playerZ={snapshot.z}
              cameraYaw={snapshot.yaw}
              questMarkers={snapshot.questMarkers}
              remotePlayers={snapshot.remotePlayers}
            />
          </button>
        </div>
      </div>

      {/* Bottom-Center Contextual Prompts, Vehicle Telemetry & Coordinates */}
      <div className="flex flex-col items-center gap-1.5 mb-0.5">
        {snapshot.toastMessage && (
          <div className="bg-[#0b0f16]/90 border border-amber-400/45 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-medium text-amber-300 shadow-lg text-center max-w-md">
            {snapshot.toastMessage}
          </div>
        )}

        {snapshot.inVehicle && (
          <div className="pointer-events-auto bg-[#0b0f16]/88 border border-emerald-400/45 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-lg flex items-center gap-3">
            <Car className="w-4 h-4 text-emerald-400" />
            <span>{snapshot.inVehicle.nameAr}</span>
            <span className="font-mono-hud text-emerald-300">
              {snapshot.inVehicle.speedKmh} KM/H
            </span>
            <button
              type="button"
              onClick={onToggleVehicle}
              className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-xs text-slate-200 cursor-pointer"
            >
              <span className="font-mono-hud text-amber-300">[F]</span>
              <span>خروج</span>
            </button>
          </div>
        )}

        {!snapshot.inVehicle && snapshot.nearbyVehicle && (
          <button
            type="button"
            onClick={onToggleVehicle}
            className="pointer-events-auto bg-[#0b0f16]/90 hover:bg-[#162030] border border-emerald-400/60 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-lg flex items-center gap-2 cursor-pointer"
          >
            <span className="font-mono-hud px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
              F
            </span>
            <Car className="w-4 h-4 text-emerald-400" />
            <span>ركوب {snapshot.nearbyVehicle.nameAr}</span>
          </button>
        )}

        {!snapshot.inVehicle && snapshot.nearbyInteractable && (
          <button
            type="button"
            onClick={onInteract}
            className="pointer-events-auto bg-[#0b0f16]/90 hover:bg-[#162030] border border-sky-400/60 rounded-lg px-4 py-1.5 text-xs sm:text-sm font-semibold text-white shadow-lg flex items-center gap-2 cursor-pointer"
          >
            <span className="font-mono-hud px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
              E
            </span>
            <span>{snapshot.nearbyInteractable.labelAr}</span>
          </button>
        )}

        <div className="hidden lg:flex items-center gap-3 bg-[#0b0f16]/75 border border-white/10 rounded-lg px-3.5 py-1.5 text-xs text-slate-300 font-mono-hud pointer-events-auto">
          <span>X {Math.round(snapshot.x)}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>Z {Math.round(snapshot.z)}</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span>Alt {Math.round(snapshot.y)}m</span>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onSafeRespawn}
            title="العودة إلى نقطة آمنة · Safe Respawn (R)"
            className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>[R] نقطة آمنة</span>
          </button>
        </div>
      </div>
    </div>
  );
}
