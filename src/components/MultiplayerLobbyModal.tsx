import { useCallback, useEffect, useState } from 'react';
import {
  Globe,
  Lock,
  PlusCircle,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  MultiplayerHudSnapshot,
  PublicRoomListing,
} from '../multiplayer/multiplayerClient';

interface MultiplayerLobbyModalProps {
  mp: MultiplayerHudSnapshot;
  onCheckHealth: () => Promise<boolean>;
  onFetchRooms: () => Promise<PublicRoomListing[]>;
  onChangeName: (name: string) => void;
  onJoinPublic: (name: string) => Promise<boolean>;
  onCreateRoom: (name: string, roomTitle: string, isPrivate: boolean) => Promise<boolean>;
  onJoinById: (roomId: string, name: string) => Promise<boolean>;
  onSwitchOffline: () => void;
}

export function MultiplayerLobbyModal({
  mp,
  onCheckHealth,
  onFetchRooms,
  onChangeName,
  onJoinPublic,
  onCreateRoom,
  onJoinById,
  onSwitchOffline,
}: MultiplayerLobbyModalProps) {
  const [nameInput, setNameInput] = useState(mp.localPlayerName);
  const [roomTitleInput, setRoomTitleInput] = useState('غرفة الأفق');
  const [isPrivateRoom, setIsPrivateRoom] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [serverReachable, setServerReachable] = useState<boolean | null>(null);
  const [rooms, setRooms] = useState<PublicRoomListing[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const busy = mp.status === 'connecting' || mp.status === 'reconnecting';

  const refreshLobby = useCallback(async () => {
    setRefreshing(true);
    const [ok, listed] = await Promise.all([onCheckHealth(), onFetchRooms()]);
    setServerReachable(ok);
    setRooms(listed);
    setRefreshing(false);
  }, [onCheckHealth, onFetchRooms]);

  useEffect(() => {
    void refreshLobby();
  }, [refreshLobby]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !busy) {
        onSwitchOffline();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onSwitchOffline]);

  const handleNameBlur = () => {
    onChangeName(nameInput);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Online Multiplayer Lobby"
      className="fixed inset-0 z-30 flex items-center justify-center p-3 sm:p-5 bg-black/70"
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#0e141f] border border-white/15 p-4 sm:p-6 shadow-2xl text-slate-100 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3.5">
          <div className="min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Globe className="w-5 h-5 text-sky-400 shrink-0" />
              <span>اللعب الجماعي أونلاين · Online Multiplayer</span>
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              {serverReachable === null ? (
                <span>جاري فحص الاتصال بالخادم...</span>
              ) : serverReachable ? (
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                  <Wifi className="w-3.5 h-3.5" />
                  <span>خادم Colyseus متصل وجاهز</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                  <WifiOff className="w-3.5 h-3.5" />
                  <span>تعذّر الاتصال بخادم اللعب الجماعي</span>
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono-hud text-slate-300">
                ID {mp.localPlayerId.slice(0, 12)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={onSwitchOffline}
            aria-label="العودة للوضع الفردي · Offline Mode"
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/8 hover:bg-white/15 text-xs sm:text-sm text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <X className="w-4 h-4" />
            <span>فردي Offline</span>
          </button>
        </div>

        {/* Honest error or connecting status */}
        {mp.errorMessage && (
          <div
            data-testid="mp-lobby-error"
            className="mt-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 px-3.5 py-2.5 text-xs sm:text-sm text-rose-200"
          >
            {mp.errorMessage}
          </div>
        )}

        {busy && (
          <div className="mt-3.5 rounded-lg bg-sky-950/60 border border-sky-400/40 px-3.5 py-2.5 text-xs sm:text-sm text-sky-200">
            جاري الاتصال بغرفة اللعب عبر WebSocket...
          </div>
        )}

        {/* Player Nickname & Instant Public Room Join */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6">
            <label
              htmlFor="mp-player-name"
              className="block text-xs font-semibold text-slate-300 mb-1.5"
            >
              اسم اللاعب · Player Name
            </label>
            <input
              id="mp-player-name"
              type="text"
              maxLength={20}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={handleNameBlur}
              placeholder="أدخل اسمك..."
              className="w-full rounded-lg bg-[#080c13] border border-white/15 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          <div className="sm:col-span-6">
            <button
              type="button"
              data-testid="mp-join-public"
              disabled={busy || serverReachable === false}
              onClick={() => void onJoinPublic(nameInput)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-bold text-sm transition-colors cursor-pointer whitespace-nowrap"
            >
              <Globe className="w-4 h-4" />
              <span>دخول غرفة عامة · Join Public Room</span>
            </button>
          </div>
        </div>

        {/* Create Custom Room + Join by Room Code */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-white/10">
          {/* Create Room */}
          <div className="rounded-lg bg-[#080c13] border border-white/10 p-3.5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5 mb-2.5">
              <PlusCircle className="w-4 h-4 text-emerald-400" />
              <span>إنشاء غرفة لعب · Create Room</span>
            </h3>
            <label htmlFor="mp-room-title" className="sr-only">
              Room Title
            </label>
            <input
              id="mp-room-title"
              type="text"
              maxLength={28}
              value={roomTitleInput}
              onChange={(e) => setRoomTitleInput(e.target.value)}
              placeholder="اسم الغرفة..."
              className="w-full rounded-lg bg-[#0e141f] border border-white/12 px-3 py-2 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
            />

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[#0e141f] p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setIsPrivateRoom(false)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer whitespace-nowrap ${
                    !isPrivateRoom
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  عامة Public
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrivateRoom(true)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer inline-flex items-center gap-1 whitespace-nowrap ${
                    isPrivateRoom
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <Lock className="w-3 h-3" />
                  <span>خاصة Private</span>
                </button>
              </div>

              <button
                type="button"
                data-testid="mp-create-room"
                disabled={busy || serverReachable === false}
                onClick={() => void onCreateRoom(nameInput, roomTitleInput, isPrivateRoom)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
              >
                إنشاء ودخول
              </button>
            </div>
          </div>

          {/* Join by Room ID */}
          <div className="rounded-lg bg-[#080c13] border border-white/10 p-3.5 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white mb-2.5">
                الانضمام برمز الغرفة · Join by Room ID
              </h3>
              <label htmlFor="mp-room-code" className="sr-only">
                Room ID
              </label>
              <input
                id="mp-room-code"
                type="text"
                maxLength={24}
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="مثال: H8k9xL..."
                className="w-full rounded-lg bg-[#0e141f] border border-white/12 px-3 py-2 text-xs sm:text-sm font-mono-hud text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                data-testid="mp-join-by-id"
                disabled={busy || !joinCodeInput.trim() || serverReachable === false}
                onClick={() => void onJoinById(joinCodeInput, nameInput)}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs sm:text-sm cursor-pointer whitespace-nowrap"
              >
                دخول الغرفة
              </button>
            </div>
          </div>
        </div>

        {/* Real Active Public Rooms */}
        <div className="mt-4 pt-4 border-t border-white/10">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-200 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-sky-400" />
              <span>الغرف العامة النشطة · Active Rooms ({rooms.length})</span>
            </h3>
            <button
              type="button"
              onClick={() => void refreshLobby()}
              disabled={refreshing}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white/6 hover:bg-white/12 text-xs text-slate-300 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>تحديث</span>
            </button>
          </div>

          {rooms.length === 0 ? (
            <p className="text-xs text-slate-400 bg-[#080c13] border border-white/8 rounded-lg px-3 py-2.5">
              لا توجد غرف عامة مفتوحة حاليًا — اضغط «دخول غرفة عامة» لبدء غرفة جديدة فورًا.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {rooms.map((rm) => (
                <div
                  key={rm.roomId}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[#080c13] border border-white/10 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-semibold text-white truncate">
                      {rm.roomTitle}
                    </div>
                    <div className="text-[11px] font-mono-hud text-slate-400">
                      ID: {rm.roomId} · {rm.clients}/{rm.maxClients} لاعبين
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || rm.locked || rm.clients >= rm.maxClients}
                    onClick={() => void onJoinById(rm.roomId, nameInput)}
                    className="shrink-0 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-slate-950 font-semibold text-xs cursor-pointer whitespace-nowrap"
                  >
                    انضمام
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
