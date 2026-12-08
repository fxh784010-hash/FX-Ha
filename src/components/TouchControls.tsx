import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Car,
  ChevronLeft,
  ChevronRight,
  ChevronsUp,
  Crosshair,
  Hand,
  Octagon,
  Repeat,
  RotateCw,
} from 'lucide-react';
import {
  createAutoSprintState,
  updateAutoSprintOnStickMove,
  updateAutoSprintOnStickRelease,
} from '../engine/autoSprint';
import type { WeaponSnapshot } from '../engine/types';

interface TouchControlsProps {
  onMove: (x: number, y: number) => void;
  onDriveInput: (throttle: number, steer: number, brake: boolean) => void;
  onAutoSprintChange: (locked: boolean) => void;
  onJump: (held: boolean, justPressed: boolean) => void;
  onInteract: () => void;
  onToggleVehicle: () => void;
  onFireWeapon: () => void;
  onReloadWeapon: () => void;
  onSwitchWeapon: () => void;
  onOrbitCamera: (dx: number, dy: number) => void;
  canInteract: boolean;
  canEnterVehicle: boolean;
  inVehicle: boolean;
  autoSprintLocked: boolean;
  weapon: WeaponSnapshot;
}

export function TouchControls({
  onMove,
  onDriveInput,
  onAutoSprintChange,
  onJump,
  onInteract,
  onToggleVehicle,
  onFireWeapon,
  onReloadWeapon,
  onSwitchWeapon,
  onOrbitCamera,
  canInteract,
  canEnterVehicle,
  inVehicle,
  autoSprintLocked,
  weapon,
}: TouchControlsProps) {
  const [knobOffset, setKnobOffset] = useState({ x: 0, y: 0 });
  const [inSprintZone, setInSprintZone] = useState(false);

  const sprintStateRef = useRef(createAutoSprintState());
  const lastStickTimeRef = useRef(performance.now());
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const camPointerId = useRef<number | null>(null);
  const camLast = useRef({ x: 0, y: 0 });

  const onDriveInputRef = useRef(onDriveInput);
  onDriveInputRef.current = onDriveInput;

  const driveFlagsRef = useRef({
    left: false,
    right: false,
    gas: false,
    reverse: false,
    brake: false,
  });

  const emitDrive = () => {
    const f = driveFlagsRef.current;
    const throttle = (f.gas ? 1 : 0) + (f.reverse ? -1 : 0);
    const steer = (f.right ? 1 : 0) + (f.left ? -1 : 0);
    onDriveInputRef.current(throttle, steer, f.brake);
  };

  const setDriveFlag = (
    key: keyof typeof driveFlagsRef.current,
    value: boolean,
  ) => {
    if (driveFlagsRef.current[key] === value) return;
    driveFlagsRef.current[key] = value;
    emitDrive();
  };

  useEffect(() => {
    driveFlagsRef.current = {
      left: false,
      right: false,
      gas: false,
      reverse: false,
      brake: false,
    };
    onDriveInputRef.current(0, 0, false);
  }, [inVehicle]);

  const maxRadius = 40;

  const syncSprintState = (nextState: ReturnType<typeof createAutoSprintState>) => {
    const prevLocked = sprintStateRef.current.locked;
    sprintStateRef.current = nextState;
    setInSprintZone(nextState.wasInLockZone);
    if (prevLocked !== nextState.locked) {
      onAutoSprintChange(nextState.locked);
    }
  };

  const updateJoystick = (cx: number, cy: number, isTouchStart: boolean) => {
    const dx = cx - joyOrigin.current.x;
    const dy = cy - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;
    setKnobOffset({ x: kx, y: ky });

    const normX = kx / maxRadius;
    const normY = -ky / maxRadius; // +1 = pushed straight UP
    onMove(normX, normY);

    const now = performance.now();
    const dt = isTouchStart
      ? 0.016
      : Math.min(0.1, Math.max(0.008, (now - lastStickTimeRef.current) / 1000));
    lastStickTimeRef.current = now;

    if (!inVehicle) {
      const nextSprint = updateAutoSprintOnStickMove(
        sprintStateRef.current,
        normX,
        normY,
        dt,
        isTouchStart,
      );
      syncSprintState(nextSprint);
    }
  };

  const handleJoystickDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(e.clientX, e.clientY, true);
  };

  const handleJoystickMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY, false);
  };

  const handleJoystickUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);

    if (!inVehicle) {
      const nextSprint = updateAutoSprintOnStickRelease(sprintStateRef.current);
      syncSprintState(nextSprint);
    }
  };

  // Right-side touch drag zone for camera orbit
  const handleCamDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    camPointerId.current = e.pointerId;
    camLast.current = { x: e.clientX, y: e.clientY };
  };

  const handleCamMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (camPointerId.current !== e.pointerId) return;
    const dx = e.clientX - camLast.current.x;
    const dy = e.clientY - camLast.current.y;
    camLast.current = { x: e.clientX, y: e.clientY };
    onOrbitCamera(dx * 1.4, dy * 1.4);
  };

  const handleCamUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (camPointerId.current === e.pointerId) {
      camPointerId.current = null;
    }
  };

  return (
    <>
      {/* Invisible touch camera drag surface behind action controls */}
      <div
        aria-label="Touch Camera Drag Area"
        onPointerDown={handleCamDown}
        onPointerMove={handleCamMove}
        onPointerUp={handleCamUp}
        onPointerCancel={handleCamUp}
        className="fixed top-20 right-0 bottom-0 left-[38%] z-10 pointer-events-auto touch-none"
      />

      {inVehicle ? (
        <>
          {/* Driving Touch Controls: Left / Right Steering */}
          <div
            data-testid="touch-drive-steering"
            className="fixed bottom-4 left-4 sm:bottom-6 sm:left-6 z-20 flex items-center gap-2.5 pointer-events-auto"
          >
            <button
              type="button"
              aria-label="توجيه يسار · Steer Left"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDriveFlag('left', true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setDriveFlag('left', false);
              }}
              onPointerCancel={() => setDriveFlag('left', false)}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#0b0f16]/75 active:scale-95 active:bg-amber-500/80 border-2 border-white/30 flex flex-col items-center justify-center text-white shadow-xl cursor-pointer touch-none"
            >
              <ChevronLeft className="w-6 h-6" />
              <span className="text-[10px] font-bold">يسار</span>
            </button>

            <button
              type="button"
              aria-label="توجيه يمين · Steer Right"
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.setPointerCapture(e.pointerId);
                setDriveFlag('right', true);
              }}
              onPointerUp={(e) => {
                e.stopPropagation();
                setDriveFlag('right', false);
              }}
              onPointerCancel={() => setDriveFlag('right', false)}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#0b0f16]/75 active:scale-95 active:bg-amber-500/80 border-2 border-white/30 flex flex-col items-center justify-center text-white shadow-xl cursor-pointer touch-none"
            >
              <ChevronRight className="w-6 h-6" />
              <span className="text-[10px] font-bold">يمين</span>
            </button>
          </div>

          {/* Driving Touch Controls: Exit, Reverse, Brake & Gas Pedals */}
          <div
            data-testid="touch-drive-pedals"
            className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 flex flex-col items-end gap-2 pointer-events-auto"
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onToggleVehicle}
                aria-label="الخروج من السيارة · Exit Vehicle"
                className="h-10 px-3.5 rounded-full bg-rose-500/90 active:scale-95 border-2 border-white/80 flex items-center gap-1.5 text-xs font-bold text-white shadow-lg cursor-pointer"
              >
                <Car className="w-4 h-4" />
                <span>خروج</span>
              </button>
            </div>

            <div className="flex items-end gap-2">
              <button
                type="button"
                aria-label="رجوع للخلف · Reverse"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDriveFlag('reverse', true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setDriveFlag('reverse', false);
                }}
                onPointerCancel={() => setDriveFlag('reverse', false)}
                className="w-12 h-14 rounded-xl bg-[#0b0f16]/80 active:scale-95 active:bg-amber-500/80 border border-white/30 flex flex-col items-center justify-center text-slate-200 text-[10px] font-bold shadow-lg cursor-pointer touch-none"
              >
                <ArrowDown className="w-4 h-4" />
                <span>رجوع</span>
              </button>

              <button
                type="button"
                aria-label="فرامل · Brake"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDriveFlag('brake', true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setDriveFlag('brake', false);
                }}
                onPointerCancel={() => setDriveFlag('brake', false)}
                className="w-14 h-16 rounded-xl bg-rose-600/85 active:scale-95 border-2 border-white/60 flex flex-col items-center justify-center text-white text-[11px] font-bold shadow-xl cursor-pointer touch-none"
              >
                <Octagon className="w-5 h-5" />
                <span>فرامل</span>
              </button>

              <button
                type="button"
                aria-label="دواسة تسارع · Gas Pedal"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setDriveFlag('gas', true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  setDriveFlag('gas', false);
                }}
                onPointerCancel={() => setDriveFlag('gas', false)}
                className="w-15 h-20 rounded-xl bg-emerald-500/90 active:scale-95 border-2 border-white/80 flex flex-col items-center justify-center text-slate-950 text-xs font-extrabold shadow-xl cursor-pointer touch-none"
              >
                <ArrowUp className="w-6 h-6" />
                <span>تسارع</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* On-Foot Bottom-Left Virtual Joystick with PUBG/Free-Fire Auto-Sprint Lock Zone */}
          <div className="fixed bottom-4 left-4 sm:bottom-6 sm:left-6 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
            {(autoSprintLocked || inSprintZone) && (
              <div
                data-testid="autosprint-indicator"
                className="px-2 py-0.5 rounded-md border text-[10px] font-semibold flex items-center gap-1 bg-amber-500 text-slate-950 border-white/80 shadow"
              >
                <ChevronsUp className="w-3 h-3" />
                <span>{autoSprintLocked ? 'ركض تلقائي' : 'منطقة الركض'}</span>
              </div>
            )}

            <div
              role="slider"
              aria-label="Virtual Movement Joystick"
              aria-valuetext={autoSprintLocked ? 'Auto-Sprint' : 'Move'}
              onPointerDown={handleJoystickDown}
              onPointerMove={handleJoystickMove}
              onPointerUp={handleJoystickUp}
              onPointerCancel={handleJoystickUp}
              className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-[#0b0f16]/55 border border-white/20 flex items-center justify-center pointer-events-auto touch-none shadow-lg"
            >
              <div
                className={`absolute -top-1.5 w-8 h-3 rounded-full border transition-colors pointer-events-none ${
                  inSprintZone || autoSprintLocked
                    ? 'bg-amber-400 border-white'
                    : 'bg-white/15 border-white/30'
                }`}
              />
              <div className="w-18 h-18 rounded-full border border-white/10 pointer-events-none" />
              <div
                style={{
                  transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
                }}
                className={`absolute w-11 h-11 rounded-full border-2 shadow-md pointer-events-none ${
                  autoSprintLocked
                    ? 'bg-amber-400 border-white'
                    : 'bg-amber-500/85 border-white/70'
                }`}
              />
            </div>
          </div>

          {/* On-Foot Bottom-Right Combat & Action Controls */}
          <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-20 flex flex-col items-end gap-2 pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto">
              {canEnterVehicle && (
                <button
                  type="button"
                  onClick={onToggleVehicle}
                  aria-label="ركوب السيارة · Enter Vehicle"
                  className="h-11 px-3 rounded-xl active:scale-95 border-2 bg-emerald-500/90 border-white/80 text-slate-950 flex items-center gap-1.5 text-xs font-bold shadow-lg cursor-pointer"
                >
                  <Car className="w-4 h-4" />
                  <span>ركوب</span>
                </button>
              )}

              {canInteract && (
                <button
                  type="button"
                  onClick={onInteract}
                  aria-label="تفاعل · Interact"
                  className="w-11 h-11 rounded-full bg-sky-500/90 active:scale-95 border-2 border-white/75 flex items-center justify-center text-slate-950 shadow-lg cursor-pointer"
                >
                  <Hand className="w-5 h-5" />
                </button>
              )}

              <button
                type="button"
                onClick={onSwitchWeapon}
                aria-label="تبديل السلاح · Switch Weapon"
                className="h-10 px-2.5 rounded-xl bg-[#0b0f16]/82 active:scale-95 border border-white/25 flex items-center gap-1 text-[11px] font-bold text-slate-100 shadow-lg cursor-pointer"
              >
                <Repeat className="w-3.5 h-3.5 text-sky-400" />
                <span>{weapon.activeId === 'pistol' ? 'مسدس' : 'بندقية'}</span>
              </button>

              <button
                type="button"
                onClick={onReloadWeapon}
                aria-label="إعادة تعبئة · Reload"
                className="w-10 h-10 rounded-full bg-[#0b0f16]/82 active:scale-95 border border-white/25 flex items-center justify-center text-slate-100 shadow-lg cursor-pointer"
              >
                <RotateCw className={`w-4 h-4 ${weapon.isReloading ? 'animate-spin text-amber-400' : ''}`} />
              </button>
            </div>

            <div className="flex items-end gap-2.5 pointer-events-auto">
              <button
                type="button"
                aria-label="إطلاق نار · Fire Weapon"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onFireWeapon();
                }}
                className="w-15 h-15 sm:w-16 sm:h-16 rounded-full active:scale-95 border-2 border-white/80 flex flex-col items-center justify-center font-bold text-xs shadow-xl cursor-pointer touch-none bg-rose-600/90 text-white"
              >
                <Crosshair className="w-5 h-5" />
                <span className="text-[10px] font-mono-hud mt-0.5">
                  {weapon.isReloading ? '...' : `${weapon.ammoInMag}/${weapon.magSize}`}
                </span>
              </button>

              <button
                type="button"
                aria-label="قفز · Jump"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onJump(true, true);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  onJump(false, false);
                }}
                onPointerCancel={() => onJump(false, false)}
                className="w-14 h-14 sm:w-15 sm:h-15 rounded-full active:scale-95 border-2 border-white/75 flex flex-col items-center justify-center font-bold text-xs shadow-xl cursor-pointer touch-none bg-amber-500/85 text-slate-950"
              >
                <ArrowUp className="w-5 h-5" />
                <span>قفز</span>
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
