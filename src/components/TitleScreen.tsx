import { useEffect } from 'react';
import { Globe, Play, RotateCcw, SlidersHorizontal, User } from 'lucide-react';

interface TitleScreenProps {
  hasSave: boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenOnlineLobby: () => void;
  onOpenSettings: () => void;
}

export function TitleScreen({
  hasSave,
  onContinue,
  onNewGame,
  onOpenOnlineLobby,
  onOpenSettings,
}: TitleScreenProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (hasSave) onContinue();
        else onNewGame();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hasSave, onContinue, onNewGame]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 md:p-12 pointer-events-none">
      {/* Subtle directional scrim over left side so live 3D world remains bright and legible */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(11,15,22,0.84) 0%, rgba(11,15,22,0.46) 44%, rgba(11,15,22,0.08) 100%)',
        }}
      />

      {/* Top Crest & Genre Tag */}
      <div className="relative z-10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <svg
            width="34"
            height="34"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <polygon
              points="18,2 34,11 34,25 18,34 2,25 2,11"
              stroke="#f59e0b"
              strokeWidth="1.75"
              fill="rgba(11,15,22,0.78)"
            />
            <path
              d="M8 23L14.5 13L19.5 19.5L23 15L28 23H8Z"
              fill="#f59e0b"
              fillOpacity="0.9"
            />
          </svg>
          <div>
            <span className="font-display text-xs sm:text-sm tracking-[0.2em] text-amber-400 font-semibold block">
              OPEN WORLD · FREE ROAM
            </span>
            <span className="text-[11px] text-slate-300/85 tracking-wider">
              Developer: FX HAMZA
            </span>
          </div>
        </div>
      </div>

      {/* Main Title Lockup & Online / Offline Mode Selection */}
      <div className="relative z-10 max-w-xl my-auto pointer-events-auto">
        <h1 className="font-display text-3xl sm:text-5xl md:text-6xl font-bold tracking-tight text-white leading-[1.05] drop-shadow-md">
          FX: LOST HORIZON
        </h1>
        <p className="mt-2.5 text-sm sm:text-base text-slate-200/90 leading-relaxed max-w-md">
          حياة حرة في عالم مفتوح ثلاثي الأبعاد: قرى مأهولة، مركبات قابلة للقيادة، جبال شاهقة، غابات، وبحيرات مع لعب فردي وجماعي أونلاين.
        </p>

        {/* Clear Mode Selection: Offline vs Online */}
        <div className="mt-5 sm:mt-6 flex flex-wrap items-center gap-2.5 sm:gap-3">
          {hasSave ? (
            <>
              <button
                type="button"
                data-start="true"
                onClick={onContinue}
                className="inline-flex items-center gap-2.5 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-semibold text-sm sm:text-base transition-all shadow-lg cursor-pointer whitespace-nowrap"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>متابعة (Offline)</span>
              </button>

              <button
                type="button"
                onClick={onNewGame}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#0b0f16]/85 hover:bg-[#161e2c] border border-white/15 text-slate-100 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-4 h-4 text-sky-400" />
                <span>بداية جديدة</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onNewGame}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-semibold text-sm sm:text-base transition-all shadow-lg cursor-pointer whitespace-nowrap"
            >
              <User className="w-4 h-4" />
              <span>لعب فردي · Offline</span>
            </button>
          )}

          <button
            type="button"
            data-testid="open-online-lobby"
            onClick={onOpenOnlineLobby}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-bold text-sm sm:text-base transition-all shadow-lg cursor-pointer whitespace-nowrap"
          >
            <Globe className="w-4 h-4" />
            <span>لعب جماعي · Online</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#0b0f16]/85 hover:bg-[#161e2c] border border-white/15 text-slate-100 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            <span>الإعدادات</span>
          </button>
        </div>
      </div>

      {/* Clean single-line control hint */}
      <div className="relative z-10 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] sm:text-xs text-slate-300/85">
        <span>WASD حركة</span>
        <span aria-hidden="true">·</span>
        <span>Space قفز/فرامل</span>
        <span aria-hidden="true">·</span>
        <span>Shift ركض</span>
        <span aria-hidden="true">·</span>
        <span>E تفاعل</span>
        <span aria-hidden="true">·</span>
        <span>F سيارة</span>
        <span aria-hidden="true">·</span>
        <span>M الخريطة</span>
      </div>
    </div>
  );
}
