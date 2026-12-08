import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Smartphone } from 'lucide-react';
import { OpenWorldEngine } from './engine/OpenWorldEngine';
import { probeMaxSupportedFps } from './engine/graphicsConfig';
import { clearSavedGame, loadSavedGame, persistSavedGame } from './engine/saveSystem';
import {
  createInitialGarageQuest,
  getGarageQuestMarkers,
} from './engine/garageQuest';
import {
  DEFAULT_AUDIO_SETTINGS,
  INITIAL_MISSIONS,
  WORLD_HIDDEN_SITES,
  WORLD_LANDMARKS,
} from './game/worldData';
import type {
  AudioSettings,
  DialogueSession,
  FpsCapOption,
  GameState,
  GraphicsSettings,
  PlayerStateSnapshot,
  QualityPreset,
} from './engine/types';
import { TitleScreen } from './components/TitleScreen';
import { GameHUD } from './components/GameHUD';
import { TouchControls } from './components/TouchControls';
import { PauseSettingsModal } from './components/PauseSettingsModal';
import { WorldMapModal } from './components/WorldMapModal';
import { DialogueModal } from './components/DialogueModal';
import { MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import {
  MultiplayerClient,
  type MultiplayerHudSnapshot,
} from './multiplayer/multiplayerClient';

const DEFAULT_GARAGE_QUEST = createInitialGarageQuest();

const INITIAL_SNAPSHOT: PlayerStateSnapshot = {
  x: 0,
  y: 4,
  z: 4,
  yaw: 0,
  speed: 0,
  isGrounded: true,
  isSprinting: false,
  autoSprintLocked: false,
  isInWater: false,
  inVehicle: null,
  nearbyVehicle: null,
  biome: 'road_asphalt',
  biomeLabelAr: 'الطريق الأسفلتي',
  biomeLabelEn: 'Asphalt Highway',
  timeOfDay: 10.5,
  fps: 60,
  nearbyInteractable: null,
  discoveredCount: 1,
  totalLandmarks: WORLD_LANDMARKS.length,
  discoveredHiddenIds: [],
  hiddenFoundCount: 0,
  totalHiddenCount: WORLD_HIDDEN_SITES.length,
  missions: INITIAL_MISSIONS,
  money: 0,
  garageQuest: DEFAULT_GARAGE_QUEST,
  questMarkers: getGarageQuestMarkers(DEFAULT_GARAGE_QUEST),
  vehicles: [],
  remotePlayers: [],
  weapon: {
    activeId: 'pistol',
    nameAr: 'مسدس تكتيكي',
    nameEn: 'Tactical Pistol',
    ammoInMag: 12,
    magSize: 12,
    reserveAmmo: 84,
    isReloading: false,
    reloadProgress: 0,
    targetsHit: 0,
    totalTargets: 6,
  },
  toastMessage: null,
};

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.innerWidth < 820 ||
    (window.innerWidth <= 960 && window.innerHeight <= 520)
  );
}

function isNarrowPortraitMobile(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
    window.innerWidth < 640 &&
    window.innerHeight > window.innerWidth * 1.15
  );
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<OpenWorldEngine | null>(null);

  const initialSave = useMemo(() => loadSavedGame(), []);
  const [hasSave, setHasSave] = useState<boolean>(() => initialSave !== null);

  const [gameState, setGameState] = useState<GameState>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'playing';
    }
    return 'title';
  });
  const [settingsOpenInTitle, setSettingsOpenInTitle] = useState(false);
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [dialogue, setDialogue] = useState<DialogueSession | null>(null);
  const [snapshot, setSnapshot] = useState<PlayerStateSnapshot>(INITIAL_SNAPSHOT);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const [mpSnapshot, setMpSnapshot] = useState<MultiplayerHudSnapshot>(() => ({
    mode: 'offline',
    status: 'offline',
    localPlayerId: '',
    localPlayerName: 'مستكشف الأفق',
    roomInfo: null,
    remotePlayers: [],
    errorMessage: null,
    reconnectAttempt: 0,
  }));

  const [graphics, setGraphics] = useState<GraphicsSettings>({
    preset: 'high',
    isAutoDetected: true,
    isSoftwareGl: false,
    pixelRatio: 1,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    chunkRadius: 3,
    fogDensity: 0.0033,
    foliageMultiplier: 1,
    lodHighDistance: 85,
    lodMedDistance: 175,
    waterReflections: true,
    antialias: true,
  });
  const [selectedQuality, setSelectedQuality] = useState<QualityPreset | 'auto'>(
    () => initialSave?.settings.quality ?? 'auto',
  );
  const [fpsCap, setFpsCap] = useState<FpsCapOption>(
    () => initialSave?.settings.fpsCap ?? 60,
  );
  const [maxSupportedFps, setMaxSupportedFps] = useState(60);
  const [showFps, setShowFps] = useState<boolean>(() => initialSave?.settings.showFps ?? true);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => ({
    ...DEFAULT_AUDIO_SETTINGS,
    ...(initialSave?.audio ?? {}),
    muted: initialSave?.settings.muted ?? false,
  }));
  const [hudHidden, setHudHidden] = useState(false);
  const [touchControlsEnabled, setTouchControlsEnabled] = useState(detectTouchDevice);
  const [portraitHint, setPortraitHint] = useState(isNarrowPortraitMobile);
  const touchOverriddenRef = useRef(false);
  const [contextLost, setContextLost] = useState(false);
  const [worldReady, setWorldReady] = useState(false);

  const saveCurrentGame = useCallback(() => {
    if (!engineRef.current) return;
    const data = engineRef.current.exportSaveData({
      quality: selectedQuality,
      fpsCap,
      showFps,
      muted: audioSettings.muted,
    });
    persistSavedGame(data);
    setHasSave(true);
  }, [selectedQuality, fpsCap, showFps, audioSettings.muted]);

  useEffect(() => {
    const onResize = () => {
      if (!touchOverriddenRef.current) {
        setTouchControlsEnabled(detectTouchDevice());
      }
      setPortraitHint(isNarrowPortraitMobile());
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync body dataset state & auto-pause while Map modal is open
  useEffect(() => {
    const effectiveState = mapOpen && gameState === 'playing' ? 'paused' : gameState;
    document.body.dataset.state = gameState;
    engineRef.current?.setGameState(effectiveState);
  }, [gameState, mapOpen]);

  // Mount Three.js OpenWorldEngine & MultiplayerClient once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const mp = new MultiplayerClient({
      onHudChange: (hudSnap) => setMpSnapshot(hudSnap),
      onRemoteUpsert: (player) => engineRef.current?.upsertRemotePlayer(player),
      onRemoteRemove: (playerId) => engineRef.current?.removeRemotePlayer(playerId),
      onRemoteClear: () => engineRef.current?.clearRemotePlayers(),
      onNotice: (msg) => engineRef.current?.notifyMultiplayerToast(msg),
    });
    mpClientRef.current = mp;
    setMpSnapshot(mp.getSnapshot());

    const readyFallbackTimer = window.setTimeout(() => {
      setWorldReady(true);
    }, 2500);

    const engine = new OpenWorldEngine(
      mount,
      {
        onSnapshot: (snap) => setSnapshot(snap),
        onContextLost: (lost) => setContextLost(lost),
        onOpenDialogue: (session) => setDialogue(session),
        onLocalPose: (pose) => mpClientRef.current?.sendLocalPose(pose),
        onReady: () => {
          clearTimeout(readyFallbackTimer);
          setWorldReady(true);
        },
        onGraphicsChange: (nextGfx) => setGraphics(nextGfx),
      },
      initialSave,
    );
    engineRef.current = engine;
    const gfx = engine.getGraphicsSettings();
    setGraphics(gfx);

    const cancelProbe = probeMaxSupportedFps(gfx.isSoftwareGl, (maxFps) => {
      setMaxSupportedFps(maxFps);
      if (gfx.isSoftwareGl) {
        setFpsCap(30);
        engine.setFpsCap(30);
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.setGameState('playing');
    }

    return () => {
      clearTimeout(readyFallbackTimer);
      cancelProbe();
      mp.dispose();
      mpClientRef.current = null;
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialSave]);

  // Trigger fast reconnect when browser regains network connectivity
  useEffect(() => {
    const handleOnline = () => {
      const snap = mpClientRef.current?.getSnapshot();
      if (snap && (snap.status === 'reconnecting' || snap.status === 'error')) {
        void mpClientRef.current?.retryReconnectNow();
      }
    };
    const handleOffline = () => {
      const snap = mpClientRef.current?.getSnapshot();
      if (snap && snap.mode === 'online') {
        engineRef.current?.notifyMultiplayerToast('انقطع اتصال الإنترنت — بانتظار عودة الشبكة');
      }
    };
    const handlePageHide = () => {
      mpClientRef.current?.dispose();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, []);

  // Periodic auto-save while playing & save on visibilitychange
  useEffect(() => {
    if (gameState !== 'playing') return;
    const timer = window.setInterval(saveCurrentGame, 5000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') saveCurrentGame();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [gameState, saveCurrentGame]);

  // Global keyboard shortcuts (Pause Esc/P, Map M, Hide HUD H)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (dialogue) {
          setDialogue(null);
          engineRef.current?.clearNpcTalking();
        } else if (mapOpen) {
          setMapOpen(false);
        } else if (gameState === 'playing') {
          saveCurrentGame();
          setGameState('paused');
        } else if (gameState === 'paused') {
          setGameState('playing');
        } else if (settingsOpenInTitle) {
          setSettingsOpenInTitle(false);
        }
      } else if (e.code === 'KeyP' && !e.repeat) {
        if (gameState === 'playing' && !mapOpen) {
          saveCurrentGame();
          setGameState('paused');
        } else if (gameState === 'paused') {
          setGameState('playing');
        }
      } else if (e.code === 'KeyM' && gameState === 'playing' && !e.repeat) {
        setMapOpen((v) => !v);
      } else if (e.code === 'KeyH' && gameState === 'playing' && !e.repeat) {
        setHudHidden((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gameState, settingsOpenInTitle, mapOpen, dialogue, saveCurrentGame]);

  const tryLockLandscape = () => {
    try {
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (mode: string) => Promise<void>;
      };
      orientation?.lock?.('landscape').catch(() => {});
    } catch {
      // Orientation lock is optional and requires fullscreen on some browsers
    }
  };

  const handleContinue = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    tryLockLandscape();
    engineRef.current?.unlockAudio();
    void mpClientRef.current?.disconnectToOffline();
    setOnlineLobbyOpen(false);
    setSettingsOpenInTitle(false);
    setGameState('playing');
  }, []);

  const handleNewGame = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    tryLockLandscape();
    engineRef.current?.unlockAudio();
    void mpClientRef.current?.disconnectToOffline();
    if (hasSave) {
      clearSavedGame();
      engineRef.current?.restartWorld();
      setHasSave(false);
    }
    setOnlineLobbyOpen(false);
    setSettingsOpenInTitle(false);
    setGameState('playing');
  }, [hasSave]);

  const enterOnlineSession = useCallback(() => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    tryLockLandscape();
    engineRef.current?.unlockAudio();
    setOnlineLobbyOpen(false);
    setSettingsOpenInTitle(false);
    setGameState('playing');
  }, []);

  const handleJoinPublicRoom = useCallback(
    async (name: string) => {
      if (!mpClientRef.current) return false;
      const pose = engineRef.current?.getLocalPosePayload();
      const ok = await mpClientRef.current.joinPublicRoom(name, pose);
      if (ok) enterOnlineSession();
      return ok;
    },
    [enterOnlineSession],
  );

  const handleCreateRoom = useCallback(
    async (name: string, title: string, isPrivate: boolean) => {
      if (!mpClientRef.current) return false;
      const pose = engineRef.current?.getLocalPosePayload();
      const ok = await mpClientRef.current.createCustomRoom(name, title, isPrivate, pose);
      if (ok) enterOnlineSession();
      return ok;
    },
    [enterOnlineSession],
  );

  const handleJoinRoomById = useCallback(
    async (roomId: string, name: string) => {
      if (!mpClientRef.current) return false;
      const pose = engineRef.current?.getLocalPosePayload();
      const ok = await mpClientRef.current.joinRoomById(roomId, name, pose);
      if (ok) enterOnlineSession();
      return ok;
    },
    [enterOnlineSession],
  );

  const handleLeaveMultiplayer = useCallback(async () => {
    await mpClientRef.current?.disconnectToOffline();
    setOnlineLobbyOpen(false);
    if (gameState === 'paused') {
      setGameState('playing');
    }
  }, [gameState]);

  const handleRestart = useCallback(() => {
    engineRef.current?.restartWorld();
    setGameState('playing');
  }, []);

  const handleResetSave = useCallback(() => {
    clearSavedGame();
    setHasSave(false);
    engineRef.current?.restartWorld();
    if (gameState === 'paused') setGameState('playing');
  }, [gameState]);

  const handleQualityChange = useCallback((preset: QualityPreset | 'auto') => {
    setSelectedQuality(preset);
    if (engineRef.current) {
      engineRef.current.setQualityPreset(preset);
      setGraphics(engineRef.current.getGraphicsSettings());
    }
  }, []);

  const handleFpsCapChange = useCallback((cap: FpsCapOption) => {
    setFpsCap(cap);
    engineRef.current?.setFpsCap(cap);
  }, []);

  const handleToggleMute = useCallback(() => {
    setAudioSettings((prev) => {
      const nextMuted = !prev.muted;
      engineRef.current?.setMuted(nextMuted);
      return { ...prev, muted: nextMuted };
    });
  }, []);

  const handleAudioChange = useCallback((partial: Partial<AudioSettings>) => {
    setAudioSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.setAudioSettings(next);
      return next;
    });
  }, []);

  const handleDialogueNext = useCallback(() => {
    setDialogue((prev) => {
      if (!prev) return null;
      if (prev.currentLine < prev.lines.length - 1) {
        return { ...prev, currentLine: prev.currentLine + 1 };
      }
      if (prev.missionId) {
        engineRef.current?.completeMission(prev.missionId);
      }
      engineRef.current?.clearNpcTalking();
      return null;
    });
  }, []);

  const handleDialogueClose = useCallback(() => {
    if (dialogue?.missionId) {
      engineRef.current?.completeMission(dialogue.missionId);
    }
    setDialogue(null);
    engineRef.current?.clearNpcTalking();
  }, [dialogue]);

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0b0f16]">
      {/* Isolated WebGL Canvas Mount */}
      <div
        ref={canvasMountRef}
        data-testid="world-canvas-container"
        className="w-full h-full"
      />

      {!worldReady && (
        <div
          data-testid="loading-screen"
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0f16] text-center p-6"
        >
          <div className="w-10 h-10 rounded-full border-2 border-amber-400/25 border-t-amber-400 animate-spin mb-4" />
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-wider text-white">
            FX: LOST HORIZON
          </h2>
          <p className="mt-1 text-xs text-amber-400/90 tracking-widest">
            Developer: FX HAMZA
          </p>
          <p className="mt-3 text-xs sm:text-sm text-slate-300">
            جاري تهيئة العالم المفتوح ثلاثي الأبعاد...
          </p>
        </div>
      )}

      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b0f16]/90 text-center p-6">
          <div className="max-w-sm rounded-xl bg-[#111824] border border-white/15 p-6">
            <h2 className="font-display text-lg font-bold text-white">
              إعادة تهيئة الرسوميات · Restoring WebGL
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              تم إيقاف سياق WebGL مؤقتًا، جاري الاستعادة...
            </p>
          </div>
        </div>
      )}

      {portraitHint && (
        <div className="fixed top-2 inset-x-3 z-40 pointer-events-none flex justify-center">
          <div className="bg-[#0e141f]/90 border border-amber-400/40 rounded-lg px-3 py-1.5 text-[11px] text-amber-200 flex items-center gap-2 shadow-lg">
            <Smartphone className="w-3.5 h-3.5 rotate-90 text-amber-400 shrink-0" />
            <span>يفضّل تدوير الهاتف للوضع الأفقي (Landscape) لأفضل تجربة لعب</span>
          </div>
        </div>
      )}

      {gameState === 'title' && !settingsOpenInTitle && !onlineLobbyOpen && (
        <TitleScreen
          hasSave={hasSave}
          onContinue={handleContinue}
          onNewGame={handleNewGame}
          onOpenOnlineLobby={() => setOnlineLobbyOpen(true)}
          onOpenSettings={() => setSettingsOpenInTitle(true)}
        />
      )}

      {gameState === 'title' && onlineLobbyOpen && (
        <MultiplayerLobbyModal
          mp={mpSnapshot}
          onCheckHealth={() => mpClientRef.current?.checkServerHealth() ?? Promise.resolve(false)}
          onFetchRooms={() => mpClientRef.current?.listPublicRooms() ?? Promise.resolve([])}
          onChangeName={(name) => mpClientRef.current?.setLocalPlayerName(name)}
          onJoinPublic={handleJoinPublicRoom}
          onCreateRoom={handleCreateRoom}
          onJoinById={handleJoinRoomById}
          onSwitchOffline={() => {
            void mpClientRef.current?.disconnectToOffline();
            setOnlineLobbyOpen(false);
          }}
        />
      )}

      {gameState === 'playing' && (
        <>
          <GameHUD
            snapshot={snapshot}
            mp={mpSnapshot}
            showFps={showFps}
            muted={audioSettings.muted}
            hudHidden={hudHidden}
            onToggleHud={() => setHudHidden((v) => !v)}
            onToggleMute={handleToggleMute}
            onOpenPause={() => {
              saveCurrentGame();
              setGameState('paused');
            }}
            onOpenMap={() => setMapOpen(true)}
            onInteract={() => engineRef.current?.triggerInteract()}
            onToggleVehicle={() => engineRef.current?.toggleVehicle()}
            onReloadWeapon={() => engineRef.current?.reloadActiveWeapon()}
            onSwitchWeapon={() => engineRef.current?.switchWeapon()}
            onRetryReconnect={() => {
              void mpClientRef.current?.retryReconnectNow();
            }}
            onLeaveMultiplayer={() => {
              void handleLeaveMultiplayer();
            }}
          />
          {!hudHidden && touchControlsEnabled && !mapOpen && !dialogue && (
            <TouchControls
              onMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
              onDriveInput={(throttle, steer, brake) =>
                engineRef.current?.setTouchDrive(throttle, steer, brake)
              }
              onAutoSprintChange={(locked) => engineRef.current?.setAutoSprint(locked)}
              onJump={(held, justPressed) =>
                engineRef.current?.setTouchJump(held, justPressed)
              }
              onInteract={() => engineRef.current?.triggerInteract()}
              onToggleVehicle={() => engineRef.current?.toggleVehicle()}
              onFireWeapon={() => engineRef.current?.fireActiveWeapon()}
              onReloadWeapon={() => engineRef.current?.reloadActiveWeapon()}
              onSwitchWeapon={() => engineRef.current?.switchWeapon()}
              onOrbitCamera={(dx, dy) => engineRef.current?.orbitCamera(dx, dy)}
              canInteract={snapshot.nearbyInteractable !== null}
              canEnterVehicle={snapshot.nearbyVehicle !== null}
              inVehicle={snapshot.inVehicle !== null}
              autoSprintLocked={snapshot.autoSprintLocked}
              weapon={snapshot.weapon}
            />
          )}
        </>
      )}

      {gameState === 'playing' && mapOpen && (
        <WorldMapModal
          playerX={snapshot.x}
          playerZ={snapshot.z}
          playerYaw={snapshot.yaw}
          money={snapshot.money}
          discoveredHiddenIds={snapshot.discoveredHiddenIds}
          garageQuest={snapshot.garageQuest}
          questMarkers={snapshot.questMarkers}
          vehicles={snapshot.vehicles}
          remotePlayers={snapshot.remotePlayers}
          missions={snapshot.missions}
          onClose={() => setMapOpen(false)}
        />
      )}

      {gameState === 'playing' && dialogue && (
        <DialogueModal
          session={dialogue}
          onNext={handleDialogueNext}
          onClose={handleDialogueClose}
        />
      )}

      {(gameState === 'paused' || (gameState === 'title' && settingsOpenInTitle)) && (
        <PauseSettingsModal
          isTitleMode={gameState === 'title'}
          mp={mpSnapshot}
          graphics={graphics}
          selectedQuality={selectedQuality}
          fpsCap={fpsCap}
          maxSupportedFps={maxSupportedFps}
          showFps={showFps}
          audioSettings={audioSettings}
          touchControlsEnabled={touchControlsEnabled}
          timeOfDay={snapshot.timeOfDay}
          onResume={() => {
            saveCurrentGame();
            if (gameState === 'title') setSettingsOpenInTitle(false);
            else setGameState('playing');
          }}
          onRestart={handleRestart}
          onSafeRespawn={() => {
            engineRef.current?.triggerSafeRespawn();
            setGameState('playing');
          }}
          onResetSave={handleResetSave}
          onReturnTitle={() => {
            saveCurrentGame();
            void mpClientRef.current?.disconnectToOffline();
            setGameState('title');
          }}
          onLeaveMultiplayer={() => {
            void handleLeaveMultiplayer();
          }}
          onQualityChange={handleQualityChange}
          onFpsCapChange={handleFpsCapChange}
          onToggleFps={() => setShowFps((v) => !v)}
          onToggleMute={handleToggleMute}
          onAudioChange={handleAudioChange}
          onToggleTouchControls={() => {
            touchOverriddenRef.current = true;
            setTouchControlsEnabled((v) => !v);
          }}
          onTimeOfDayChange={(h) => engineRef.current?.setTimeOfDay(h)}
        />
      )}
    </main>
  );
}
