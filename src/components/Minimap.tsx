import { useEffect, useRef } from 'react';
import {
  WATER_LEVEL,
  WORLD_LANDMARKS,
  groundHeightAt,
  roadInfoAt,
} from '../engine/terrainMath';
import type { QuestTargetMarker, RemotePlayerMarker } from '../engine/types';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  cameraYaw: number;
  questMarkers?: QuestTargetMarker[];
  remotePlayers?: RemotePlayerMarker[];
}

export function Minimap({
  playerX,
  playerZ,
  cameraYaw,
  questMarkers = [],
  remotePlayers = [],
}: MinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const scale = 1.6; // World meters per pixel -> ~180m diameter

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Dark obsidian radar base
    ctx.fillStyle = '#0c131d';
    ctx.fillRect(0, 0, size, size);

    // Sample terrain grid rotated opposite camera yaw so UP = forward view
    const step = 4;
    const cosY = Math.cos(cameraYaw);
    const sinY = Math.sin(cameraYaw);

    for (let py = 0; py < size; py += step) {
      for (let px = 0; px < size; px += step) {
        const dx = (px - half) * scale;
        const dz = (py - half) * scale;
        const wx = playerX + dx * cosY + dz * sinY;
        const wz = playerZ - dx * sinY + dz * cosY;

        const h = groundHeightAt(wx, wz);
        const road = roadInfoAt(wx, wz);

        if (h < WATER_LEVEL) {
          ctx.fillStyle = '#134e6f';
        } else if (road.kind === 'asphalt') {
          ctx.fillStyle = '#475569';
        } else if (road.kind === 'dirt') {
          ctx.fillStyle = '#785a3c';
        } else if (h > 32) {
          ctx.fillStyle = '#cbd5e1';
        } else if (h > 18) {
          ctx.fillStyle = '#4b5563';
        } else {
          ctx.fillStyle = '#1e3a29';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    // Subtle concentric range rings
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, half * 0.45, 0, Math.PI * 2);
    ctx.stroke();

    // Landmark beacons on minimap
    for (const lm of WORLD_LANDMARKS) {
      const rx = lm.x - playerX;
      const rz = lm.z - playerZ;
      const sx = (rx * cosY - rz * sinY) / scale;
      const sy = (rx * sinY + rz * cosY) / scale;
      const clampedDist = Math.hypot(sx, sy);
      const maxR = half - 8;
      const px = clampedDist > maxR ? half + (sx / clampedDist) * maxR : half + sx;
      const py = clampedDist > maxR ? half + (sy / clampedDist) * maxR : half + sy;

      ctx.fillStyle = lm.kind === 'garage' ? '#facc15' : lm.kind === 'village' ? '#34d399' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(px, py, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active Quest Markers (Garage or Spare Parts)
    for (const qm of questMarkers) {
      const rx = qm.x - playerX;
      const rz = qm.z - playerZ;
      const sx = (rx * cosY - rz * sinY) / scale;
      const sy = (rx * sinY + rz * cosY) / scale;
      const clampedDist = Math.hypot(sx, sy);
      const maxR = half - 7;
      const px = clampedDist > maxR ? half + (sx / clampedDist) * maxR : half + sx;
      const py = clampedDist > maxR ? half + (sy / clampedDist) * maxR : half + sy;

      ctx.fillStyle = qm.kind === 'garage' ? '#facc15' : '#38bdf8';
      ctx.strokeStyle = '#0b0f16';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Remote Online Players
    for (const rp of remotePlayers) {
      const rx = rp.x - playerX;
      const rz = rp.z - playerZ;
      const sx = (rx * cosY - rz * sinY) / scale;
      const sy = (rx * sinY + rz * cosY) / scale;
      const clampedDist = Math.hypot(sx, sy);
      const maxR = half - 7;
      const px = clampedDist > maxR ? half + (sx / clampedDist) * maxR : half + sx;
      const py = clampedDist > maxR ? half + (sy / clampedDist) * maxR : half + sy;

      ctx.fillStyle = `#${rp.accentColor.toString(16).padStart(6, '0')}`;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Center player directional chevron
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(half, half - 6);
    ctx.lineTo(half + 4.5, half + 5);
    ctx.lineTo(half, half + 2.5);
    ctx.lineTo(half - 4.5, half + 5);
    ctx.closePath();
    ctx.fill();

    // Rotating North marker
    const nx = half + -sinY * (half - 10);
    const ny = half + -cosY * (half - 10);
    ctx.fillStyle = '#f87171';
    ctx.font = 'bold 9px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);

    ctx.restore();

    // Outer tactical ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(half, half, half - 1.5, 0, Math.PI * 2);
    ctx.stroke();
  }, [playerX, playerZ, cameraYaw, questMarkers, remotePlayers]);

  return (
    <canvas
      ref={canvasRef}
      width={112}
      height={112}
      aria-label="World Minimap"
      className="w-[88px] h-[88px] sm:w-[112px] sm:h-[112px] rounded-full shadow-lg"
    />
  );
}
