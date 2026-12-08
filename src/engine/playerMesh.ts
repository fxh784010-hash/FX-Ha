import * as THREE from 'three';
import type { PlayerPhysicsState } from './physics';

export interface PlayerWeaponPose {
  armed: boolean;
  aimHoldTimer: number;
  fireAnimTimer: number;
  isReloading: boolean;
  reloadProgress: number;
}

export interface PlayerMeshRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  setVisible: (visible: boolean) => void;
  updateAnimation: (
    state: PlayerPhysicsState,
    dt: number,
    elapsed: number,
    weaponPose?: PlayerWeaponPose,
  ) => void;
  dispose: () => void;
}

export function createPlayerMesh(contactShadowTex: THREE.CanvasTexture): PlayerMeshRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({
    color: 0xd96b27,
    roughness: 0.62,
    metalness: 0.08,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.5,
    metalness: 0.25,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    roughness: 0.85,
    metalness: 0.0,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x263140,
    roughness: 0.82,
    metalness: 0.05,
  });
  const packMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d3b,
    roughness: 0.78,
    metalness: 0.05,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xe4b898,
    roughness: 0.56,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x241d18,
    roughness: 0.85,
    metalness: 0.0,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.85,
    metalness: 0.12,
  });

  const geos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geos.push(g);
    return g;
  };

  // 1. Contact shadow disc directly on terrain
  const shadowGeo = track(new THREE.CircleGeometry(0.68, 18));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  // Upper body group (for natural forward lean during sprint)
  const upperPivot = new THREE.Group();
  upperPivot.position.y = 0.78;
  bodyPivot.add(upperPivot);

  // 2. Sculpted Waist Belt + Jacket Torso + Chest Straps
  const belt = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.1, 0.28)), trimMat);
  belt.position.y = 0.04;
  upperPivot.add(belt);

  const torso = new THREE.Mesh(track(new THREE.BoxGeometry(0.5, 0.56, 0.3)), jacketMat);
  torso.position.y = 0.34;
  torso.castShadow = true;
  upperPivot.add(torso);

  for (const sx of [-0.14, 0.14]) {
    const strap = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.54, 0.32)), trimMat);
    strap.position.set(sx, 0.34, 0);
    upperPivot.add(strap);
  }

  // Collar / Neck Scarf
  const scarf = new THREE.Mesh(track(new THREE.CylinderGeometry(0.16, 0.19, 0.12, 10)), scarfMat);
  scarf.position.y = 0.65;
  upperPivot.add(scarf);

  // 3. Detailed Expedition Backpack + Top Flap + Sleeping Roll
  const pack = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 0.48, 0.2)), packMat);
  pack.position.set(0, 0.34, -0.24);
  pack.castShadow = true;
  upperPivot.add(pack);

  const packFlap = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.12, 0.22)), trimMat);
  packFlap.position.set(0, 0.55, -0.24);
  upperPivot.add(packFlap);

  const bedroll = new THREE.Mesh(track(new THREE.CylinderGeometry(0.085, 0.085, 0.42, 10)), scarfMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.66, -0.24);
  upperPivot.add(bedroll);

  // 4. Head, Hair/Cap, Brim, Eyes & Brow Details
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.84;
  upperPivot.add(headGroup);

  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.195, 16, 14)), skinMat);
  head.castShadow = true;
  headGroup.add(head);

  const cap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.208, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    trimMat,
  );
  cap.rotation.x = -0.18;
  headGroup.add(cap);

  const capBrim = new THREE.Mesh(track(new THREE.BoxGeometry(0.24, 0.03, 0.14)), trimMat);
  capBrim.position.set(0, 0.06, 0.18);
  capBrim.rotation.x = 0.12;
  headGroup.add(capBrim);

  // Eyes & Hair sideburns
  for (const ex of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 6, 6)), hairMat);
    eye.position.set(ex, 0.01, 0.182);
    headGroup.add(eye);
  }

  // 5-6. Articulated Arms with Jacket Sleeve + Cuff + Hand
  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 0.54, 0);

    const sleeve = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.075, 0.34, 4, 8)), jacketMat);
    sleeve.position.y = -0.19;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const cuff = new THREE.Mesh(track(new THREE.CylinderGeometry(0.068, 0.065, 0.07, 8)), trimMat);
    cuff.position.y = -0.37;
    pivot.add(cuff);

    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.065, 8, 8)), skinMat);
    hand.position.y = -0.44;
    pivot.add(hand);

    upperPivot.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(1);
  const rightArm = makeArm(-1);

  // 7-8. Articulated Legs + Knee Pad + Expedition Boots
  const makeLeg = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0.76, 0);

    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.09, 0.42, 4, 8)), pantsMat);
    thigh.position.y = -0.28;
    thigh.castShadow = true;
    pivot.add(thigh);

    const kneePad = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.1, 0.06)), trimMat);
    kneePad.position.set(0, -0.32, 0.08);
    pivot.add(kneePad);

    const boot = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.17, 0.27)), bootMat);
    boot.position.set(0, -0.66, 0.04);
    boot.castShadow = true;
    pivot.add(boot);

    bodyPivot.add(pivot);
    return pivot;
  };
  const leftLeg = makeLeg(1);
  const rightLeg = makeLeg(-1);

  let squashY = 1;
  let squashXZ = 1;
  let leanAngle = 0;

  const setVisible = (visible: boolean) => {
    root.visible = visible;
  };

  const updateAnimation = (
    state: PlayerPhysicsState,
    dt: number,
    elapsed: number,
    weaponPose?: PlayerWeaponPose,
  ) => {
    root.position.set(state.x, state.y, state.z);
    bodyPivot.rotation.y = state.yaw;

    if (state.justJumped) {
      squashY = 1.18;
      squashXZ = 0.88;
    } else if (state.justLandedStrength > 0) {
      squashY = 1 - state.justLandedStrength * 0.24;
      squashXZ = 1 + state.justLandedStrength * 0.18;
    }
    squashY = THREE.MathUtils.damp(squashY, 1, 14, dt);
    squashXZ = THREE.MathUtils.damp(squashXZ, 1, 14, dt);
    bodyPivot.scale.set(squashXZ, squashY, squashXZ);

    const horizSpeed = Math.hypot(state.vx, state.vz);
    const isMoving = horizSpeed > 0.35;

    // Natural athletic forward torso lean when sprinting
    const targetLean = state.isSprinting && isMoving ? 0.18 : isMoving ? 0.06 : 0;
    leanAngle = THREE.MathUtils.damp(leanAngle, targetLean, 10, dt);
    upperPivot.rotation.x = leanAngle;

    let strideSwing = 0;
    let strideAmp = 0;
    let idleBreathe = 0;

    if (!state.isGrounded && !state.isInWater) {
      leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0.52, 10, dt);
      rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, -0.4, 10, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, -0.75, 10, dt);
      if (!weaponPose?.armed) {
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -0.75, 10, dt);
      }
      bodyPivot.position.y = THREE.MathUtils.damp(bodyPivot.position.y, 0, 12, dt);
    } else if (isMoving) {
      // Gait phase synced cleanly to actual distanceMoved so feet never skate
      const strideFreq = state.isSprinting ? 2.6 : 2.15;
      strideSwing = Math.sin(state.distanceMoved * strideFreq);
      strideAmp = THREE.MathUtils.clamp(horizSpeed / 7.5, 0.35, 1.08);
      leftLeg.rotation.x = strideSwing * 0.78 * strideAmp;
      rightLeg.rotation.x = -strideSwing * 0.78 * strideAmp;
      leftArm.rotation.x = -strideSwing * 0.68 * strideAmp;
      if (!weaponPose?.armed) {
        rightArm.rotation.x = strideSwing * 0.68 * strideAmp;
      }
      bodyPivot.position.y =
        Math.abs(Math.cos(state.distanceMoved * strideFreq)) * 0.085 * strideAmp;
    } else {
      idleBreathe = Math.sin(elapsed * 2.2) * 0.025;
      leftLeg.rotation.x = THREE.MathUtils.damp(leftLeg.rotation.x, 0, 12, dt);
      rightLeg.rotation.x = THREE.MathUtils.damp(rightLeg.rotation.x, 0, 12, dt);
      leftArm.rotation.x = THREE.MathUtils.damp(leftArm.rotation.x, idleBreathe, 10, dt);
      if (!weaponPose?.armed) {
        rightArm.rotation.x = THREE.MathUtils.damp(rightArm.rotation.x, -idleBreathe, 10, dt);
      }
      bodyPivot.position.y = idleBreathe * 0.4;
    }

    if (weaponPose?.armed) {
      let targetRightX = isMoving
        ? -0.42 + strideSwing * 0.24 * strideAmp
        : -0.38 - idleBreathe;
      let targetRightZ = 0;

      if (weaponPose.isReloading) {
        targetRightX = -0.58 - Math.sin(weaponPose.reloadProgress * Math.PI) * 0.48;
        targetRightZ = 0.26;
      } else if (weaponPose.aimHoldTimer > 0 || weaponPose.fireAnimTimer > 0) {
        targetRightX = -1.45 - weaponPose.fireAnimTimer * 2.2;
        targetRightZ = -0.08;
      }

      rightArm.rotation.x = THREE.MathUtils.damp(
        rightArm.rotation.x,
        targetRightX,
        weaponPose.fireAnimTimer > 0 ? 28 : 16,
        dt,
      );
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, targetRightZ, 16, dt);
    } else {
      rightArm.rotation.z = THREE.MathUtils.damp(rightArm.rotation.z, 0, 12, dt);
    }
  };

  return {
    root,
    bodyPivot,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    setVisible,
    updateAnimation,
    dispose: () => {
      geos.forEach((g) => g.dispose());
      jacketMat.dispose();
      trimMat.dispose();
      scarfMat.dispose();
      pantsMat.dispose();
      packMat.dispose();
      skinMat.dispose();
      hairMat.dispose();
      bootMat.dispose();
      shadowMat.dispose();
    },
  };
}
