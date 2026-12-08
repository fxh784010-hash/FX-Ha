import { ChevronRight, MapPin, MessageSquare, X } from 'lucide-react';
import type { DialogueSession } from '../engine/types';

interface DialogueModalProps {
  session: DialogueSession;
  onNext: () => void;
  onClose: () => void;
}

export function DialogueModal({ session, onNext, onClose }: DialogueModalProps) {
  const line = session.lines[session.currentLine] ?? session.lines[0];
  const isLast = session.currentLine >= session.lines.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="NPC Dialogue"
      className="fixed inset-x-0 bottom-5 z-30 flex justify-center px-4 pointer-events-none"
    >
      <div className="w-full max-w-xl rounded-xl bg-[#0e141f]/95 border border-amber-400/35 p-4 sm:p-5 shadow-2xl text-slate-100 pointer-events-auto">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-bold text-white truncate">
                {session.speakerAr} · {session.speakerEn}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                <span className="text-amber-300/95 font-medium">{session.roleAr}</span>
                <span className="text-slate-600" aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 text-sky-300/90">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{session.locationAr}</span>
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الحوار · Close"
            className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-3 text-sm sm:text-base text-white leading-relaxed">{line.ar}</p>
        <p className="mt-1 text-xs text-slate-400">{line.en}</p>

        <div className="mt-4 flex items-center justify-between gap-2">
          <span className="font-mono-hud text-[11px] text-slate-400">
            {session.currentLine + 1} / {session.lines.length}
          </span>
          <button
            type="button"
            onClick={isLast ? onClose : onNext}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs sm:text-sm cursor-pointer"
          >
            <span>{isLast ? 'إنهاء · Done' : 'التالي · Next'}</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
