import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ProceduralTextureSet } from './textures';
import type { ColliderBox, ColliderCircle, InteractableEntity } from './types';
import { groundHeightAt } from './terrainMath';
import { GARAGE_POS } from './garageQuest';
import { WORLD_HIDDEN_SITES } from '../game/worldData';

export interface PropGeometryLibrary {
  pineTrunkGeo: THREE.BufferGeometry;
  pineCanopyGeo: THREE.BufferGeometry;
  pineLowGeo: THREE.BufferGeometry;
  oakTrunkGeo: THREE.BufferGeometry;
  oakCanopyGeo: THREE.BufferGeometry;
  rockHighGeo: THREE.BufferGeometry;
  rockLowGeo: THREE.BufferGeometry;
  cactusGeo: THREE.BufferGeometry;
  shrubGeo: THREE.BufferGeometry;
  flowerGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  pineLeafMat: THREE.MeshStandardMaterial;
  oakLeafMat: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
  cactusMat: THREE.MeshStandardMaterial;
  shrubMat: THREE.MeshStandardMaterial;
  flowerMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createPropGeometryLibrary(): PropGeometryLibrary {
  // Pine tree: tapered trunk + 3 layered conical foliage tiers (merged per material for instancing)
  const pTrunk = new THREE.CylinderGeometry(0.14, 0.28, 2.4, 7);
  pTrunk.translate(0, 1.2, 0);

  const c1 = new THREE.ConeGeometry(1.75, 2.5, 7);
  c1.translate(0, 2.75, 0);
  const c2 = new THREE.ConeGeometry(1.38, 2.3, 7);
  c2.translate(0, 4.1, 0);
  const c3 = new THREE.ConeGeometry(0.92, 1.9, 7);
  c3.translate(0, 5.3, 0);
  const pineCanopyGeo = mergeGeometries([c1, c2, c3]);
  c1.dispose();
  c2.dispose();
  c3.dispose();

  // Simplified LOD silhouette for distant pines
  const pineLowGeo = new THREE.ConeGeometry(1.6, 5.6, 5);
  pineLowGeo.translate(0, 3.0, 0);

  // Oak / Deciduous tree: trunk + flared branches + multi-lobe crown
  const oTrunkMain = new THREE.CylinderGeometry(0.2, 0.34, 2.6, 7);
  oTrunkMain.translate(0, 1.3, 0);
  const oBranch = new THREE.CylinderGeometry(0.09, 0.14, 1.4, 5);
  oBranch.rotateZ(0.55);
  oBranch.translate(-0.45, 2.3, 0.1);
  const oakTrunkGeo = mergeGeometries([oTrunkMain, oBranch]);
  oTrunkMain.dispose();
  oBranch.dispose();

  const lobe1 = new THREE.IcosahedronGeometry(1.45, 1);
  lobe1.scale(1.1, 0.9, 1.1);
  lobe1.translate(0, 3.6, 0);
  const lobe2 = new THREE.IcosahedronGeometry(1.05, 1);
  lobe2.translate(0.75, 3.3, 0.45);
  const lobe3 = new THREE.IcosahedronGeometry(0.95, 1);
  lobe3.translate(-0.7, 3.25, -0.35);
  const oakCanopyGeo = mergeGeometries([lobe1, lobe2, lobe3]);
  lobe1.dispose();
  lobe2.dispose();
  lobe3.dispose();

  // Faceted Boulder High & Low LOD
  const rockHighGeo = new THREE.DodecahedronGeometry(1, 1);
  const pos = rockHighGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const warp = 0.85 + 0.25 * Math.sin(vx * 3.1 + vy * 2.7 + vz * 1.9);
    pos.setXYZ(i, vx * warp * 1.15, vy * warp * 0.78, vz * warp);
  }
  rockHighGeo.computeVertexNormals();
  rockHighGeo.translate(0, 0.55, 0);

  const rockLowGeo = new THREE.DodecahedronGeometry(0.95, 0);
  rockLowGeo.scale(1.15, 0.78, 1);
  rockLowGeo.translate(0, 0.5, 0);

  // Desert Saguaro Cactus (composite 3-part trunk + 2 arms)
  const cMain = new THREE.CapsuleGeometry(0.24, 2.4, 4, 7);
  cMain.translate(0, 1.4, 0);
  const cArmL = new THREE.CapsuleGeometry(0.16, 0.9, 4, 6);
  cArmL.rotateZ(0.45);
  cArmL.translate(-0.42, 1.8, 0);
  const cArmR = new THREE.CapsuleGeometry(0.15, 0.75, 4, 6);
  cArmR.rotateZ(-0.45);
  cArmR.translate(0.4, 2.05, 0);
  const cactusGeo = mergeGeometries([cMain, cArmL, cArmR]);
  cMain.dispose();
  cArmL.dispose();
  cArmR.dispose();

  // Forest & meadow Low-Poly Shrub (2 overlapping icosahedrons)
  const s1 = new THREE.IcosahedronGeometry(0.55, 0);
  s1.scale(1.2, 0.78, 1.1);
  s1.translate(0, 0.34, 0);
  const s2 = new THREE.IcosahedronGeometry(0.4, 0);
  s2.translate(0.35, 0.28, 0.18);
  const shrubGeo = mergeGeometries([s1, s2]);
  s1.dispose();
  s2.dispose();

  // Meadow Wildflower tuft (3 small blossoms)
  const f1 = new THREE.OctahedronGeometry(0.14, 0);
  f1.translate(0, 0.2, 0);
  const f2 = new THREE.OctahedronGeometry(0.11, 0);
  f2.translate(0.22, 0.16, -0.14);
  const f3 = new THREE.OctahedronGeometry(0.12, 0);
  f3.translate(-0.18, 0.17, 0.18);
  const flowerGeo = mergeGeometries([f1, f2, f3]);
  f1.dispose();
  f2.dispose();
  f3.dispose();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x5c3e28,
    roughness: 0.9,
    metalness: 0.0,
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff, // Tinted via setColorAt
    roughness: 0.78,
    metalness: 0.0,
  });
  const oakLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.0,
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.05,
  });
  const cactusMat = new THREE.MeshStandardMaterial({
    color: 0x487a43,
    roughness: 0.68,
    metalness: 0.0,
  });
  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
  });
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.65,
    metalness: 0.0,
  });

  return {
    pineTrunkGeo: pTrunk,
    pineCanopyGeo,
    pineLowGeo,
    oakTrunkGeo,
    oakCanopyGeo,
    rockHighGeo,
    rockLowGeo,
    cactusGeo,
    shrubGeo,
    flowerGeo,
    trunkMat,
    pineLeafMat,
    oakLeafMat,
    rockMat,
    cactusMat,
    shrubMat,
    flowerMat,
    dispose: () => {
      pTrunk.dispose();
      pineCanopyGeo.dispose();
      pineLowGeo.dispose();
      oakTrunkGeo.dispose();
      oakCanopyGeo.dispose();
      rockHighGeo.dispose();
      rockLowGeo.dispose();
      cactusGeo.dispose();
      shrubGeo.dispose();
      flowerGeo.dispose();
      trunkMat.dispose();
      pineLeafMat.dispose();
      oakLeafMat.dispose();
      rockMat.dispose();
      cactusMat.dispose();
      shrubMat.dispose();
      flowerMat.dispose();
    },
  };
}

export interface LandmarkBuildResult {
  group: THREE.Group;
  boxColliders: ColliderBox[];
  circleColliders: ColliderCircle[];
  interactables: InteractableEntity[];
  lanternLights: THREE.PointLight[];
  fireMeshes: THREE.Mesh[];
  windmillRotors: THREE.Object3D[];
  hiddenRelicMats: Map<string, THREE.MeshStandardMaterial>;
  setShadowsEnabled: (enabled: boolean) => void;
  dispose: () => void;
}

/**
 * Builds all handcrafted composite 3-12 part landmarks, cabins, outpost, pier, oasis, summit beacon, gas station, rural farm, and hidden discovery sites.
 */
export function buildWorldLandmarks(textures: ProceduralTextureSet): LandmarkBuildResult {
  const group = new THREE.Group();
  const boxColliders: ColliderBox[] = [];
  const circleColliders: ColliderCircle[] = [];
  const interactables: InteractableEntity[] = [];
  const lanternLights: THREE.PointLight[] = [];
  const fireMeshes: THREE.Mesh[] = [];
  const windmillRotors: THREE.Object3D[] = [];
  const hiddenRelicMats = new Map<string, THREE.MeshStandardMaterial>();
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.05,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    map: textures.woodMap,
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x3b4856,
    roughness: 0.58,
    metalness: 0.25,
  });
  const plasterMat = new THREE.MeshStandardMaterial({
    color: 0xdfd3be,
    roughness: 0.84,
    metalness: 0.0,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x2c3440,
    roughness: 0.32,
    metalness: 0.85,
  });
  const lanternGlassMat = new THREE.MeshStandardMaterial({
    color: 0xffc978,
    emissive: 0xff8a2b,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });
  disposables.push(stoneMat, woodMat, roofMat, plasterMat, metalMat, lanternGlassMat);

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };

  // Helper to build a composite 8-part timber & stone cabin/outpost
  const addCabin = (
    id: string,
    x: number,
    z: number,
    rotY: number,
    scale = 1,
    isAdobe = false,
  ) => {
    const y = groundHeightAt(x, z);
    const cabin = new THREE.Group();
    cabin.position.set(x, y, z);
    cabin.rotation.y = rotY;
    cabin.scale.setScalar(scale);

    // 1. Stone foundation plinth
    const base = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.55, 4.6)), stoneMat);
    base.position.y = 0.275;
    base.castShadow = true;
    base.receiveShadow = true;
    cabin.add(base);

    // 2. Main cabin body
    const walls = new THREE.Mesh(
      track(new THREE.BoxGeometry(5.1, 2.8, 4.1)),
      isAdobe ? plasterMat : woodMat,
    );
    walls.position.y = 1.95;
    walls.castShadow = true;
    walls.receiveShadow = true;
    cabin.add(walls);

    // 3. Pitched gable roof (prism via 4-sided cylinder or extruded)
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-2.95, 0);
    roofShape.lineTo(0, 1.75);
    roofShape.lineTo(2.95, 0);
    roofShape.closePath();
    const roofGeo = track(
      new THREE.ExtrudeGeometry(roofShape, {
        depth: 4.7,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 2,
      }),
    );
    roofGeo.translate(0, 0, -2.35);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 3.3;
    roof.castShadow = true;
    roof.receiveShadow = true;
    cabin.add(roof);

    // 4. Timber porch deck + 5. Two porch pillars
    const porch = new THREE.Mesh(track(new THREE.BoxGeometry(5.1, 0.25, 1.4)), woodMat);
    porch.position.set(0, 0.42, 2.75);
    porch.receiveShadow = true;
    cabin.add(porch);

    for (const px of [-2.1, 2.1]) {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.12, 2.8, 8)), woodMat);
      post.position.set(px, 1.9, 3.25);
      post.castShadow = true;
      cabin.add(post);
    }

    // 6. Front door & frame
    const door = new THREE.Mesh(track(new THREE.BoxGeometry(1.05, 2.05, 0.14)), metalMat);
    door.position.set(0, 1.55, 2.06);
    cabin.add(door);

    // 7. Side warm window panes
    for (const sx of [-2.58, 2.58]) {
      const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 0.9, 1.1)), lanternGlassMat);
      win.position.set(sx, 2.0, 0);
      cabin.add(win);
    }

    // 8. Stone chimney
    const chimney = new THREE.Mesh(track(new THREE.BoxGeometry(0.75, 2.3, 0.75)), stoneMat);
    chimney.position.set(-1.55, 4.1, -0.8);
    chimney.castShadow = true;
    cabin.add(chimney);

    // 9. Hanging porch lantern + point light
    const lantern = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.1, 0.3, 6)), lanternGlassMat);
    lantern.position.set(1.2, 2.65, 2.4);
    cabin.add(lantern);

    const pLight = new THREE.PointLight(0xffa94d, 1.6, 16, 1.8);
    pLight.position.set(1.2, 2.5, 2.55);
    cabin.add(pLight);
    lanternLights.push(pLight);

    group.add(cabin);

    // Axis-aligned collision footprint (inflated slightly for rotated cabins)
    const halfW = 3.0 * scale;
    const halfD = 3.1 * scale;
    boxColliders.push({
      id,
      minX: x - halfW,
      maxX: x + halfW,
      minZ: z - halfD,
      maxZ: z + halfD,
      minY: y - 1,
      maxY: y + 5.5 * scale,
      kind: 'building',
    });
  };

  // Helper to build an interactive campfire vignette
  const addCampfire = (
    id: string,
    x: number,
    z: number,
    labelEn: string,
    labelAr: string,
    initialActive: boolean,
  ) => {
    const y = groundHeightAt(x, z);
    const camp = new THREE.Group();
    camp.position.set(x, y, z);

    // Ring of 8 stones
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const st = new THREE.Mesh(track(new THREE.DodecahedronGeometry(0.22, 0)), stoneMat);
      st.position.set(Math.cos(a) * 0.65, 0.14, Math.sin(a) * 0.65);
      st.scale.set(1.1, 0.7, 1);
      camp.add(st);
    }
    // Crossed logs
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.1, 1.0, 6)), woodMat);
      log.rotation.z = Math.PI / 2.2;
      log.rotation.y = (i * Math.PI) / 3;
      log.position.y = 0.18;
      camp.add(log);
    }

    const flameMat = new THREE.MeshStandardMaterial({
      color: 0xffb347,
      emissive: 0xff5a1f,
      emissiveIntensity: initialActive ? 2.4 : 0,
      roughness: 0.3,
    });
    disposables.push(flameMat);

    const flame = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.78, 6)), flameMat);
    flame.position.y = 0.48;
    flame.visible = initialActive;
    camp.add(flame);
    fireMeshes.push(flame);

    const fireLight = new THREE.PointLight(0xff7722, initialActive ? 2.2 : 0, 14, 1.8);
    fireLight.position.y = 0.8;
    camp.add(fireLight);

    group.add(camp);

    circleColliders.push({
      id: `${id}-col`,
      x,
      z,
      radius: 0.75,
      minY: y - 1,
      maxY: y + 1.5,
      kind: 'prop',
    });

    const entity: InteractableEntity = {
      id,
      kind: 'campfire',
      labelEn,
      labelAr,
      x,
      y,
      z,
      radius: 3.4,
      active: initialActive,
      onInteract: () => {
        entity.active = !entity.active;
        flame.visible = entity.active;
        flameMat.emissiveIntensity = entity.active ? 2.4 : 0;
        fireLight.intensity = entity.active ? 2.2 : 0;
      },
    };
    interactables.push(entity);
  };

  // 1. Spawn Frontier Outpost (visible immediately from spawn, clear of highway!)
  addCabin('outpost-cabin', 16, -16, -0.45, 1.08, false);
  addCampfire('outpost-fire', 10.5, -10.5, 'Toggle Outpost Campfire', 'إشعال / إطفاء موقد المخيم', true);

  // Watchtower beside Outpost (tall silhouette landmark framed in spawn vista!)
  {
    const tx = 20;
    const tz = -22;
    const ty = groundHeightAt(tx, tz);
    const tower = new THREE.Group();
    tower.position.set(tx, ty, tz);
    for (const [lx, lz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) {
      const leg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.18, 7.6, 6)), woodMat);
      leg.position.set(lx, 3.8, lz);
      leg.castShadow = true;
      tower.add(leg);
    }
    const deck = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 0.3, 3.2)), woodMat);
    deck.position.y = 5.6;
    deck.castShadow = true;
    tower.add(deck);
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(3.3, 0.85, 3.3)), metalMat);
    rail.position.y = 6.15;
    tower.add(rail);
    const spireRoof = new THREE.Mesh(track(new THREE.ConeGeometry(2.7, 2.0, 4)), roofMat);
    spireRoof.rotation.y = Math.PI / 4;
    spireRoof.position.y = 8.4;
    spireRoof.castShadow = true;
    tower.add(spireRoof);
    const beaconBulb = new THREE.Mesh(track(new THREE.SphereGeometry(0.32, 10, 8)), lanternGlassMat);
    beaconBulb.position.y = 7.0;
    tower.add(beaconBulb);
    group.add(tower);

    boxColliders.push({
      id: 'outpost-tower',
      minX: tx - 1.6,
      maxX: tx + 1.6,
      minZ: tz - 1.6,
      maxZ: tz + 1.6,
      minY: ty - 1,
      maxY: ty + 9.5,
      kind: 'building',
    });
  }

  // 2. Pinewood Cabin in the western forest
  addCabin('pine-cabin', -92, 62, 0.65, 1.0, false);
  addCampfire('pine-fire', -86, 56, 'Toggle Forest Campfire', 'إشعال / إطفاء موقد الغابة', false);

  // 3. Crystal Lake Pier / Wooden Dock
  {
    const dx = -72;
    const dz = -56;
    const dy = groundHeightAt(dx, dz);
    const dock = new THREE.Group();
    dock.position.set(dx, Math.max(dy, 0.65), dz);
    dock.rotation.y = -0.3;

    const walkway = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 0.25, 11.5)), woodMat);
    walkway.position.set(0, 0.45, -3.2);
    walkway.receiveShadow = true;
    walkway.castShadow = true;
    dock.add(walkway);

    for (let i = 0; i < 6; i++) {
      const pz = 1.5 - i * 2.1;
      for (const px of [-1.45, 1.45]) {
        const piling = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 3.2, 6)), woodMat);
        piling.position.set(px, -0.8, pz);
        dock.add(piling);
      }
    }
    const postBell = new THREE.Mesh(track(new THREE.CylinderGeometry(0.1, 0.12, 1.8, 6)), metalMat);
    postBell.position.set(1.45, 1.2, -8.2);
    dock.add(postBell);
    const dockLantern = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 8, 8)), lanternGlassMat);
    dockLantern.position.set(1.45, 2.2, -8.2);
    dock.add(dockLantern);

    group.add(dock);

    const dockInteract: InteractableEntity = {
      id: 'dock-lantern',
      kind: 'dock_bell',
      labelEn: 'Ring Pier Signal Bell',
      labelAr: 'قرع جرس الرصيف',
      x: dx,
      y: Math.max(dy, 0.65),
      z: dz - 6,
      radius: 4.5,
      active: false,
      onInteract: () => {
        dockInteract.active = !dockInteract.active;
      },
    };
    interactables.push(dockInteract);
  }

  // 4. Desert Sunstone Oasis Outpost
  addCabin('desert-outpost', 128, 86, -2.2, 0.95, true);
  addCampfire('desert-fire', 122, 82, 'Toggle Oasis Fire', 'إشعال / إطفاء نار الواحة', true);

  // 5. North Mountain Summit Beacon
  {
    const bx = 18;
    const bz = -148;
    const by = groundHeightAt(bx, bz);
    const beacon = new THREE.Group();
    beacon.position.set(bx, by, bz);

    const pedestal = new THREE.Mesh(track(new THREE.CylinderGeometry(1.9, 2.5, 1.1, 8)), stoneMat);
    pedestal.position.y = 0.55;
    pedestal.castShadow = true;
    pedestal.receiveShadow = true;
    beacon.add(pedestal);

    const obelisk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.95, 5.5, 4)), metalMat);
    obelisk.position.y = 3.8;
    obelisk.castShadow = true;
    beacon.add(obelisk);

    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.5,
      roughness: 0.15,
      metalness: 0.4,
    });
    disposables.push(crystalMat);

    const crystal = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.75, 0)), crystalMat);
    crystal.position.y = 7.3;
    beacon.add(crystal);
    fireMeshes.push(crystal);

    group.add(beacon);

    circleColliders.push({
      id: 'summit-beacon-col',
      x: bx,
      z: bz,
      radius: 2.3,
      minY: by - 1,
      maxY: by + 8,
      kind: 'prop',
    });

    const beaconEntity: InteractableEntity = {
      id: 'summit-beacon',
      kind: 'beacon',
      labelEn: 'Activate Summit Beacon',
      labelAr: 'تفعيل منارة القمة',
      x: bx,
      y: by,
      z: bz,
      radius: 4.5,
      active: false,
      onInteract: () => {
        beaconEntity.active = !beaconEntity.active;
        crystalMat.emissiveIntensity = beaconEntity.active ? 4.2 : 1.5;
      },
    };
    interactables.push(beaconEntity);
  }

  // 6. Horizon Village (-44, 34): Enterable Village Hall, Cottages, Market Stalls, Well & Lanterns
  {
    const vx = -44;
    const vz = 34;

    // 6a. Enterable Village Hall at (-44, 23) with open South doorway
    const hx = -44;
    const hz = 23;
    const hy = groundHeightAt(hx, hz);
    const hall = new THREE.Group();
    hall.position.set(hx, hy, hz);

    // Floor slab
    const floor = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.3, 7.6)), stoneMat);
    floor.position.y = 0.15;
    floor.receiveShadow = true;
    hall.add(floor);

    // Back wall (North, z = -3.6)
    const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(8.4, 3.2, 0.45)), plasterMat);
    backWall.position.set(0, 1.9, -3.55);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    hall.add(backWall);

    // Side walls (West & East)
    for (const sx of [-4.0, 4.0]) {
      const sideWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 3.2, 7.2)), plasterMat);
      sideWall.position.set(sx, 1.9, 0);
      sideWall.castShadow = true;
      sideWall.receiveShadow = true;
      hall.add(sideWall);

      const win = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.95, 1.4)), lanternGlassMat);
      win.position.set(sx, 2.0, 0);
      hall.add(win);
    }

    // Front wall left & right segments leaving wide 2.4m central doorway
    for (const fx of [-2.7, 2.7]) {
      const frontSeg = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 3.2, 0.45)), plasterMat);
      frontSeg.position.set(fx, 1.9, 3.55);
      frontSeg.castShadow = true;
      frontSeg.receiveShadow = true;
      hall.add(frontSeg);
    }
    // Door lintel beam overhead
    const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.75, 0.48)), woodMat);
    lintel.position.set(0, 3.12, 3.55);
    hall.add(lintel);

    // Pitched hall roof
    const hallRoofShape = new THREE.Shape();
    hallRoofShape.moveTo(-4.65, 0);
    hallRoofShape.lineTo(0, 2.1);
    hallRoofShape.lineTo(4.65, 0);
    hallRoofShape.closePath();
    const hallRoofGeo = track(
      new THREE.ExtrudeGeometry(hallRoofShape, {
        depth: 8.2,
        bevelEnabled: true,
        bevelThickness: 0.06,
        bevelSize: 0.06,
        bevelSegments: 1,
      }),
    );
    hallRoofGeo.translate(0, 0, -4.1);
    const hallRoof = new THREE.Mesh(hallRoofGeo, roofMat);
    hallRoof.position.y = 3.5;
    hallRoof.castShadow = true;
    hall.add(hallRoof);

    // Interior furnishings: Explorer table, map scroll, chairs, glowing chandelier
    const tableTop = new THREE.Mesh(track(new THREE.BoxGeometry(2.2, 0.14, 1.2)), woodMat);
    tableTop.position.set(0, 1.05, -0.4);
    tableTop.castShadow = true;
    hall.add(tableTop);
    for (const [lx, lz] of [[-0.9, -0.85], [0.9, -0.85], [-0.9, 0.05], [0.9, 0.05]]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.75, 0.12)), woodMat);
      leg.position.set(lx, 0.65, lz);
      hall.add(leg);
    }
    const mapScroll = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 0.04, 0.75)), lanternGlassMat);
    mapScroll.position.set(0, 1.14, -0.4);
    hall.add(mapScroll);

    const interiorLight = new THREE.PointLight(0xffb86b, 1.9, 14, 1.6);
    interiorLight.position.set(0, 3.1, 0);
    hall.add(interiorLight);
    lanternLights.push(interiorLight);

    group.add(hall);

    // Separate wall colliders so the player can walk right through the doorway inside!
    boxColliders.push(
      {
        id: 'hall-back',
        minX: hx - 4.3,
        maxX: hx + 4.3,
        minZ: hz - 3.85,
        maxZ: hz - 3.25,
        minY: hy - 0.5,
        maxY: hy + 4.5,
        kind: 'wall',
      },
      {
        id: 'hall-west',
        minX: hx - 4.3,
        maxX: hx - 3.7,
        minZ: hz - 3.7,
        maxZ: hz + 3.7,
        minY: hy - 0.5,
        maxY: hy + 4.5,
        kind: 'wall',
      },
      {
        id: 'hall-east',
        minX: hx + 3.7,
        maxX: hx + 4.3,
        minZ: hz - 3.7,
        maxZ: hz + 3.7,
        minY: hy - 0.5,
        maxY: hy + 4.5,
        kind: 'wall',
      },
      {
        id: 'hall-front-l',
        minX: hx - 4.3,
        maxX: hx - 1.25,
        minZ: hz + 3.25,
        maxZ: hz + 3.85,
        minY: hy - 0.5,
        maxY: hy + 4.5,
        kind: 'wall',
      },
      {
        id: 'hall-front-r',
        minX: hx + 1.25,
        maxX: hx + 4.3,
        minZ: hz + 3.25,
        maxZ: hz + 3.85,
        minY: hy - 0.5,
        maxY: hy + 4.5,
        kind: 'wall',
      },
      {
        id: 'hall-table',
        minX: hx - 1.15,
        maxX: hx + 1.15,
        minZ: hz - 1.05,
        maxZ: hz + 0.25,
        minY: hy,
        maxY: hy + 1.3,
        kind: 'wall',
      },
    );

    const hallBoard: InteractableEntity = {
      id: 'village-hall-log',
      kind: 'signpost',
      labelEn: 'Inspect Horizon Map Table',
      labelAr: 'تفحص خريطة قاعة القرية',
      x: hx,
      y: hy,
      z: hz + 0.6,
      radius: 3.2,
      active: false,
      onInteract: () => {
        hallBoard.active = !hallBoard.active;
      },
    };
    interactables.push(hallBoard);

    // 6b. Village Cottages around the plaza
    addCabin('village-cottage-1', -56, 36, 1.25, 0.9, true);
    addCabin('village-cottage-2', -33, 41, -1.9, 0.92, false);
    addCabin('village-cottage-3', -54, 48, 2.5, 0.88, true);

    // 6c. Village Center Stone Well
    const wy = groundHeightAt(vx, vz);
    const well = new THREE.Group();
    well.position.set(vx, wy, vz);
    const wellRing = new THREE.Mesh(track(new THREE.CylinderGeometry(1.15, 1.25, 0.9, 12)), stoneMat);
    wellRing.position.y = 0.45;
    wellRing.castShadow = true;
    well.add(wellRing);
    for (const px of [-0.95, 0.95]) {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.09, 2.1, 6)), woodMat);
      post.position.set(px, 1.5, 0);
      well.add(post);
    }
    const wellRoof = new THREE.Mesh(track(new THREE.ConeGeometry(1.45, 0.95, 4)), roofMat);
    wellRoof.rotation.y = Math.PI / 4;
    wellRoof.position.y = 2.85;
    wellRoof.castShadow = true;
    well.add(wellRoof);
    const wellLantern = new THREE.Mesh(track(new THREE.SphereGeometry(0.16, 8, 8)), lanternGlassMat);
    wellLantern.position.set(0, 2.2, 0.85);
    well.add(wellLantern);
    group.add(well);

    circleColliders.push({
      id: 'village-well-col',
      x: vx,
      z: vz,
      radius: 1.35,
      minY: wy - 0.5,
      maxY: wy + 3.2,
      kind: 'prop',
    });

    // 6d. Two Market Stalls near Merchant Layla
    const stallMat = new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      roughness: 0.78,
    });
    disposables.push(stallMat);
    for (const [sx, sz, sRot] of [[-48.5, 39.5, 0.45], [-40.5, 39.5, -0.45]] as Array<[number, number, number]>) {
      const sy = groundHeightAt(sx, sz);
      const stall = new THREE.Group();
      stall.position.set(sx, sy, sz);
      stall.rotation.y = sRot;

      const counter = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.95, 1.1)), woodMat);
      counter.position.y = 0.48;
      counter.castShadow = true;
      stall.add(counter);
      for (const px of [-1.15, 1.15]) {
        const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.07, 2.3, 6)), woodMat);
        p.position.set(px, 1.15, -0.4);
        stall.add(p);
      }
      const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(2.85, 0.14, 1.65)), stallMat);
      canopy.position.set(0, 2.28, 0.1);
      canopy.rotation.x = 0.15;
      canopy.castShadow = true;
      stall.add(canopy);
      group.add(stall);

      circleColliders.push({
        id: `stall-${sx}-${sz}`,
        x: sx,
        z: sz,
        radius: 1.3,
        minY: sy - 0.5,
        maxY: sy + 2.4,
        kind: 'prop',
      });
    }

    // 6e. Village Hearth Campfire & 4th Cottage
    addCampfire('village-fire', -44, 43, 'Toggle Village Hearth', 'إشعال / إطفاء موقد القرية', true);
    addCabin('village-cottage-4', -35, 50, -2.6, 0.88, true);

    // 6f. Horizon Village Garage (مرآب القرية) with open service bay & interactive workbench
    const gx = GARAGE_POS.x;
    const gz = GARAGE_POS.z;
    const gy = groundHeightAt(gx, gz);
    const garage = new THREE.Group();
    garage.position.set(gx, gy, gz);

    const gFloor = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 0.28, 6.4)), stoneMat);
    gFloor.position.y = 0.14;
    gFloor.receiveShadow = true;
    garage.add(gFloor);

    // East back wall & North/South side walls leaving West front bay open!
    const gBackWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 3.3, 6.2)), plasterMat);
    gBackWall.position.set(3.55, 1.8, 0);
    gBackWall.castShadow = true;
    gBackWall.receiveShadow = true;
    garage.add(gBackWall);

    for (const sz of [-2.9, 2.9]) {
      const gSide = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 3.3, 0.45)), plasterMat);
      gSide.position.set(0, 1.8, sz);
      gSide.castShadow = true;
      gSide.receiveShadow = true;
      garage.add(gSide);
    }

    const gRoof = new THREE.Mesh(track(new THREE.BoxGeometry(8.1, 0.3, 6.9)), roofMat);
    gRoof.position.set(0, 3.55, 0);
    gRoof.castShadow = true;
    garage.add(gRoof);

    // Garage Signboard over open front bay
    const gSign = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.22, 0.72, 4.2)),
      new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        roughness: 0.4,
      }),
    );
    disposables.push(gSign.material as THREE.Material);
    gSign.position.set(-3.75, 3.15, 0);
    garage.add(gSign);

    // Workbench & Toolbox inside Garage
    const bench = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 1.0, 2.8)), metalMat);
    bench.position.set(2.5, 0.78, -0.8);
    bench.castShadow = true;
    garage.add(bench);

    const gLight = new THREE.PointLight(0xffcf86, 2.1, 15, 1.6);
    gLight.position.set(0.5, 3.1, 0);
    garage.add(gLight);
    lanternLights.push(gLight);

    // Spare tire stacks near garage bay
    for (const tz of [-2.1, 2.2]) {
      const stack = new THREE.Mesh(track(new THREE.CylinderGeometry(0.45, 0.45, 0.65, 10)), metalMat);
      stack.position.set(-2.9, 0.6, tz);
      stack.castShadow = true;
      garage.add(stack);
    }
    group.add(garage);

    boxColliders.push(
      {
        id: 'garage-back',
        minX: gx + 3.25,
        maxX: gx + 3.9,
        minZ: gz - 3.2,
        maxZ: gz + 3.2,
        minY: gy - 0.5,
        maxY: gy + 4.2,
        kind: 'wall',
      },
      {
        id: 'garage-north',
        minX: gx - 3.7,
        maxX: gx + 3.7,
        minZ: gz - 3.2,
        maxZ: gz - 2.6,
        minY: gy - 0.5,
        maxY: gy + 4.2,
        kind: 'wall',
      },
      {
        id: 'garage-south',
        minX: gx - 3.7,
        maxX: gx + 3.7,
        minZ: gz + 2.6,
        maxZ: gz + 3.2,
        minY: gy - 0.5,
        maxY: gy + 4.2,
        kind: 'wall',
      },
      {
        id: 'garage-bench',
        minX: gx + 1.9,
        maxX: gx + 3.2,
        minZ: gz - 2.25,
        maxZ: gz + 0.65,
        minY: gy,
        maxY: gy + 1.4,
        kind: 'wall',
      },
    );

    interactables.push({
      id: 'garage-workbench',
      kind: 'garage',
      labelEn: 'Inspect Garage Workbench',
      labelAr: 'التفاعل مع المرآب',
      x: GARAGE_POS.interactX,
      y: gy,
      z: GARAGE_POS.interactZ,
      radius: 4.4,
      active: false,
    });
  }

  // 7. Road Direction Signposts (إشارات الطرق)
  const addRoadSign = (
    id: string,
    x: number,
    z: number,
    rotY: number,
    labelAr: string,
    labelEn: string,
  ) => {
    const y = groundHeightAt(x, z);
    const signGroup = new THREE.Group();
    signGroup.position.set(x, y, z);
    signGroup.rotation.y = rotY;

    const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.1, 2.5, 6)), woodMat);
    post.position.y = 1.25;
    post.castShadow = true;
    signGroup.add(post);

    const plank1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 0.34, 0.1)), woodMat);
    plank1.position.set(0.15, 2.2, 0);
    plank1.castShadow = true;
    signGroup.add(plank1);

    const plank2 = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.3, 0.1)), plasterMat);
    plank2.position.set(-0.1, 1.78, 0);
    plank2.rotation.y = 0.25;
    signGroup.add(plank2);

    group.add(signGroup);
    circleColliders.push({
      id: `${id}-col`,
      x,
      z,
      radius: 0.45,
      minY: y - 0.5,
      maxY: y + 2.6,
      kind: 'prop',
    });

    const signEntity: InteractableEntity = {
      id,
      kind: 'signpost',
      labelEn,
      labelAr,
      x,
      y,
      z,
      radius: 3.4,
      active: false,
      onInteract: () => {
        signEntity.active = !signEntity.active;
      },
    };
    interactables.push(signEntity);
  };

  addRoadSign(
    'sign-spawn-junction',
    3.6,
    -2.5,
    -0.3,
    'لوحة الطريق: قرية الأفق غرباً · منارة القمة شمالاً',
    'Road Sign: Horizon Village West · North Peak North',
  );
  addRoadSign(
    'sign-dirt-fork',
    -15.5,
    20.2,
    0.5,
    'إشارة: مرآب القرية وقرية الأفق أمامك',
    'Sign: Horizon Garage & Village Ahead',
  );
  addRoadSign(
    'sign-village-gate',
    -35,
    21.5,
    0.1,
    'إشارة: قاعة القرية والسوق',
    'Sign: Village Hall & Market',
  );
  addRoadSign(
    'sign-south-farm-fork',
    21.5,
    83.5,
    0.75,
    'إشارة: محطة الوقود شرقاً · المزرعة الريفية غرباً',
    'Sign: Fuel Station East · Rural Farm West',
  );

  // 7b. Interactive Wooden Cabin Doors & Village Plaza Bench for Elder Amina
  const addDoorInteractable = (
    id: string,
    cabinX: number,
    cabinZ: number,
    rotY: number,
    scale: number,
    labelAr: string,
    labelEn: string,
  ) => {
    const doorOffset = 2.65 * scale;
    const dx = cabinX + Math.sin(rotY) * doorOffset;
    const dz = cabinZ + Math.cos(rotY) * doorOffset;
    const dy = groundHeightAt(dx, dz);
    const doorEntity: InteractableEntity = {
      id,
      kind: 'door',
      labelAr,
      labelEn,
      x: dx,
      y: dy,
      z: dz,
      radius: 2.8,
      active: false,
      onInteract: () => {
        doorEntity.active = !doorEntity.active;
      },
    };
    interactables.push(doorEntity);
  };

  addDoorInteractable('door-outpost', 16, -16, -0.45, 1.08, 'طرق / فحص باب كوخ الحدود', 'Check Outpost Cabin Door');
  addDoorInteractable('door-pine-cabin', -92, 62, 0.65, 1.0, 'فحص باب كوخ الصنوبر', 'Check Pinewood Cabin Door');
  addDoorInteractable('door-desert-oasis', 128, 86, -2.2, 0.95, 'فحص باب استراحة الواحة', 'Check Oasis Outpost Door');

  // Wooden Plaza Bench at (-47.2, 31.4) where Elder Amina sits
  {
    const bx = -47.2;
    const bz = 31.4;
    const by = groundHeightAt(bx, bz);
    const benchGroup = new THREE.Group();
    benchGroup.position.set(bx, by, bz);
    benchGroup.rotation.y = 0.45;

    const seat = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.12, 0.56)), woodMat);
    seat.position.set(0, 0.46, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    benchGroup.add(seat);

    const backrest = new THREE.Mesh(track(new THREE.BoxGeometry(1.75, 0.48, 0.1)), woodMat);
    backrest.position.set(0, 0.78, -0.24);
    backrest.castShadow = true;
    benchGroup.add(backrest);

    for (const lx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 0.46, 0.5)), metalMat);
      leg.position.set(lx, 0.23, 0);
      benchGroup.add(leg);
    }
    group.add(benchGroup);
    circleColliders.push({
      id: 'village-bench-col',
      x: bx,
      z: bz,
      radius: 0.95,
      minY: by - 0.5,
      maxY: by + 1.2,
      kind: 'prop',
    });
  }

  // 8. Horizon Fuel Station (محطة وقود الأفق) beside Southern Asphalt Highway at (32, 74)
  {
    const gx = 32;
    const gz = 74;
    const gy = groundHeightAt(gx, gz);
    const station = new THREE.Group();
    station.position.set(gx, gy, gz);

    const forecourtMat = new THREE.MeshStandardMaterial({
      map: textures.asphaltMap,
      color: 0xd1d5db,
      roughness: 0.82,
      metalness: 0.05,
    });
    const fuelOrangeMat = new THREE.MeshStandardMaterial({
      color: 0xea580c,
      roughness: 0.42,
      metalness: 0.25,
    });
    const pumpWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.38,
      metalness: 0.2,
    });
    const screenGlowMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    disposables.push(forecourtMat, fuelOrangeMat, pumpWhiteMat, screenGlowMat);

    // Concrete/asphalt pull-off apron connecting toward the highway
    const apron = new THREE.Mesh(track(new THREE.BoxGeometry(17.5, 0.14, 14.5)), forecourtMat);
    apron.position.set(-1.5, 0.07, 0);
    apron.receiveShadow = true;
    station.add(apron);

    // Canopy roof & fascia over 2 fuel islands (x = -2.2 relative -> world x = 29.8)
    const canopyRoof = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.45, 9.6)), pumpWhiteMat);
    canopyRoof.position.set(-2.2, 4.35, 0);
    canopyRoof.castShadow = true;
    station.add(canopyRoof);

    const canopyTrim = new THREE.Mesh(track(new THREE.BoxGeometry(8.85, 0.36, 9.85)), fuelOrangeMat);
    canopyTrim.position.set(-2.2, 4.18, 0);
    station.add(canopyTrim);

    // Four steel support pillars
    for (const [px, pz] of [[-5.6, -3.9], [1.2, -3.9], [-5.6, 3.9], [1.2, 3.9]]) {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.2, 4.1, 8)), metalMat);
      col.position.set(px, 2.1, pz);
      col.castShadow = true;
      station.add(col);
    }

    // Two fuel pump islands + dispensers
    for (const pz of [-2.1, 2.1]) {
      const island = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.24, 1.3)), stoneMat);
      island.position.set(-2.2, 0.22, pz);
      island.receiveShadow = true;
      station.add(island);

      const pumpBody = new THREE.Mesh(track(new THREE.BoxGeometry(0.95, 1.65, 0.68)), pumpWhiteMat);
      pumpBody.position.set(-2.2, 1.15, pz);
      pumpBody.castShadow = true;
      station.add(pumpBody);

      const pumpCap = new THREE.Mesh(track(new THREE.BoxGeometry(1.05, 0.22, 0.74)), fuelOrangeMat);
      pumpCap.position.set(-2.2, 2.02, pz);
      station.add(pumpCap);

      const screen = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.32, 0.72)), screenGlowMat);
      screen.position.set(-2.2, 1.45, pz);
      station.add(screen);
    }

    // Service Kiosk / Shop Building at (+5.5 relative -> world x = 37.5)
    const kiosk = new THREE.Mesh(track(new THREE.BoxGeometry(4.5, 3.1, 5.2)), plasterMat);
    kiosk.position.set(5.5, 1.65, 0);
    kiosk.castShadow = true;
    kiosk.receiveShadow = true;
    station.add(kiosk);

    const kioskRoof = new THREE.Mesh(track(new THREE.BoxGeometry(5.1, 0.32, 5.8)), fuelOrangeMat);
    kioskRoof.position.set(5.5, 3.3, 0);
    kioskRoof.castShadow = true;
    station.add(kioskRoof);

    const kioskWindow = new THREE.Mesh(track(new THREE.BoxGeometry(0.12, 1.25, 2.6)), lanternGlassMat);
    kioskWindow.position.set(3.22, 1.75, 0);
    station.add(kioskWindow);

    const kioskDoor = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 2.1, 1.0)), metalMat);
    kioskDoor.position.set(3.22, 1.15, 1.75);
    station.add(kioskDoor);

    const stationLight = new THREE.PointLight(0xffedd5, 2.4, 22, 1.5);
    stationLight.position.set(-2.2, 3.85, 0);
    station.add(stationLight);
    lanternLights.push(stationLight);

    group.add(station);

    boxColliders.push(
      {
        id: 'gas-kiosk-col',
        minX: gx + 3.15,
        maxX: gx + 7.85,
        minZ: gz - 2.75,
        maxZ: gz + 2.75,
        minY: gy - 0.5,
        maxY: gy + 4.0,
        kind: 'building',
      },
      {
        id: 'gas-island-n',
        minX: gx - 3.3,
        maxX: gx - 1.1,
        minZ: gz - 2.8,
        maxZ: gz - 1.4,
        minY: gy - 0.5,
        maxY: gy + 2.4,
        kind: 'wall',
      },
      {
        id: 'gas-island-s',
        minX: gx - 3.3,
        maxX: gx - 1.1,
        minZ: gz + 1.4,
        maxZ: gz + 2.8,
        minY: gy - 0.5,
        maxY: gy + 2.4,
        kind: 'wall',
      },
    );

    const pumpEntity: InteractableEntity = {
      id: 'gas-station-pump',
      kind: 'gas_pump',
      labelEn: 'Refuel & Service Vehicle',
      labelAr: 'تزويد الوقود وصيانة المركبة',
      x: gx - 0.5,
      y: gy,
      z: gz,
      radius: 4.8,
      active: false,
      onInteract: () => {
        pumpEntity.active = !pumpEntity.active;
      },
    };
    interactables.push(pumpEntity);

    const kioskDoorEntity: InteractableEntity = {
      id: 'door-gas-kiosk',
      kind: 'door',
      labelEn: 'Open Station Shop Door',
      labelAr: 'فحص باب متجر المحطة',
      x: gx + 2.5,
      y: gy,
      z: gz + 1.75,
      radius: 2.6,
      active: false,
      onInteract: () => {
        kioskDoorEntity.active = !kioskDoorEntity.active;
      },
    };
    interactables.push(kioskDoorEntity);
  }

  // 9. Horizon Rural Farm (مزرعة الأفق الريفية) centered around (-54, 108)
  {
    const fx = -54;
    const fz = 108;

    // 9a. Timber Farmhouse + Porch Door
    addCabin('farm-house', -58, 103, 0.35, 1.0, false);
    addDoorInteractable('door-farmhouse', -58, 103, 0.35, 1.0, 'فتح باب بيت المزرعة', 'Open Farmhouse Door');

    // 9b. Red Wooden Barn at (-49, 113)
    const bx = -49;
    const bz = 113;
    const by = groundHeightAt(bx, bz);
    const barnMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.75 });
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.92 });
    const cropMat = new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.85 });
    disposables.push(barnMat, hayMat, cropMat);

    const barn = new THREE.Group();
    barn.position.set(bx, by, bz);
    barn.rotation.y = -0.25;

    const bFound = new THREE.Mesh(track(new THREE.BoxGeometry(7.6, 0.4, 6.2)), stoneMat);
    bFound.position.y = 0.2;
    bFound.receiveShadow = true;
    barn.add(bFound);

    const bWalls = new THREE.Mesh(track(new THREE.BoxGeometry(7.1, 3.6, 5.7)), barnMat);
    bWalls.position.y = 2.0;
    bWalls.castShadow = true;
    bWalls.receiveShadow = true;
    barn.add(bWalls);

    const bRoofShape = new THREE.Shape();
    bRoofShape.moveTo(-4.0, 0);
    bRoofShape.lineTo(0, 2.2);
    bRoofShape.lineTo(4.0, 0);
    bRoofShape.closePath();
    const bRoofGeo = track(
      new THREE.ExtrudeGeometry(bRoofShape, {
        depth: 6.3,
        bevelEnabled: false,
      }),
    );
    bRoofGeo.translate(0, 0, -3.15);
    const bRoof = new THREE.Mesh(bRoofGeo, roofMat);
    bRoof.position.y = 3.75;
    bRoof.castShadow = true;
    barn.add(bRoof);

    const barnDoor = new THREE.Mesh(track(new THREE.BoxGeometry(2.4, 2.5, 0.16)), woodMat);
    barnDoor.position.set(0, 1.45, 2.9);
    barn.add(barnDoor);

    const bLight = new THREE.PointLight(0xffb86b, 1.5, 14, 1.8);
    bLight.position.set(0, 3.3, 3.4);
    barn.add(bLight);
    lanternLights.push(bLight);

    group.add(barn);
    boxColliders.push({
      id: 'farm-barn-col',
      minX: bx - 3.9,
      maxX: bx + 3.9,
      minZ: bz - 3.3,
      maxZ: bz + 3.3,
      minY: by - 0.5,
      maxY: by + 6.2,
      kind: 'building',
    });

    // 9c. Rotating Wooden Windmill Tower at (-61, 114)
    const wx = -61;
    const wz = 114;
    const wy = groundHeightAt(wx, wz);
    const windmill = new THREE.Group();
    windmill.position.set(wx, wy, wz);

    const towerBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.95, 1.65, 7.6, 6)), plasterMat);
    towerBody.position.y = 3.8;
    towerBody.castShadow = true;
    windmill.add(towerBody);

    const cap = new THREE.Mesh(track(new THREE.ConeGeometry(1.25, 1.4, 6)), roofMat);
    cap.position.y = 8.2;
    cap.castShadow = true;
    windmill.add(cap);

    const rotor = new THREE.Group();
    rotor.position.set(0, 6.9, 1.25);
    const hub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 0.45, 8)), metalMat);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);

    for (let i = 0; i < 4; i++) {
      const bladePivot = new THREE.Group();
      bladePivot.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 3.1, 0.08)), woodMat);
      spar.position.y = 1.6;
      bladePivot.add(spar);
      const sail = new THREE.Mesh(track(new THREE.BoxGeometry(0.68, 2.3, 0.04)), plasterMat);
      sail.position.set(0.28, 1.9, 0.02);
      bladePivot.add(sail);
      rotor.add(bladePivot);
    }
    windmill.add(rotor);
    windmillRotors.push(rotor);
    group.add(windmill);

    circleColliders.push({
      id: 'farm-windmill-col',
      x: wx,
      z: wz,
      radius: 1.85,
      minY: wy - 0.5,
      maxY: wy + 9.0,
      kind: 'prop',
    });

    // 9d. Crop Rows, Hay Bales & Paddock Fences in Rural Meadow
    for (let row = 0; row < 4; row++) {
      const rz = 116 + row * 2.2;
      const rx = -58.5;
      const ry = groundHeightAt(rx, rz);
      const mound = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 0.25, 0.95)), woodMat);
      mound.position.set(rx, ry + 0.1, rz);
      mound.receiveShadow = true;
      group.add(mound);

      for (let c = -3; c <= 3; c++) {
        const cx = rx + c * 1.0;
        const cy = groundHeightAt(cx, rz);
        const sprout = new THREE.Mesh(track(new THREE.ConeGeometry(0.32, 0.65, 5)), cropMat);
        sprout.position.set(cx, cy + 0.45, rz);
        group.add(sprout);
      }
    }

    for (const [hx, hz, rot] of [
      [-45.5, 118.5, 0.3],
      [-43.8, 119.2, 1.1],
      [-53.2, 101.2, 0.6],
    ] as Array<[number, number, number]>) {
      const hy = groundHeightAt(hx, hz);
      const bale = new THREE.Mesh(track(new THREE.CylinderGeometry(0.62, 0.62, 1.15, 8)), hayMat);
      bale.rotation.z = Math.PI / 2;
      bale.rotation.y = rot;
      bale.position.set(hx, hy + 0.58, hz);
      bale.castShadow = true;
      group.add(bale);
      circleColliders.push({
        id: `hay-${hx}-${hz}`,
        x: hx,
        z: hz,
        radius: 0.78,
        minY: hy - 0.2,
        maxY: hy + 1.3,
        kind: 'prop',
      });
    }

    // Perimeter wooden fence posts along north & east edge of the farm
    const fencePosts: Array<[number, number]> = [
      [-64, 98],
      [-59, 98],
      [-54, 98],
      [-43, 108],
      [-43, 114],
      [-43, 120],
    ];
    for (const [px, pz] of fencePosts) {
      const py = groundHeightAt(px, pz);
      const post = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 1.15, 0.22)), woodMat);
      post.position.set(px, py + 0.55, pz);
      post.castShadow = true;
      group.add(post);
    }

    // Farm directional signpost
    addRoadSign(
      'sign-farm-gate',
      fx + 8,
      fz - 4,
      -0.6,
      'إشارة: مزرعة الأفق الريفية',
      'Sign: Horizon Rural Farm',
    );
  }

  // 10. Three Hidden Exploration Sites (مواقع استكشاف مخفية)
  for (const site of WORLD_HIDDEN_SITES) {
    const sy = groundHeightAt(site.x, site.z);
    const shrine = new THREE.Group();
    shrine.position.set(site.x, sy, site.z);

    const basePad = new THREE.Mesh(track(new THREE.CylinderGeometry(2.3, 2.8, 0.45, 7)), stoneMat);
    basePad.position.y = 0.22;
    basePad.receiveShadow = true;
    shrine.add(basePad);

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + 0.4;
      const pillarH = 2.2 + (i % 2) * 0.7;
      const pillar = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, pillarH, 0.55)), stoneMat);
      pillar.position.set(Math.cos(ang) * 1.65, pillarH * 0.5 + 0.2, Math.sin(ang) * 1.65);
      pillar.rotation.y = ang;
      pillar.castShadow = true;
      shrine.add(pillar);
    }

    const altar = new THREE.Mesh(track(new THREE.CylinderGeometry(0.58, 0.75, 1.05, 6)), stoneMat);
    altar.position.y = 0.75;
    altar.castShadow = true;
    shrine.add(altar);

    const relicMat = new THREE.MeshStandardMaterial({
      color: 0xa855f7,
      emissive: 0x9333ea,
      emissiveIntensity: 1.7,
      roughness: 0.2,
      metalness: 0.35,
    });
    disposables.push(relicMat);
    hiddenRelicMats.set(site.id, relicMat);

    const relic = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.45, 0)), relicMat);
    relic.position.y = 1.95;
    shrine.add(relic);
    fireMeshes.push(relic);

    const rLight = new THREE.PointLight(0xc084fc, 1.7, 14, 1.6);
    rLight.position.y = 2.1;
    shrine.add(rLight);
    lanternLights.push(rLight);

    group.add(shrine);

    circleColliders.push({
      id: `${site.id}-col`,
      x: site.x,
      z: site.z,
      radius: 1.0,
      minY: sy - 0.5,
      maxY: sy + 2.5,
      kind: 'prop',
    });

    interactables.push({
      id: site.id,
      kind: 'discovery',
      labelEn: `Inspect ${site.nameEn}`,
      labelAr: `فحص ${site.nameAr}`,
      x: site.x,
      y: sy,
      z: site.z,
      radius: 4.0,
      active: false,
    });
  }

  // Spatial static mesh batching (80m cells) to cut ~220 individual building draw calls to ~35
  group.updateMatrixWorld(true);
  const _wPos = new THREE.Vector3();
  for (const l of lanternLights) {
    l.getWorldPosition(_wPos);
    l.userData.wx = _wPos.x;
    l.userData.wz = _wPos.z;
    l.userData.baseIntensity = l.intensity || 1.8;
  }

  const fireSet = new Set<THREE.Object3D>(fireMeshes);
  const rotorSet = new Set<THREE.Object3D>(windmillRotors);
  const relicMatSet = new Set<THREE.Material>(hiddenRelicMats.values());

  interface BatchBucket {
    mat: THREE.Material;
    geos: THREE.BufferGeometry[];
    meshes: THREE.Mesh[];
    castShadow: boolean;
    receiveShadow: boolean;
  }
  const buckets = new Map<string, BatchBucket>();

  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) return;
    if (fireSet.has(mesh)) return;
    if (Array.isArray(mesh.material) || !mesh.material) return;
    if (relicMatSet.has(mesh.material)) return;
    // Skip anything inside an animated windmill rotor
    let cur: THREE.Object3D | null = mesh;
    while (cur) {
      if (rotorSet.has(cur)) return;
      cur = cur.parent;
    }

    const posAttr = mesh.geometry.attributes.position;
    if (!posAttr || !mesh.geometry.attributes.uv || !mesh.geometry.attributes.normal) return;

    mesh.getWorldPosition(_wPos);
    const cellX = Math.round(_wPos.x / 80);
    const cellZ = Math.round(_wPos.z / 80);
    const key = `${cellX},${cellZ}:${mesh.material.uuid}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat: mesh.material,
        geos: [],
        meshes: [],
        castShadow: false,
        receiveShadow: false,
      };
      buckets.set(key, bucket);
    }

    let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    // Ensure consistent attributes for merging (keep only position, normal, uv)
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }
    g.applyMatrix4(mesh.matrixWorld);
    bucket.geos.push(g);
    bucket.meshes.push(mesh);
    if (mesh.castShadow) bucket.castShadow = true;
    if (mesh.receiveShadow) bucket.receiveShadow = true;
  });

  const shadowMeshes: THREE.Mesh[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.geos.length < 2) {
      for (const g of bucket.geos) g.dispose();
      if (bucket.meshes[0]?.castShadow) shadowMeshes.push(bucket.meshes[0]);
      continue;
    }
    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;
    disposables.push(merged);
    const mergedMesh = new THREE.Mesh(merged, bucket.mat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    if (bucket.castShadow) shadowMeshes.push(mergedMesh);
    group.add(mergedMesh);
    for (const orig of bucket.meshes) {
      orig.parent?.remove(orig);
    }
  }

  return {
    group,
    boxColliders,
    circleColliders,
    interactables,
    lanternLights,
    fireMeshes,
    windmillRotors,
    hiddenRelicMats,
    setShadowsEnabled: (enabled: boolean) => {
      for (let i = 0; i < shadowMeshes.length; i++) {
        shadowMeshes[i].castShadow = enabled;
      }
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
