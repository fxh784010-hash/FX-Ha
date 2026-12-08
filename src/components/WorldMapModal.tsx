import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  CheckCircle2,
  Compass,
  LocateFixed,
  MapPin,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getGarageQuestPromptText } from '../engine/garageQuest';
import {
  WATER_LEVEL,
  biomeAt,
  groundHeightAt,
  roadInfoAt,
} from '../engine/terrainMath';
import {
  WORLD_BUILDINGS,
  WORLD_HIDDEN_SITES,
  WORLD_LANDMARKS,
} from '../game/worldData';
import type {
  GarageQuestState,
  MissionState,
  QuestTargetMarker,
  RemotePlayerMarker,
  VehicleSnapshot,
} from '../engine/types';

interface WorldMapModalProps {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  money: number;
  discoveredHiddenIds: string[];
  garageQuest: GarageQuestState;
  questMarkers: QuestTargetMarker[];
  vehicles: VehicleSnapshot[];
  remotePlayers?: RemotePlayerMarker[];
  missions: MissionState[];
  onClose: () => void;
}

export function WorldMapModal({
  playerX,
  playerZ,
  playerYaw,
  money,
  discoveredHiddenIds,
  garageQuest,
  questMarkers,
  vehicles,
  remotePlayers = [],
  missions,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1.2);
  const [pan, setPan] = useState({ x: 0, z: 10 });
  const dragPointerId = useRef<number | null>(null);
  const dragLast = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const halfW = w / 2;
    const halfH = h / 2;
    const metersPerPixel = (390 / h) / zoom;

    const worldToPx = (wx: number, wz: number): [number, number] => [
      halfW + (wx - pan.x) / metersPerPixel,
      halfH + (wz - pan.z) / metersPerPixel,
    ];

    ctx.fillStyle = '#090e17';
    ctx.fillRect(0, 0, w, h);

    // Terrain, roads, farmland & water rasterization
    const step = 4;
    for (let py = 0; py < h; py += step) {
      const wz = pan.z + (py - halfH) * metersPerPixel;
      for (let px = 0; px < w; px += step) {
        const wx = pan.x + (px - halfW) * metersPerPixel;
        const elev = groundHeightAt(wx, wz);
        const road = roadInfoAt(wx, wz);
        const biome = biomeAt(wx, wz, elev);

        if (elev < WATER_LEVEL) {
          ctx.fillStyle = '#0f4c75';
        } else if (road.kind === 'asphalt') {
          ctx.fillStyle = '#526173';
        } else if (road.kind === 'dirt') {
          ctx.fillStyle = '#8b6845';
        } else if (biome === 'alpine_peak') {
          ctx.fillStyle = '#e2e8f0';
        } else if (biome === 'mountain') {
          ctx.fillStyle = '#475569';
        } else if (biome === 'desert') {
          ctx.fillStyle = '#b08d57';
        } else if (biome === 'shore') {
          ctx.fillStyle = '#c4ad7d';
        } else if (biome === 'farmland') {
          ctx.fillStyle = '#436932';
        } else if (biome === 'village') {
          ctx.fillStyle = '#2e5939';
        } else {
          ctx.fillStyle = '#21442e';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    // Tactical grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    for (let g = -250; g <= 250; g += 50) {
      const [gx] = worldToPx(g, 0);
      const [, gy] = worldToPx(0, g);
      if (gx >= 0 && gx <= w) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      if (gy >= 0 && gy <= h) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
    }

    // Real 1:1 Building & House footprints from authoritative worldData
    for (const b of WORLD_BUILDINGS) {
      const [bx, bz] = worldToPx(b.x, b.z);
      const bw = Math.max(4, b.w / metersPerPixel);
      const bh = Math.max(4, b.h / metersPerPixel);
      ctx.fillStyle = b.color;
      ctx.fillRect(bx - bw / 2, bz - bh / 2, bw, bh);
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - bw / 2, bz - bh / 2, bw, bh);
    }

    // Landmarks
    ctx.font = '600 11px Cairo, Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    for (const lm of WORLD_LANDMARKS) {
      const [lx, ly] = worldToPx(lm.x, lm.z);
      if (lx < -30 || lx > w + 30 || ly < -30 || ly > h + 30) continue;
      ctx.fillStyle =
        lm.kind === 'garage'
          ? '#facc15'
          : lm.kind === 'gas_station'
            ? '#fb923c'
            : lm.kind === 'farm'
              ? '#84cc16'
              : lm.kind === 'village'
                ? '#34d399'
                : '#f59e0b';
      ctx.beginPath();
      ctx.arc(lx, ly, lm.kind === 'village' || lm.kind === 'garage' ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const labelY = lm.kind === 'village' ? ly + 16 : ly - 9;
      ctx.strokeStyle = 'rgba(11, 15, 22, 0.94)';
      ctx.lineWidth = 3;
      ctx.strokeText(lm.nameAr, lx, labelY);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(lm.nameAr, lx, labelY);
    }

    // Discovered Hidden Sites only (never reveal undiscovered secret spots prematurely)
    for (const hs of WORLD_HIDDEN_SITES) {
      if (!discoveredHiddenIds.includes(hs.id)) continue;
      const [hx, hy] = worldToPx(hs.x, hs.z);
      ctx.fillStyle = '#c084fc';
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(hx, hy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(11, 15, 22, 0.94)';
      ctx.lineWidth = 3;
      ctx.strokeText(hs.nameAr, hx, hy - 9);
      ctx.fillStyle = '#e9d5ff';
      ctx.fillText(hs.nameAr, hx, hy - 9);
    }

    // Drivable Vehicles
    for (const v of vehicles) {
      const [vx, vy] = worldToPx(v.x, v.z);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1.2;
      ctx.fillRect(vx - 4, vy - 4, 8, 8);
      ctx.strokeRect(vx - 4, vy - 4, 8, 8);
    }

    // Active Quest Markers (Garage & Spare Parts)
    for (const qm of questMarkers) {
      const [qx, qy] = worldToPx(qm.x, qm.z);
      ctx.strokeStyle = qm.kind === 'garage' ? '#facc15' : '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(qx, qy, 9, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = qm.kind === 'garage' ? '#facc15' : '#38bdf8';
      ctx.beginPath();
      ctx.arc(qx, qy, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Remote Online Players
    ctx.font = '600 11px Cairo, Plus Jakarta Sans, sans-serif';
    ctx.textAlign = 'center';
    for (const rp of remotePlayers) {
      const [rx, ry] = worldToPx(rp.x, rp.z);
      const hex = `#${rp.accentColor.toString(16).padStart(6, '0')}`;
      ctx.fillStyle = hex;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(11, 15, 22, 0.94)';
      ctx.lineWidth = 3;
      ctx.strokeText(rp.name, rx, ry - 10);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(rp.name, rx, ry - 10);
    }

    // Player marker & heading
    const [px, py] = worldToPx(playerX, playerZ);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#0b0f16';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-7, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [playerX, playerZ, playerYaw, discoveredHiddenIds, vehicles, questMarkers, remotePlayers, zoom, pan]);

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragPointerId.current = e.pointerId;
    dragLast.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragPointerId.current !== e.pointerId) return;
    const dx = e.clientX - dragLast.current.x;
    const dy = e.clientY - dragLast.current.y;
    dragLast.current = { x: e.clientX, y: e.clientY };
    const rect = e.currentTarget.getBoundingClientRect();
    const visibleSpan = 390 / zoom;
    setPan((prev) => ({
      x: Math.max(-220, Math.min(220, prev.x - (dx / Math.max(1, rect.width)) * visibleSpan)),
      z: Math.max(-220, Math.min(220, prev.z - (dy / Math.max(1, rect.height)) * visibleSpan)),
    }));
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (dragPointerId.current === e.pointerId) {
      dragPointerId.current = null;
    }
  };

  const garagePrompt = getGarageQuestPromptText(garageQuest);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="World Map"
      className="fixed inset-0 z-30 flex flex-col bg-[#080c14]/96 text-slate-100"
    >
      {/* Top Tactical Map Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-white/12 bg-[#0b101b] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <Compass className="w-5 h-5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
              خريطة العالم التكتيكية · FX: LOST HORIZON
            </h2>
            <p className="text-[11px] text-slate-400 font-mono-hud">
              X {Math.round(playerX)} · Z {Math.round(playerZ)} · ${money} · مخفية{' '}
              {discoveredHiddenIds.length}/{WORLD_HIDDEN_SITES.length} · Zoom {zoom.toFixed(1)}x
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق الخريطة · Close Map"
          className="h-9 px-3 rounded-lg bg-rose-500/85 hover:bg-rose-500 flex items-center gap-1.5 text-xs font-bold text-white cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
          <span>إغلاق</span>
        </button>
      </div>

      {/* Main Split Map Body (Fits desktop & landscape mobile cleanly) */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[1fr_270px] gap-3 p-3 overflow-hidden">
        {/* Interactive Zoomable Map Canvas */}
        <div className="relative min-h-0 flex items-center justify-center bg-[#06090f] rounded-xl border border-white/12 overflow-hidden">
          <canvas
            ref={canvasRef}
            width={840}
            height={520}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={(e) => {
              const delta = e.deltaY > 0 ? -0.25 : 0.25;
              setZoom((z) => Math.max(0.85, Math.min(3.6, Number((z + delta).toFixed(2)))));
            }}
            className="w-full h-full object-cover cursor-grab active:cursor-grabbing touch-none"
          />

          {/* Floating Map Zoom & Re-Center Controls */}
          <div className="absolute bottom-3 left-3 flex items-center gap-1.5 bg-[#0b0f16]/88 border border-white/15 rounded-lg p-1 shadow-lg">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.6, Number((z + 0.35).toFixed(2))))}
              aria-label="تكبير الخريطة · Zoom In"
              className="w-8 h-8 rounded bg-white/8 hover:bg-white/16 flex items-center justify-center text-white cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.85, Number((z - 0.35).toFixed(2))))}
              aria-label="تصغير الخريطة · Zoom Out"
              className="w-8 h-8 rounded bg-white/8 hover:bg-white/16 flex items-center justify-center text-white cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPan({ x: playerX, z: playerZ });
                setZoom(1.8);
              }}
              aria-label="تحديد موقع اللاعب · Center on Player"
              title="التركيز على اللاعب"
              className="w-8 h-8 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-300 flex items-center justify-center cursor-pointer"
            >
              <LocateFixed className="w-4 h-4" />
            </button>
          </div>

          {/* Map Legend Bar */}
          <div className="hidden sm:flex absolute bottom-3 right-3 flex-wrap items-center gap-2.5 bg-[#0b0f16]/88 border border-white/15 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-200">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
              اللاعب
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-orange-400 inline-block" />
              محطة وقود
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-lime-400 inline-block" />
              مزرعة
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
              قرية الأفق
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 bg-sky-400 inline-block" />
              سيارة
            </span>
            {remotePlayers.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-300 ring-1 ring-white inline-block" />
                لاعبون ({remotePlayers.length})
              </span>
            )}
          </div>
        </div>

        {/* Right Tactical Missions & Quest Sidebar */}
        <div className="min-h-0 overflow-y-auto space-y-2.5 pr-0.5">
          <div
            className={`p-2.5 rounded-lg border text-xs ${
              garageQuest.stage === 'completed'
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-500/12 border-amber-400/40 text-amber-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-bold">
              <span className="inline-flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-amber-400" />
                {garagePrompt ? garagePrompt.titleAr : 'زيارة المرآب (مكتملة)'}
              </span>
              {garageQuest.stage === 'completed' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
            </div>
            <p className="mt-1 text-[11px] text-slate-300 leading-snug">
              {garagePrompt
                ? garagePrompt.subtitleAr
                : 'تم إصلاح السيارة في مرآب قرية الأفق وحصلت على $500.'}
            </p>
          </div>

          <h3 className="text-[11px] font-semibold tracking-wider text-amber-400 uppercase pt-1">
            مهام الاستكشاف · Free Roam
          </h3>
          <div className="space-y-1.5">
            {missions.map((m) => (
              <div
                key={m.id}
                className={`p-2 rounded-lg border text-xs ${
                  m.completed
                    ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                    : 'bg-white/5 border-white/10 text-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>{m.titleAr}</span>
                  {m.completed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                </div>
                <p className="mt-0.5 text-[10px] text-slate-400 leading-snug">
                  {m.descriptionAr}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
