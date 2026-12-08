import * as THREE from 'three';
import {
  CHUNK_SIZE,
  WATER_LEVEL,
  WORLD_HIDDEN_SITES,
  WORLD_LANDMARKS,
  desertFactorAt,
  forestFactorAt,
  groundHeightAt,
  roadInfoAt,
  slopeAngleAt,
  terrainColorAt,
  valueNoise2D,
} from './terrainMath';
import type { ProceduralTextureSet } from './textures';
import type { PropGeometryLibrary } from './proceduralProps';
import type { ColliderCircle, GraphicsSettings } from './types';

interface ChunkData {
  key: string;
  cx: number;
  cz: number;
  lodLevel: 'high' | 'low';
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  colliders: ColliderCircle[];
  disposables: THREE.BufferGeometry[];
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _sharedIndexCache = new Map<number, THREE.BufferAttribute>();

function getSharedChunkIndex(segs: number): THREE.BufferAttribute {
  const cached = _sharedIndexCache.get(segs);
  if (cached) return cached;
  const stride = segs + 1;
  const indices = new Uint16Array(segs * segs * 6);
  let ptr = 0;
  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      indices[ptr++] = a;
      indices[ptr++] = c;
      indices[ptr++] = b;
      indices[ptr++] = b;
      indices[ptr++] = c;
      indices[ptr++] = d;
    }
  }
  const attr = new THREE.BufferAttribute(indices, 1);
  _sharedIndexCache.set(segs, attr);
  return attr;
}

function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export class WorldChunkManager {
  private scene: THREE.Scene;
  private textures: ProceduralTextureSet;
  private props: PropGeometryLibrary;
  private chunks = new Map<string, ChunkData>();
  private terrainMat: THREE.MeshStandardMaterial;
  private lowTerrainMat: THREE.MeshLambertMaterial;
  private asphaltMat: THREE.MeshStandardMaterial;
  private dirtMat: THREE.MeshStandardMaterial;
  private lastCenterCx = 999999;
  private lastCenterCz = 999999;
  private foliageMult = 1;
  private lodHighDist = 80;
  private shadowsEnabled = true;
  private highSegs = 26;
  private lowSegs = 12;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTextureSet,
    props: PropGeometryLibrary,
    settings: GraphicsSettings,
  ) {
    this.scene = scene;
    this.textures = textures;
    this.props = props;
    this.applySettingsFlags(settings);

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.02,
      bumpMap: textures.terrainBump,
      bumpScale: 0.14,
      roughnessMap: textures.terrainRoughness,
    });

    this.lowTerrainMat = new THREE.MeshLambertMaterial({
      vertexColors: true,
    });

    this.asphaltMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      color: 0xffffff,
      roughness: 0.72,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });

    this.dirtMat = new THREE.MeshStandardMaterial({
      map: textures.dirtMap,
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
  }

  private applySettingsFlags(settings: GraphicsSettings): void {
    this.foliageMult = settings.foliageMultiplier;
    this.lodHighDist = settings.lodHighDistance;
    this.shadowsEnabled = settings.shadowsEnabled;
    const isLite = settings.preset === 'low' || settings.preset === 'medium';
    this.highSegs = isLite ? 20 : 26;
    this.lowSegs = isLite ? 10 : 12;
  }

  public initializeAround(x: number, z: number, settings: GraphicsSettings): void {
    this.applySettingsFlags(settings);
    this.updateAround(x, z, settings, true);
  }

  public rebuildForQuality(x: number, z: number, settings: GraphicsSettings): void {
    const prevFoliage = this.foliageMult;
    const prevShadows = this.shadowsEnabled;
    const prevHighSegs = this.highSegs;
    this.applySettingsFlags(settings);
    const needRebuild =
      Math.abs(prevFoliage - this.foliageMult) > 0.05 ||
      prevShadows !== this.shadowsEnabled ||
      prevHighSegs !== this.highSegs;
    if (needRebuild) {
      for (const chunk of this.chunks.values()) {
        this.unloadChunk(chunk);
      }
      this.chunks.clear();
      this.lastCenterCx = 999999;
    }
    this.updateAround(x, z, settings, true);
  }

  public updateAround(
    x: number,
    z: number,
    settings: GraphicsSettings,
    immediateAll = false,
  ): void {
    const centerCx = Math.floor(x / CHUNK_SIZE);
    const centerCz = Math.floor(z / CHUNK_SIZE);
    const radius = settings.chunkRadius;

    // Unload out-of-range chunks
    if (centerCx !== this.lastCenterCx || centerCz !== this.lastCenterCz || immediateAll) {
      for (const [key, chunk] of this.chunks.entries()) {
        if (
          Math.abs(chunk.cx - centerCx) > radius + 1 ||
          Math.abs(chunk.cz - centerCz) > radius + 1
        ) {
          this.unloadChunk(chunk);
          this.chunks.delete(key);
        }
      }
      this.lastCenterCx = centerCx;
      this.lastCenterCz = centerCz;
    }

    // Collect missing or LOD-changed chunks sorted nearest-first
    const pending: Array<{ cx: number; cz: number; dist: number; lod: 'high' | 'low' }> = [];
    for (let dz = -radius; dz <= radius; dz++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const worldCx = (cx + 0.5) * CHUNK_SIZE;
        const worldCz = (cz + 0.5) * CHUNK_SIZE;
        const dist = Math.hypot(worldCx - x, worldCz - z);
        if (dist > (radius + 0.7) * CHUNK_SIZE) continue;

        const desiredLod: 'high' | 'low' = dist <= this.lodHighDist ? 'high' : 'low';
        const existing = this.chunks.get(chunkKey(cx, cz));
        if (!existing || existing.lodLevel !== desiredLod) {
          pending.push({ cx, cz, dist, lod: desiredLod });
        }
      }
    }

    pending.sort((a, b) => a.dist - b.dist);
    const budget = immediateAll ? pending.length : 2; // Progressive chunk loading: max 2/frame during travel
    for (let i = 0; i < Math.min(budget, pending.length); i++) {
      const item = pending[i];
      const key = chunkKey(item.cx, item.cz);
      const old = this.chunks.get(key);
      if (old) {
        this.unloadChunk(old);
        this.chunks.delete(key);
      }
      const created = this.buildChunk(item.cx, item.cz, item.lod);
      this.chunks.set(key, created);
      this.scene.add(created.group);
    }
  }

  public getTerrainMeshes(): THREE.Object3D[] {
    const list: THREE.Object3D[] = [];
    for (const c of this.chunks.values()) {
      list.push(c.terrainMesh);
    }
    return list;
  }

  public getCollidersNear(
    x: number,
    z: number,
    range = 24,
    out?: ColliderCircle[],
  ): ColliderCircle[] {
    const minCx = Math.floor((x - range) / CHUNK_SIZE);
    const maxCx = Math.floor((x + range) / CHUNK_SIZE);
    const minCz = Math.floor((z - range) / CHUNK_SIZE);
    const maxCz = Math.floor((z + range) / CHUNK_SIZE);
    const result = out ?? [];

    for (let cz = minCz; cz <= maxCz; cz++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        const chunk = this.chunks.get(chunkKey(cx, cz));
        if (!chunk) continue;
        for (let i = 0; i < chunk.colliders.length; i++) {
          const col = chunk.colliders[i];
          if (Math.abs(col.x - x) <= range && Math.abs(col.z - z) <= range) {
            result.push(col);
          }
        }
      }
    }
    return result;
  }

  private buildChunk(cx: number, cz: number, lod: 'high' | 'low'): ChunkData {
    const group = new THREE.Group();
    const disposables: THREE.BufferGeometry[] = [];
    const colliders: ColliderCircle[] = [];

    const segs = lod === 'high' ? this.highSegs : this.lowSegs;
    const startX = cx * CHUNK_SIZE;
    const startZ = cz * CHUNK_SIZE;
    const stepSize = CHUNK_SIZE / segs;

    // 1. Sample terrain height once per padded grid vertex (eliminates 4x redundant noise evals)
    const gridW = segs + 3;
    const heights = new Float32Array(gridW * gridW);
    for (let gz = 0; gz < gridW; gz++) {
      const wz = startZ + (gz - 1) * stepSize;
      for (let gx = 0; gx < gridW; gx++) {
        const wx = startX + (gx - 1) * stepSize;
        heights[gz * gridW + gx] = groundHeightAt(wx, wz);
      }
    }

    const vertCount = (segs + 1) * (segs + 1);
    const positions = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const colors = new Float32Array(vertCount * 3);

    let vIdx = 0;
    const invTwoStep = 1 / (2 * stepSize);
    for (let iz = 0; iz <= segs; iz++) {
      const wz = startZ + iz * stepSize;
      const gz = iz + 1;
      for (let ix = 0; ix <= segs; ix++) {
        const wx = startX + ix * stepSize;
        const gx = ix + 1;
        const wy = heights[gz * gridW + gx];
        const hL = heights[gz * gridW + (gx - 1)];
        const hR = heights[gz * gridW + (gx + 1)];
        const hD = heights[(gz - 1) * gridW + gx];
        const hU = heights[(gz + 1) * gridW + gx];

        const dx = (hR - hL) * invTwoStep;
        const dz = (hU - hD) * invTwoStep;
        const nLen = Math.hypot(-dx, 1, -dz) || 1;
        const nx = -dx / nLen;
        const ny = 1 / nLen;
        const nz = -dz / nLen;

        const [cr, cg, cb] = terrainColorAt(wx, wz, wy, ny);

        positions[vIdx * 3] = wx;
        positions[vIdx * 3 + 1] = wy;
        positions[vIdx * 3 + 2] = wz;

        normals[vIdx * 3] = nx;
        normals[vIdx * 3 + 1] = ny;
        normals[vIdx * 3 + 2] = nz;

        uvs[vIdx * 2] = ix / segs;
        uvs[vIdx * 2 + 1] = iz / segs;

        colors[vIdx * 3] = cr;
        colors[vIdx * 3 + 1] = cg;
        colors[vIdx * 3 + 2] = cb;
        vIdx++;
      }
    }

    const terrainGeo = new THREE.BufferGeometry();
    terrainGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    terrainGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    terrainGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.setIndex(getSharedChunkIndex(segs));
    terrainGeo.computeBoundingSphere();
    disposables.push(terrainGeo);

    const activeTerrainMat = this.shadowsEnabled ? this.terrainMat : this.lowTerrainMat;
    const terrainMesh = new THREE.Mesh(terrainGeo, activeTerrainMat);
    terrainMesh.receiveShadow = this.shadowsEnabled;
    terrainMesh.castShadow = false;
    group.add(terrainMesh);

    // 2. Crisp Asphalt Highway Ribbon overlay inside this chunk (offset +0.055m to avoid Z-fighting)
    const highwayGeo = this.buildHighwayRibbonForChunk(startX, startZ);
    if (highwayGeo) {
      disposables.push(highwayGeo);
      const roadMesh = new THREE.Mesh(highwayGeo, this.asphaltMat);
      roadMesh.receiveShadow = this.shadowsEnabled;
      group.add(roadMesh);
    }

    // 3. Natural Foliage & Rocks (InstancedMesh per chunk + LOD)
    this.populateChunkProps(cx, cz, startX, startZ, lod, group, colliders);

    return {
      key: chunkKey(cx, cz),
      cx,
      cz,
      lodLevel: lod,
      group,
      terrainMesh,
      colliders,
      disposables,
    };
  }

  private buildHighwayRibbonForChunk(
    startX: number,
    startZ: number,
  ): THREE.BufferGeometry | null {
    const zMin = startZ - 2;
    const zMax = startZ + CHUNK_SIZE + 2;
    const steps = 18;
    const halfW = 3.5;

    // Quick check whether the highway crosses this chunk X span
    let crosses = false;
    for (let i = 0; i <= steps; i++) {
      const z = zMin + (i / steps) * (zMax - zMin);
      const hx = Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8;
      if (hx + halfW >= startX - 2 && hx - halfW <= startX + CHUNK_SIZE + 2) {
        crosses = true;
        break;
      }
    }
    if (!crosses) return null;

    const verts: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];

    for (let i = 0; i <= steps; i++) {
      const z = zMin + (i / steps) * (zMax - zMin);
      const hx = Math.sin(z * 0.015) * 22 + Math.cos(z * 0.007) * 8 - 8;
      const dx = Math.cos(z * 0.015) * 22 * 0.015 - Math.sin(z * 0.007) * 8 * 0.007;
      const len = Math.hypot(dx, 1) || 1;
      const perpX = 1 / len;
      const perpZ = -dx / len;

      const lx = hx - perpX * halfW;
      const lz = z - perpZ * halfW;
      const rx = hx + perpX * halfW;
      const rz = z + perpZ * halfW;

      const ly = groundHeightAt(lx, lz) + 0.055;
      const ry = groundHeightAt(rx, rz) + 0.055;

      verts.push(lx, ly, lz, rx, ry, rz);
      const vCoord = z * 0.14;
      uvs.push(0, vCoord, 1, vCoord);

      if (i < steps) {
        const base = i * 2;
        idx.push(base, base + 2, base + 1);
        idx.push(base + 1, base + 2, base + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  private populateChunkProps(
    cx: number,
    cz: number,
    startX: number,
    startZ: number,
    lod: 'high' | 'low',
    group: THREE.Group,
    colliders: ColliderCircle[],
  ): void {
    const pines: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];
    const oaks: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];
    const rocks: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];
    const cacti: Array<{ x: number; y: number; z: number; s: number; r: number }> = [];
    const shrubs: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];
    const flowers: Array<{ x: number; y: number; z: number; s: number; r: number; tint: number }> = [];

    const gridN = Math.max(6, Math.round(12 * Math.sqrt(this.foliageMult)));
    const cell = CHUNK_SIZE / gridN;

    for (let gz = 0; gz < gridN; gz++) {
      for (let gx = 0; gx < gridN; gx++) {
        const seedX = cx * 31 + gx * 7.3;
        const seedZ = cz * 47 + gz * 11.7;
        const jx = (valueNoise2D(seedX, seedZ) * 0.42 + 0.5) * cell;
        const jz = (valueNoise2D(seedX + 19.1, seedZ - 7.4) * 0.42 + 0.5) * cell;

        const wx = startX + gx * cell + jx;
        const wz = startZ + gz * cell + jz;

        // Skip roads, spawn clearing, and landmark/hidden pads
        const road = roadInfoAt(wx, wz);
        if (road.blend > 0.12) continue;
        if (Math.hypot(wx, wz - 4) < 8.5) continue;

        let nearLandmark = false;
        for (let l = 0; l < WORLD_LANDMARKS.length; l++) {
          const lm = WORLD_LANDMARKS[l];
          const excl =
            lm.kind === 'village'
              ? 27
              : lm.kind === 'farm'
                ? 22
                : lm.kind === 'gas_station'
                  ? 16
                  : 10.5;
          if (Math.hypot(wx - lm.x, wz - lm.z) < excl) {
            nearLandmark = true;
            break;
          }
        }
        if (!nearLandmark) {
          for (let h = 0; h < WORLD_HIDDEN_SITES.length; h++) {
            const hs = WORLD_HIDDEN_SITES[h];
            if (Math.hypot(wx - hs.x, wz - hs.z) < 7.5) {
              nearLandmark = true;
              break;
            }
          }
        }
        if (nearLandmark) continue;

        const wy = groundHeightAt(wx, wz);
        if (wy < WATER_LEVEL + 0.65) continue;

        const slope = slopeAngleAt(wx, wz);
        const desert = desertFactorAt(wx, wz);
        const forest = forestFactorAt(wx, wz);
        const roll = valueNoise2D(wx * 0.37, wz * 0.37) * 0.5 + 0.5;
        const scale = 0.85 + roll * 0.35; // ±15% natural scale variation
        const rot = roll * Math.PI * 2;

        // Rocks on mountains, shores, and scattered clusters
        if ((slope > 0.42 && roll > 0.42) || (wy > 24 && roll > 0.55) || roll > 0.89) {
          const rockScale = scale * (wy > 22 ? 1.55 : 0.9);
          rocks.push({
            x: wx,
            y: wy - 0.15,
            z: wz,
            s: rockScale,
            r: rot,
            tint: desert > 0.45 ? 1 : 0,
          });
          colliders.push({
            id: `rk-${cx}-${cz}-${gx}-${gz}`,
            x: wx,
            z: wz,
            radius: 0.9 * rockScale,
            minY: wy - 1,
            maxY: wy + 1.4 * rockScale,
            kind: 'rock',
          });
          continue;
        }

        if (slope > 0.52 || wy > 33) continue;

        // Desert cacti
        if (desert > 0.5) {
          if (roll > 0.72) {
            cacti.push({ x: wx, y: wy - 0.05, z: wz, s: scale, r: rot });
            colliders.push({
              id: `cx-${cx}-${cz}-${gx}-${gz}`,
              x: wx,
              z: wz,
              radius: 0.45 * scale,
              minY: wy - 1,
              maxY: wy + 3 * scale,
              kind: 'tree',
            });
          }
          continue;
        }

        // Forest & Plains trees
        const treeChance = 0.22 + forest * 0.58;
        if (roll < treeChance) {
          const isPine = wy > 11 || (gx + gz) % 3 !== 0;
          if (isPine) {
            pines.push({ x: wx, y: wy - 0.05, z: wz, s: scale, r: rot, tint: roll });
          } else {
            oaks.push({ x: wx, y: wy - 0.05, z: wz, s: scale, r: rot, tint: roll });
          }
          colliders.push({
            id: `tr-${cx}-${cz}-${gx}-${gz}`,
            x: wx,
            z: wz,
            radius: 0.45 * scale,
            minY: wy - 1,
            maxY: wy + 6 * scale,
            kind: 'tree',
          });
        } else if (lod === 'high' && wy < 22) {
          // Organic shrubs & meadow wildflowers in clearings
          if (roll > 0.74) {
            shrubs.push({ x: wx, y: wy - 0.04, z: wz, s: 0.7 + roll * 0.5, r: rot, tint: roll });
          } else if (forest < 0.35 && roll > 0.58) {
            flowers.push({ x: wx, y: wy - 0.02, z: wz, s: 0.8 + roll * 0.4, r: rot, tint: roll });
          }
        }
      }
    }

    // Build InstancedMeshes with LOD + color tint variation
    const castHigh = this.shadowsEnabled && lod === 'high';

    if (pines.length > 0) {
      if (lod === 'high') {
        const trunkIM = new THREE.InstancedMesh(this.props.pineTrunkGeo, this.props.trunkMat, pines.length);
        const leafIM = new THREE.InstancedMesh(this.props.pineCanopyGeo, this.props.pineLeafMat, pines.length);
        trunkIM.castShadow = castHigh;
        leafIM.castShadow = castHigh;
        leafIM.receiveShadow = castHigh;
        pines.forEach((p, i) => {
          _dummy.position.set(p.x, p.y, p.z);
          _dummy.rotation.set(0, p.r, 0);
          _dummy.scale.setScalar(p.s);
          _dummy.updateMatrix();
          trunkIM.setMatrixAt(i, _dummy.matrix);
          leafIM.setMatrixAt(i, _dummy.matrix);
          _color.setHSL(0.32 + p.tint * 0.04, 0.45, 0.23 + p.tint * 0.08);
          leafIM.setColorAt(i, _color);
        });
        trunkIM.computeBoundingSphere();
        leafIM.computeBoundingSphere();
        group.add(trunkIM, leafIM);
      } else {
        const lowIM = new THREE.InstancedMesh(this.props.pineLowGeo, this.props.pineLeafMat, pines.length);
        pines.forEach((p, i) => {
          _dummy.position.set(p.x, p.y, p.z);
          _dummy.rotation.set(0, p.r, 0);
          _dummy.scale.setScalar(p.s);
          _dummy.updateMatrix();
          lowIM.setMatrixAt(i, _dummy.matrix);
          _color.setHSL(0.33, 0.42, 0.24 + p.tint * 0.07);
          lowIM.setColorAt(i, _color);
        });
        lowIM.computeBoundingSphere();
        group.add(lowIM);
      }
    }

    if (oaks.length > 0) {
      const trunkIM = new THREE.InstancedMesh(this.props.oakTrunkGeo, this.props.trunkMat, oaks.length);
      const leafIM = new THREE.InstancedMesh(this.props.oakCanopyGeo, this.props.oakLeafMat, oaks.length);
      if (castHigh) {
        trunkIM.castShadow = true;
        leafIM.castShadow = true;
      }
      oaks.forEach((p, i) => {
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, p.r, 0);
        _dummy.scale.setScalar(p.s);
        _dummy.updateMatrix();
        trunkIM.setMatrixAt(i, _dummy.matrix);
        leafIM.setMatrixAt(i, _dummy.matrix);
        _color.setHSL(0.27 + p.tint * 0.05, 0.48, 0.3 + p.tint * 0.09);
        leafIM.setColorAt(i, _color);
      });
      trunkIM.computeBoundingSphere();
      leafIM.computeBoundingSphere();
      group.add(trunkIM, leafIM);
    }

    if (rocks.length > 0) {
      const geo = lod === 'high' ? this.props.rockHighGeo : this.props.rockLowGeo;
      const rockIM = new THREE.InstancedMesh(geo, this.props.rockMat, rocks.length);
      if (castHigh) {
        rockIM.castShadow = true;
        rockIM.receiveShadow = true;
      }
      rocks.forEach((r, i) => {
        _dummy.position.set(r.x, r.y, r.z);
        _dummy.rotation.set(0, r.r, 0);
        _dummy.scale.setScalar(r.s);
        _dummy.updateMatrix();
        rockIM.setMatrixAt(i, _dummy.matrix);
        if (r.tint > 0.5) {
          _color.setHex(0xb48a62);
        } else {
          _color.setHSL(0.08, 0.05, 0.44 + (i % 4) * 0.05);
        }
        rockIM.setColorAt(i, _color);
      });
      rockIM.computeBoundingSphere();
      group.add(rockIM);
    }

    if (cacti.length > 0) {
      const cacIM = new THREE.InstancedMesh(this.props.cactusGeo, this.props.cactusMat, cacti.length);
      if (castHigh) cacIM.castShadow = true;
      cacti.forEach((c, i) => {
        _dummy.position.set(c.x, c.y, c.z);
        _dummy.rotation.set(0, c.r, 0);
        _dummy.scale.setScalar(c.s);
        _dummy.updateMatrix();
        cacIM.setMatrixAt(i, _dummy.matrix);
      });
      cacIM.computeBoundingSphere();
      group.add(cacIM);
    }

    if (shrubs.length > 0) {
      const shrubIM = new THREE.InstancedMesh(this.props.shrubGeo, this.props.shrubMat, shrubs.length);
      shrubIM.receiveShadow = castHigh;
      shrubs.forEach((s, i) => {
        _dummy.position.set(s.x, s.y, s.z);
        _dummy.rotation.set(0, s.r, 0);
        _dummy.scale.setScalar(s.s);
        _dummy.updateMatrix();
        shrubIM.setMatrixAt(i, _dummy.matrix);
        _color.setHSL(0.28 + s.tint * 0.05, 0.46, 0.25 + s.tint * 0.08);
        shrubIM.setColorAt(i, _color);
      });
      shrubIM.computeBoundingSphere();
      group.add(shrubIM);
    }

    if (flowers.length > 0) {
      const flowerIM = new THREE.InstancedMesh(this.props.flowerGeo, this.props.flowerMat, flowers.length);
      flowers.forEach((f, i) => {
        _dummy.position.set(f.x, f.y, f.z);
        _dummy.rotation.set(0, f.r, 0);
        _dummy.scale.setScalar(f.s);
        _dummy.updateMatrix();
        flowerIM.setMatrixAt(i, _dummy.matrix);
        const palette = [0xfbbf24, 0xf472b6, 0x38bdf8, 0xfef08a];
        _color.setHex(palette[i % palette.length]);
        flowerIM.setColorAt(i, _color);
      });
      flowerIM.computeBoundingSphere();
      group.add(flowerIM);
    }
  }

  private unloadChunk(chunk: ChunkData): void {
    this.scene.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if ((obj as THREE.InstancedMesh).isInstancedMesh) {
        (obj as THREE.InstancedMesh).dispose();
      }
    });
    chunk.disposables.forEach((g) => g.dispose());
  }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.unloadChunk(chunk);
    }
    this.chunks.clear();
    this.terrainMat.dispose();
    this.lowTerrainMat.dispose();
    this.asphaltMat.dispose();
    this.dirtMat.dispose();
  }
}
