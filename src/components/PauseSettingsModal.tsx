import { useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Home,
  LogOut,
  Play,
  RotateCcw,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { isFpsCapSupported } from '../engine/graphicsConfig';
import type {
  AudioSettings,
  FpsCapOption,
  GraphicsSettings,
  QualityPreset,
} from '../engine/types';
import type { MultiplayerHudSnapshot } from '../multiplayer/multiplayerClient';

interface PauseSettingsModalProps {
  isTitleMode: boolean;
  mp?: MultiplayerHudSnapshot;
  graphics: GraphicsSettings;
  selectedQuality: QualityPreset | 'auto';
  fpsCap: FpsCapOption;
  maxSupportedFps: number;
  showFps: boolean;
  audioSettings: AudioSettings;
  touchControlsEnabled: boolean;
  timeOfDay: number;
  onResume: () => void;
  onRestart: () => void;
  onSafeRespawn?: () => void;
  onResetSave: () => void;
  onReturnTitle: () => void;
  onLeaveMultiplayer?: () => void;
  onQualityChange: (preset: QualityPreset | 'auto') => void;
  onFpsCapChange: (cap: FpsCapOption) => void;
  onToggleFps: () => void;
  onToggleMute: () => void;
  onAudioChange: (partial: Partial<AudioSettings>) => void;
  onToggleTouchControls: () => void;
  onTimeOfDayChange: (hours: number) => void;
}

const PRESET_OPTIONS: Array<{ value: QualityPreset | 'auto'; labelAr: string; labelEn: string }> = [
  { value: 'auto', labelAr: 'تلقائي', labelEn: 'Auto' },
  { value: 'low', labelAr: 'منخفض', labelEn: 'Low' },
  { value: 'medium', labelAr: 'متوسط', labelEn: 'Medium' },
  { value: 'high', labelAr: 'عالي', labelEn: 'High' },
  { value: 'ultra', labelAr: 'فائق', labelEn: 'Ultra' },
];

const FPS_CAP_OPTIONS: Array<{ value: FpsCapOption; label: string }> = [
  { value: 30, label: '30' },
  { value: 60, label: '60' },
  { value: 90, label: '90' },
  { value: 120, label: '120' },
  { value: 'unlimited', label: 'مفتوح' },
];

const AUDIO_CHANNELS: Array<{
  key: 'masterVolume' | 'environmentVolume' | 'vehicleVolume' | 'characterVolume' | 'weaponsVolume';
  labelAr: string;
  labelEn: string;
}> = [
  { key: 'masterVolume', labelAr: 'الصوت الرئيسي', labelEn: 'Master' },
  { key: 'environmentVolume', labelAr: 'أصوات البيئة', labelEn: 'Environment' },
  { key: 'vehicleVolume', labelAr: 'أصوات السيارات', labelEn: 'Vehicles' },
  { key: 'characterVolume', labelAr: 'أصوات الشخصية', labelEn: 'Character' },
  { key: 'weaponsVolume', labelAr: 'أصوات الأسلحة', labelEn: 'Weapons' },
];

export function PauseSettingsModal({
  isTitleMode,
  mp,
  graphics,
  selectedQuality,
  fpsCap,
  maxSupportedFps,
  showFps,
  audioSettings,
  touchControlsEnabled,
  timeOfDay,
  onResume,
  onRestart,
  onSafeRespawn,
  onResetSave,
  onReturnTitle,
  onLeaveMultiplayer,
  onQualityChange,
  onFpsCapChange,
  onToggleFps,
  onToggleMute,
  onAudioChange,
  onToggleTouchControls,
  onTimeOfDayChange,
}: PauseSettingsModalProps) {
  const [copiedId, setCopiedId] = useState(false);

  const handleCopyRoom = () => {
    if (!mp?.roomInfo?.roomId) return;
    navigator.clipboard?.writeText(mp.roomInfo.roomId).catch(() => {});
    setCopiedId(true);
    window.setTimeout(() => setCopiedId(false), 1600);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Game Pause and Graphics Settings"
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-4 bg-black/65"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0e141f] border border-white/15 p-4 sm:p-6 shadow-2xl text-slate-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
              {isTitleMode ? 'إعدادات اللعبة' : 'توقف مؤقت · FX: LOST HORIZON'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              FX HAMZA · Auto: {graphics.preset.toUpperCase()} · Max Display: ~{maxSupportedFps}Hz
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="shrink-0 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{isTitleMode ? 'رجوع' : 'متابعة'}</span>
          </button>
        </div>

        {!isTitleMode && mp?.mode === 'online' && (
          <div className="mt-4 rounded-lg bg-[#080c13] border border-sky-400/30 p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold">
                {mp.status === 'connected' ? (
                  <>
                    <Wifi className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-300">متصل بالغرفة · Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-4 h-4 text-amber-400" />
                    <span className="text-amber-300">
                      {mp.status === 'reconnecting' ? 'جاري إعادة الاتصال...' : 'غير متصل'}
                    </span>
                  </>
                )}
              </div>
              {mp.roomInfo && (
                <span className="inline-flex items-center gap-1 font-mono-hud text-sky-300">
                  <Users className="w-3.5 h-3.5" />
                  {mp.roomInfo.playerCount}/{mp.roomInfo.maxClients}
                </span>
              )}
            </div>
            {mp.roomInfo && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-slate-300">
                <span className="truncate font-medium text-white">
                  {mp.roomInfo.roomTitle} ({mp.roomInfo.roomType === 'private' ? 'خاصة' : 'عامة'})
                </span>
                <button
                  type="button"
                  onClick={handleCopyRoom}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/8 hover:bg-white/15 font-mono-hud text-[11px] cursor-pointer"
                >
                  <span>ID: {mp.roomInfo.roomId}</span>
                  {copiedId ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-slate-400" />
                  )}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Graphics Quality Selector */}
        <div className="mt-4">
          <label className="block text-sm font-semibold text-slate-200 mb-2">
            جودة الرسومات · Graphics Quality
          </label>
          <div className="grid grid-cols-5 gap-1.5 p-1 rounded-lg bg-[#080c13] border border-white/10">
            {PRESET_OPTIONS.map((opt) => {
              const active = selectedQuality === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onQualityChange(opt.value)}
                  className={`py-2 px-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <div>{opt.labelAr}</div>
                  <div className="text-[10px] opacity-80">{opt.labelEn}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Honest Frame Rate Cap Selector */}
        <div className="mt-4">
          <div className="flex items-center justify-between mb-2">
            <label className="text-sm font-semibold text-slate-200">
              حد الإطارات · Frame Rate Cap
            </label>
            <span className="text-[11px] text-slate-400">
              دعم الشاشة الفعلي: {maxSupportedFps} FPS
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5 p-1 rounded-lg bg-[#080c13] border border-white/10">
            {FPS_CAP_OPTIONS.map((opt) => {
              const supported = isFpsCapSupported(
                opt.value,
                maxSupportedFps,
                graphics.isSoftwareGl,
              );
              const active = fpsCap === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  disabled={!supported}
                  onClick={() => supported && onFpsCapChange(opt.value)}
                  className={`py-1.5 px-1 rounded-md text-xs font-mono-hud transition-colors ${
                    !supported
                      ? 'text-slate-600 opacity-45 cursor-not-allowed'
                      : active
                        ? 'bg-sky-500 text-slate-950 font-bold cursor-pointer'
                        : 'text-slate-300 hover:bg-white/5 cursor-pointer'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Multi-Channel Audio Mixer */}
        <div className="mt-4 p-3 rounded-lg bg-[#080c13] border border-white/10">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-sm font-semibold text-slate-200">
              إعدادات الصوت · Audio Settings
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/8 hover:bg-white/15 text-xs font-medium cursor-pointer"
            >
              {audioSettings.muted ? (
                <VolumeX className="w-3.5 h-3.5 text-rose-400" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>{audioSettings.muted ? 'مكتوم · Muted' : 'مفعل · Active'}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5">
            {AUDIO_CHANNELS.map((ch) => {
              const val = Math.round((audioSettings[ch.key] ?? 0.8) * 100);
              return (
                <div key={ch.key}>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <label htmlFor={`audio-${ch.key}`} className="text-slate-300">
                      {ch.labelAr} · {ch.labelEn}
                    </label>
                    <span className="font-mono-hud text-amber-300">{val}%</span>
                  </div>
                  <input
                    id={`audio-${ch.key}`}
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={val}
                    onChange={(e) => onAudioChange({ [ch.key]: Number(e.target.value) / 100 })}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Time of Day Slider */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-sm mb-2">
            <label htmlFor="tod-slider" className="font-semibold text-slate-200">
              وقت اليوم · Time of Day
            </label>
            <span className="font-mono-hud text-xs text-amber-400">
              {String(Math.floor(timeOfDay) % 24).padStart(2, '0')}:
              {String(Math.floor((timeOfDay % 1) * 60)).padStart(2, '0')}
            </span>
          </div>
          <input
            id="tod-slider"
            type="range"
            min={0}
            max={23.9}
            step={0.1}
            value={timeOfDay}
            onChange={(e) => onTimeOfDayChange(Number(e.target.value))}
            className="w-full accent-amber-500 cursor-pointer"
          />
          <div className="flex justify-between gap-2 mt-2">
            {[
              { label: 'فجر 06:30', h: 6.5 },
              { label: 'ظهر 12:30', h: 12.5 },
              { label: 'غروب 17:50', h: 17.85 },
              { label: 'ليل 22:30', h: 22.5 },
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => onTimeOfDayChange(p.h)}
                className="flex-1 py-1.5 rounded-md bg-white/5 hover:bg-white/10 text-xs text-slate-300 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Toggles */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onToggleFps}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium cursor-pointer"
          >
            <span className="font-mono-hud text-sky-400">FPS</span>
            <span>{showFps ? 'إظهار FPS: نعم' : 'إظهار FPS: لا'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTouchControls}
            className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium cursor-pointer"
          >
            <span>أزرار الهاتف: {touchControlsEnabled ? 'نعم' : 'لا'}</span>
          </button>
        </div>

        {/* Bottom Actions */}
        <div className="mt-5 pt-3.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          {!isTitleMode && onSafeRespawn && (
            <button
              type="button"
              onClick={onSafeRespawn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs sm:text-sm font-medium text-sky-200 cursor-pointer"
            >
              <Compass className="w-4 h-4" />
              <span>نقطة آمنة</span>
            </button>
          )}

          {!isTitleMode && (
            <button
              type="button"
              onClick={onRestart}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs sm:text-sm font-medium cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>إعادة الانطلاق</span>
            </button>
          )}

          <button
            type="button"
            onClick={onResetSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-500/30 text-xs sm:text-sm font-medium text-rose-200 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>حذف الحفظ · Reset Save</span>
          </button>

          {!isTitleMode && mp?.mode === 'online' && onLeaveMultiplayer && (
            <button
              type="button"
              onClick={onLeaveMultiplayer}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs sm:text-sm font-medium text-amber-200 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>مغادرة الغرفة (فردي)</span>
            </button>
          )}

          {!isTitleMode && (
            <button
              type="button"
              onClick={onReturnTitle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs sm:text-sm font-medium text-slate-300 cursor-pointer"
            >
              <Home className="w-4 h-4" />
              <span>الرئيسية</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
