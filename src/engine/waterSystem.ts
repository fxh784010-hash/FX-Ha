import * as THREE from 'three';
import { WATER_LEVEL } from './terrainMath';
import type { GraphicsSettings } from './types';

export interface WaterSystem {
  mesh: THREE.Mesh;
  update: (elapsed: number, playerX: number, playerZ: number, daylight: number, settings: GraphicsSettings) => void;
  dispose: () => void;
}

export function createWaterSystem(
  scene: THREE.Scene,
  waterNormal: THREE.CanvasTexture,
): WaterSystem {
  const geo = new THREE.PlaneGeometry(760, 760, 24, 24);
  geo.rotateX(-Math.PI / 2);

  const timeUniform = { value: 0 };

  const mat = new THREE.MeshStandardMaterial({
    color: 0x165e73,
    roughness: 0.14,
    metalness: 0.35,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    transparent: true,
    opacity: 0.86,
    envMapIntensity: 1.25,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float w1 = sin(transformed.x * 0.28 + uTime * 1.6) * 0.08;
         float w2 = cos(transformed.z * 0.34 - uTime * 1.25) * 0.07;
         transformed.y += w1 + w2;`,
      );
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_LEVEL;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);

  const dayWater = new THREE.Color(0x16647a);
  const nightWater = new THREE.Color(0x091e2c);

  return {
    mesh,
    update: (elapsed, playerX, playerZ, daylight, settings) => {
      timeUniform.value = elapsed;
      // Snap water grid in 16m steps so waves stay anchored in world space while covering visible horizon
      mesh.position.x = Math.round(playerX / 16) * 16;
      mesh.position.z = Math.round(playerZ / 16) * 16;
      mesh.receiveShadow = settings.shadowsEnabled;
      waterNormal.offset.set(elapsed * 0.018, elapsed * 0.012);
      mat.color.copy(nightWater).lerp(dayWater, daylight);
      mat.roughness = settings.waterReflections ? 0.12 : 0.42;
      mat.metalness = settings.waterReflections ? 0.35 : 0.1;
      mat.envMapIntensity = settings.waterReflections ? 1.35 : 0.25;
      mat.normalScale.setScalar(settings.waterReflections ? 0.45 : 0.16);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
