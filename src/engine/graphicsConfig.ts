import type { FpsCapOption, GraphicsSettings, QualityPreset } from './types';

export function detectSoftwareWebGL(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export function autoDetectQualityPreset(isSoftwareGl: boolean): QualityPreset {
  if (isSoftwareGl) return 'low';
  if (typeof navigator === 'undefined') return 'medium';

  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory || 4;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;

  if (isMobile) {
    if (cores >= 8 && mem >= 6) return 'high';
    if (cores >= 4 && mem >= 3) return 'medium';
    return 'low';
  }

  if (cores >= 8 && mem >= 8 && dpr <= 2.5) return 'ultra';
  if (cores >= 4 && mem >= 4) return 'high';
  return 'medium';
}

/**
 * Estimates the maximum realistic frame rate supported by the current display/device
 * using requestAnimationFrame refresh cadence so we never falsely advertise 120 FPS on a 60 Hz display.
 */
export function probeMaxSupportedFps(
  isSoftwareGl: boolean,
  onResult: (maxHz: number) => void,
): () => void {
  if (isSoftwareGl) {
    onResult(30);
    return () => {};
  }
  if (typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') {
    onResult(60);
    return () => {};
  }

  let rafId = 0;
  let count = 0;
  let start = 0;
  const deltas: number[] = [];
  let prev = 0;

  const sample = (now: number) => {
    if (start === 0) {
      start = now;
      prev = now;
    } else {
      const dt = now - prev;
      prev = now;
      if (dt > 3 && dt < 50) deltas.push(dt);
    }
    count++;
    if (count < 24) {
      rafId = requestAnimationFrame(sample);
    } else if (deltas.length >= 8) {
      deltas.sort((a, b) => a - b);
      const median = deltas[Math.floor(deltas.length / 2)];
      const measuredHz = 1000 / median;
      if (measuredHz >= 112) onResult(120);
      else if (measuredHz >= 82) onResult(90);
      else onResult(60);
    } else {
      onResult(60);
    }
  };

  rafId = requestAnimationFrame(sample);
  return () => cancelAnimationFrame(rafId);
}

export function isFpsCapSupported(cap: FpsCapOption, maxDetectedHz: number, isSoftwareGl: boolean): boolean {
  if (cap === 'unlimited') return !isSoftwareGl;
  if (isSoftwareGl) return cap <= 30;
  return cap <= maxDetectedHz;
}

export function getQualitySettings(
  preset: QualityPreset,
  isSoftwareGl: boolean,
  isAutoDetected: boolean,
): GraphicsSettings {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const isMobileLike =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth < 920);

  switch (preset) {
    case 'low':
      return {
        preset,
        isAutoDetected,
        isSoftwareGl,
        pixelRatio: isSoftwareGl ? 1 : Math.min(dpr, isMobileLike ? 0.9 : 1),
        shadowMapSize: 0,
        shadowsEnabled: false,
        chunkRadius: 2,
        fogDensity: 0.0046,
        foliageMultiplier: 0.42,
        lodHighDistance: 38,
        lodMedDistance: 96,
        waterReflections: false,
        antialias: false,
      };
    case 'medium':
      return {
        preset,
        isAutoDetected,
        isSoftwareGl,
        pixelRatio: isSoftwareGl ? 1 : Math.min(dpr, 1.15),
        shadowMapSize: isSoftwareGl ? 0 : 512,
        shadowsEnabled: !isSoftwareGl,
        chunkRadius: 2,
        fogDensity: 0.004,
        foliageMultiplier: 0.68,
        lodHighDistance: 56,
        lodMedDistance: 130,
        waterReflections: false,
        antialias: !isSoftwareGl,
      };
    case 'high':
      return {
        preset,
        isAutoDetected,
        isSoftwareGl,
        pixelRatio: isSoftwareGl ? 1 : Math.min(dpr, 1.5),
        shadowMapSize: isSoftwareGl ? 0 : 1024,
        shadowsEnabled: !isSoftwareGl,
        chunkRadius: 3,
        fogDensity: 0.0033,
        foliageMultiplier: 1.0,
        lodHighDistance: 85,
        lodMedDistance: 175,
        waterReflections: !isSoftwareGl,
        antialias: !isSoftwareGl,
      };
    case 'ultra':
      return {
        preset,
        isAutoDetected,
        isSoftwareGl,
        pixelRatio: isSoftwareGl ? 1 : Math.min(dpr, 2),
        shadowMapSize: isSoftwareGl ? 0 : 2048,
        shadowsEnabled: !isSoftwareGl,
        chunkRadius: 4,
        fogDensity: 0.0027,
        foliageMultiplier: 1.28,
        lodHighDistance: 105,
        lodMedDistance: 215,
        waterReflections: !isSoftwareGl,
        antialias: !isSoftwareGl,
      };
  }
}
