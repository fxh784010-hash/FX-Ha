import * as THREE from 'three';

export interface ProceduralTextureSet {
  terrainBump: THREE.CanvasTexture;
  terrainRoughness: THREE.CanvasTexture;
  asphaltMap: THREE.CanvasTexture;
  dirtMap: THREE.CanvasTexture;
  woodMap: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Deterministic pseudo-random for crisp repeatable procedural textures
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.max(1, Math.min(maxAnisotropy, 8));

  // 1. Terrain micro-relief bump + roughness (linear space)
  const [tbCanvas, tbCtx] = makeCanvas(256);
  const randT = seededRand(101);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3500; i++) {
    const x = randT() * 256;
    const y = randT() * 256;
    const r = 1 + randT() * 3.5;
    const v = Math.floor(95 + randT() * 85);
    tbCtx.fillStyle = `rgb(${v},${v},${v})`;
    tbCtx.beginPath();
    tbCtx.arc(x, y, r, 0, Math.PI * 2);
    tbCtx.fill();
  }
  const terrainBump = new THREE.CanvasTexture(tbCanvas);
  terrainBump.wrapS = terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(16, 16);
  terrainBump.anisotropy = aniso;

  const [trCanvas, trCtx] = makeCanvas(256);
  trCtx.fillStyle = '#d8d8d8';
  trCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = Math.floor(185 + randT() * 65);
    trCtx.fillStyle = `rgb(${v},${v},${v})`;
    trCtx.fillRect(randT() * 256, randT() * 256, 4 + randT() * 8, 4 + randT() * 8);
  }
  const terrainRoughness = new THREE.CanvasTexture(trCanvas);
  terrainRoughness.wrapS = terrainRoughness.wrapT = THREE.RepeatWrapping;
  terrainRoughness.repeat.set(14, 14);

  // 2. Asphalt Highway with double yellow center line & shoulder lines (SRGB)
  const [aCanvas, aCtx] = makeCanvas(256);
  const randA = seededRand(202);
  aCtx.fillStyle = '#2b2f36';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4000; i++) {
    const v = Math.floor(34 + randA() * 24);
    aCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    aCtx.fillRect(randA() * 256, randA() * 256, 2, 2);
  }
  // White edge lines
  aCtx.fillStyle = '#d6dce5';
  aCtx.fillRect(14, 0, 6, 256);
  aCtx.fillRect(236, 0, 6, 256);
  // Dashed warm amber center line
  aCtx.fillStyle = '#e5a93b';
  aCtx.fillRect(124, 16, 8, 92);
  aCtx.fillRect(124, 144, 8, 92);

  const asphaltMap = new THREE.CanvasTexture(aCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.ClampToEdgeWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = aniso;

  // 3. Dirt Trail (SRGB)
  const [dCanvas, dCtx] = makeCanvas(256);
  const randD = seededRand(303);
  dCtx.fillStyle = '#6f553b';
  dCtx.fillRect(0, 0, 256, 256);
  // Tire tracks
  dCtx.fillStyle = 'rgba(72, 52, 34, 0.45)';
  dCtx.fillRect(58, 0, 34, 256);
  dCtx.fillRect(164, 0, 34, 256);
  for (let i = 0; i < 2500; i++) {
    const r = Math.floor(92 + randD() * 44);
    const g = Math.floor(70 + randD() * 34);
    const b = Math.floor(45 + randD() * 24);
    dCtx.fillStyle = `rgb(${r},${g},${b})`;
    dCtx.fillRect(randD() * 256, randD() * 256, 3, 3);
  }
  const dirtMap = new THREE.CanvasTexture(dCanvas);
  dirtMap.colorSpace = THREE.SRGBColorSpace;
  dirtMap.wrapS = THREE.ClampToEdgeWrapping;
  dirtMap.wrapT = THREE.RepeatWrapping;
  dirtMap.anisotropy = aniso;

  // 4. Timber Planks (SRGB)
  const [wCanvas, wCtx] = makeCanvas(256);
  const randW = seededRand(404);
  wCtx.fillStyle = '#6b472b';
  wCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const tone = Math.floor((randW() - 0.5) * 18);
    wCtx.fillStyle = `rgb(${108 + tone},${72 + tone},${44 + tone})`;
    wCtx.fillRect(0, y + 1, 256, 30);
    wCtx.fillStyle = '#3b2413';
    wCtx.fillRect(0, y, 256, 2);
  }
  const woodMap = new THREE.CanvasTexture(wCanvas);
  woodMap.colorSpace = THREE.SRGBColorSpace;
  woodMap.wrapS = woodMap.wrapT = THREE.RepeatWrapping;
  woodMap.anisotropy = aniso;

  // 5. Stone / Masonry (SRGB)
  const [sCanvas, sCtx] = makeCanvas(256);
  const randS = seededRand(505);
  sCtx.fillStyle = '#8b8a84';
  sCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const v = Math.floor(115 + randS() * 55);
    sCtx.fillStyle = `rgb(${v},${v - 2},${v - 6})`;
    sCtx.fillRect(randS() * 256, randS() * 256, 6 + randS() * 14, 4 + randS() * 10);
  }
  const stoneMap = new THREE.CanvasTexture(sCanvas);
  stoneMap.colorSpace = THREE.SRGBColorSpace;
  stoneMap.wrapS = stoneMap.wrapT = THREE.RepeatWrapping;
  stoneMap.anisotropy = aniso;

  // 6. Water Normal Map (linear space)
  const [wnCanvas, wnCtx] = makeCanvas(256);
  const imgData = wnCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const u = (x / 256) * Math.PI * 2;
      const v = (y / 256) * Math.PI * 2;
      const nx =
        Math.cos(u * 3 + v * 2) * 0.35 + Math.cos(u * 7 - v * 5) * 0.2;
      const ny =
        Math.sin(v * 4 - u * 2) * 0.35 + Math.sin(v * 6 + u * 5) * 0.2;
      const idx = (y * 256 + x) * 4;
      imgData.data[idx] = Math.floor((nx * 0.5 + 0.5) * 255);
      imgData.data[idx + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      imgData.data[idx + 2] = 235;
      imgData.data[idx + 3] = 255;
    }
  }
  wnCtx.putImageData(imgData, 0, 0);
  const waterNormal = new THREE.CanvasTexture(wnCanvas);
  waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
  waterNormal.repeat.set(10, 10);

  // 7. Soft Radial Contact Shadow
  const [csCanvas, csCtx] = makeCanvas(128);
  const grad = csCtx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csCanvas);

  return {
    terrainBump,
    terrainRoughness,
    asphaltMap,
    dirtMap,
    woodMap,
    stoneMap,
    waterNormal,
    contactShadow,
    dispose: () => {
      terrainBump.dispose();
      terrainRoughness.dispose();
      asphaltMap.dispose();
      dirtMap.dispose();
      woodMap.dispose();
      stoneMap.dispose();
      waterNormal.dispose();
      contactShadow.dispose();
    },
  };
}
