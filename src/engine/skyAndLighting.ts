import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { GraphicsSettings } from './types';

export interface SkyLightingRig {
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  skyMesh: THREE.Mesh;
  stars: THREE.Points;
  clouds: THREE.InstancedMesh;
  update: (
    timeOfDay: number,
    playerX: number,
    playerZ: number,
    elapsed: number,
    settings: GraphicsSettings,
  ) => void;
  applyQuality: (settings: GraphicsSettings) => void;
  dispose: () => void;
}

const _sunColor = new THREE.Color();
const _zenithColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _groundHemi = new THREE.Color();
const _dummy = new THREE.Object3D();
const _cDayZenith = new THREE.Color(0x2764b3);
const _cDayHorizon = new THREE.Color(0xa6cae6);
const _cGoldenHorizon = new THREE.Color(0xf09359);
const _cNoonSun = new THREE.Color(0xfff5e4);
const _cSkyHemi = new THREE.Color(0x9ac8ff);
const _cDayGround = new THREE.Color(0x4b563e);
const _cWhite = new THREE.Color(0xffffff);

export function createSkyAndLighting(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialSettings: GraphicsSettings,
): SkyLightingRig {
  // Studio / outdoor PMREM reflections for PBR metals & water
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.45;
  pmrem.dispose();

  // Warm key directional sun/moon light
  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sunLight.castShadow = initialSettings.shadowsEnabled;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.03;
  const d = 65;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 260;
  sunLight.shadow.mapSize.set(
    initialSettings.shadowMapSize || 512,
    initialSettings.shadowMapSize || 512,
  );
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Cool sky / warm earth hemisphere fill
  const hemiLight = new THREE.HemisphereLight(0x9ac6ff, 0x3f4c35, 0.75);
  scene.add(hemiLight);

  // Horizon-matched atmospheric fog
  const fog = new THREE.FogExp2(0x9ec4e6, initialSettings.fogDensity);
  scene.fog = fog;
  scene.background = new THREE.Color(0x9ec4e6);

  // Procedural Sky Dome with sun halo & horizon gradient
  const skyGeo = new THREE.SphereGeometry(720, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new THREE.Color(0x2a69b8) },
      uHorizon: { value: new THREE.Color(0xa7cbe8) },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.4).normalize() },
      uSunGlow: { value: new THREE.Color(0xffe6b0) },
      uNightFactor: { value: 0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vWorldDir;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uSunDir;
      uniform vec3 uSunGlow;
      uniform float uNightFactor;
      void main() {
        float h = clamp(vWorldDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uZenith, pow(h, 0.55));
        float sunDot = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
        float halo = pow(sunDot, 12.0) * 0.35 * (1.0 - uNightFactor * 0.85);
        float disc = smoothstep(0.9985, 0.9996, sunDot) * (1.0 - uNightFactor * 0.75);
        col += uSunGlow * (halo + disc * 1.4);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // Night Starfield
  const starCount = 450;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(0.12 + Math.random() * 0.88);
    const r = 640;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xe6f0ff,
    size: 2.2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // Instanced Clouds drifting across sky
  const cloudCount = 48;
  const cloudGeo = new THREE.IcosahedronGeometry(1, 1);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xf7f9fc,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
  });
  const clouds = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
  clouds.frustumCulled = false;
  const cloudSeeds: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; speed: number }> = [];
  for (let i = 0; i < cloudCount; i++) {
    const x = ((i * 73) % 620) - 310;
    const z = ((i * 137) % 620) - 310;
    const y = 92 + (i % 5) * 9;
    const sx = 16 + (i % 4) * 8;
    const sy = 4.2 + (i % 3) * 1.5;
    const sz = 11 + (i % 5) * 4;
    cloudSeeds.push({ x, y, z, sx, sy, sz, speed: 1.4 + (i % 3) * 0.6 });
  }
  scene.add(clouds);

  let cloudFrameSkip = 0;

  const applyQuality = (settings: GraphicsSettings) => {
    sunLight.castShadow = settings.shadowsEnabled;
    if (settings.shadowsEnabled && settings.shadowMapSize > 0) {
      if (sunLight.shadow.mapSize.width !== settings.shadowMapSize) {
        sunLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
        sunLight.shadow.map?.dispose();
        sunLight.shadow.map = null;
      }
    }
    fog.density = settings.fogDensity;
    clouds.count = settings.preset === 'low' ? 20 : cloudCount;
    clouds.instanceMatrix.needsUpdate = true;
  };
  applyQuality(initialSettings);

  const update = (
    timeOfDay: number,
    playerX: number,
    playerZ: number,
    elapsed: number,
    settings: GraphicsSettings,
  ) => {
    // 6:00 sunrise, 12:00 noon, 18:00 sunset, 0/24 midnight
    const sunAngle = ((timeOfDay - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.78;
    const sunZ = -0.52;

    const daylight = THREE.MathUtils.clamp((sunY + 0.18) / 0.55, 0, 1);
    const golden = THREE.MathUtils.clamp(1 - Math.abs(sunY) * 3.4, 0, 1) * (sunY > -0.25 ? 1 : 0);
    const night = 1 - daylight;

    // Sky palette interpolation (zero heap allocations)
    _zenithColor.setHex(0x0b162a).lerp(_cDayZenith, daylight);
    _horizonColor
      .setHex(0x16243d)
      .lerp(_cDayHorizon, daylight)
      .lerp(_cGoldenHorizon, golden * 0.72);

    skyMat.uniforms.uZenith.value.copy(_zenithColor);
    skyMat.uniforms.uHorizon.value.copy(_horizonColor);
    skyMat.uniforms.uSunDir.value.set(sunX, sunY, sunZ).normalize();
    skyMat.uniforms.uNightFactor.value = night;

    fog.color.copy(_horizonColor);
    fog.density = settings.fogDensity;
    (scene.background as THREE.Color).copy(_horizonColor);

    // Key Light (sun during day, cool moonlight at night)
    if (sunY >= -0.05) {
      sunLight.position.set(
        playerX + sunX * 115,
        Math.max(12, sunY * 125),
        playerZ + sunZ * 115,
      );
      _sunColor
        .setHex(0xffa463)
        .lerp(_cNoonSun, THREE.MathUtils.clamp(sunY * 2.2, 0, 1));
      sunLight.color.copy(_sunColor);
      sunLight.intensity = 0.5 + daylight * 2.1;
    } else {
      // Moonlight from opposite arc
      sunLight.position.set(playerX - sunX * 95, 72, playerZ - sunZ * 95);
      sunLight.color.setHex(0x88b0e8);
      sunLight.intensity = 0.55;
    }
    sunLight.target.position.set(playerX, 0, playerZ);
    sunLight.target.updateMatrixWorld();

    // Hemisphere ambient fill
    hemiLight.color.copy(_zenithColor).lerp(_cSkyHemi, 0.45);
    _groundHemi.setHex(0x17202e).lerp(_cDayGround, daylight);
    hemiLight.groundColor.copy(_groundHemi);
    hemiLight.intensity = 0.38 + daylight * 0.52;

    scene.environmentIntensity = settings.waterReflections
      ? 0.25 + daylight * 0.35
      : 0.14 + daylight * 0.2;

    // Keep sky dome & stars centered on player
    skyMesh.position.set(playerX, 0, playerZ);
    stars.position.set(playerX, 0, playerZ);
    starMat.opacity = Math.max(0, night - 0.25) * 1.15;

    // Drift clouds gently around player's sky (throttled on Low)
    cloudMat.color.copy(_horizonColor).lerp(_cWhite, 0.72 * daylight + 0.15);
    cloudFrameSkip++;
    const activeClouds = clouds.count;
    if (settings.preset !== 'low' || cloudFrameSkip % 3 === 0) {
      for (let i = 0; i < activeClouds; i++) {
        const c = cloudSeeds[i];
        const wx = playerX + (((c.x + elapsed * c.speed - playerX + 310) % 620 + 620) % 620 - 310);
        const wz = playerZ + (((c.z - playerZ + 310) % 620 + 620) % 620 - 310);
        _dummy.position.set(wx, c.y, wz);
        _dummy.scale.set(c.sx, c.sy, c.sz);
        _dummy.updateMatrix();
        clouds.setMatrixAt(i, _dummy.matrix);
      }
      clouds.instanceMatrix.needsUpdate = true;
    }
  };

  return {
    sunLight,
    hemiLight,
    fog,
    skyMesh,
    stars,
    clouds,
    update,
    applyQuality,
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      cloudGeo.dispose();
      cloudMat.dispose();
      envRT.dispose();
    },
  };
}
