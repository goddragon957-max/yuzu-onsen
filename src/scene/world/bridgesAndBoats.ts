import * as THREE from 'three';
import type { MoodPalette } from '@/scene/world/types';

export interface BridgesAndBoatsModule {
  update: (dt: number, elapsed: number) => void;
  applyMood: (palette: MoodPalette) => void;
  getTrainX: () => number;
  getTrainProximity: () => number;
}

export function createBridgesAndBoatsModule(
  scene: THREE.Scene
): BridgesAndBoatsModule {
  // ── 1. 한강 철교 (320m 스팬 강철 아치 트러스 교량, Z = -165) ──
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, 0, -165);

  const pierMat = new THREE.MeshStandardMaterial({
    color: 0x8b8982,
    roughness: 0.9,
  });
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x454a50,
    roughness: 0.78,
  });
  const steelArchMat = new THREE.MeshStandardMaterial({
    color: 0x829991,
    roughness: 0.52,
    metalness: 0.38,
  });
  const bridgeLampMat = new THREE.MeshBasicMaterial({
    color: 0xffdf96,
  });
  bridgeLampMat.toneMapped = false;

  const pierCount = 13;
  const pierSpacing = 28;
  const halfSpanIdx = (pierCount - 1) / 2;

  for (let p = 0; p < pierCount; p += 1) {
    const px = (p - halfSpanIdx) * pierSpacing;
    const pier = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 6.4, 7.6),
      pierMat
    );
    pier.position.set(px, 0.75, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    bridgeGroup.add(pier);

    // 교각 수면 물막이(Cutwater) 받침
    const baseCap = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 1.3, 9.2),
      pierMat
    );
    baseCap.position.set(px, -1.75, 0);
    bridgeGroup.add(baseCap);
  }

  const totalLen = (pierCount - 1) * pierSpacing + 18;
  const bridgeDeck = new THREE.Mesh(
    new THREE.BoxGeometry(totalLen, 1.3, 6.6),
    deckMat
  );
  bridgeDeck.position.set(0, 3.9, 0);
  bridgeDeck.castShadow = true;
  bridgeDeck.receiveShadow = true;
  bridgeGroup.add(bridgeDeck);

  // 아치 트러스 12연속 경간
  const bridgeLampMeshes: THREE.Mesh[] = [];
  for (let a = 0; a < pierCount - 1; a += 1) {
    const archCenterX = (a - halfSpanIdx + 0.5) * pierSpacing;
    const archGroup = new THREE.Group();
    archGroup.position.set(archCenterX, 4.5, 0);

    for (const zOffset of [-2.75, 2.75]) {
      // 메인 아치 리브
      const archRib = new THREE.Mesh(
        new THREE.TorusGeometry(14.3, 0.25, 8, 22, Math.PI * 0.52),
        steelArchMat
      );
      archRib.rotation.z = Math.PI * 0.24;
      archRib.position.set(0, -6.85, zOffset);
      archGroup.add(archRib);

      // 수직 행어 & 대각선 트러스 부재
      for (let t = -3; t <= 3; t += 1) {
        const colX = t * 3.55;
        const colH = Math.max(1.3, 6.0 - Math.abs(t) * 1.15);
        const col = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, colH, 0.22),
          steelArchMat
        );
        col.position.set(colX, colH / 2, zOffset);
        archGroup.add(col);
      }
    }

    // 상부 횡방향 브레이싱 빔
    const topCrossBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.28, 5.7),
      steelArchMat
    );
    topCrossBeam.position.set(0, 6.3, 0);
    archGroup.add(topCrossBeam);

    // 교량 야간 경관 가로등
    const lamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 6, 6),
      bridgeLampMat
    );
    lamp.position.set(0, 6.65, 2.8);
    archGroup.add(lamp);
    bridgeLampMeshes.push(lamp);

    bridgeGroup.add(archGroup);
  }
  scene.add(bridgeGroup);

  // ── 2. 실시간 운행 통근 전철 (코레일 1호선 스타일 4량 편성) ──
  const trainGroup = new THREE.Group();
  trainGroup.position.set(0, 4.95, -165);

  const trainBodyMat = new THREE.MeshStandardMaterial({
    color: 0xd9dfe6,
    metalness: 0.55,
    roughness: 0.34,
  });
  const trainStripeMat = new THREE.MeshStandardMaterial({
    color: 0x0b6ec4,
    roughness: 0.45,
  });
  const trainAccentStripeMat = new THREE.MeshStandardMaterial({
    color: 0xd93829,
    roughness: 0.48,
  });
  const trainWindowMat = new THREE.MeshBasicMaterial({
    color: 0xffe49c,
  });
  trainWindowMat.toneMapped = false;
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x333942,
    roughness: 0.7,
  });

  const carLength = 15.2;
  const carGap = 0.75;
  for (let c = 0; c < 4; c += 1) {
    const carGroup = new THREE.Group();
    carGroup.position.set((c - 1.5) * (carLength + carGap), 0, 0);

    const carBody = new THREE.Mesh(
      new THREE.BoxGeometry(carLength, 2.75, 2.55),
      trainBodyMat
    );
    carBody.position.y = 1.45;
    carGroup.add(carBody);

    // 블루 + 레드 이중 코레일 라인
    const blueStripe = new THREE.Mesh(
      new THREE.BoxGeometry(carLength + 0.03, 0.34, 2.59),
      trainStripeMat
    );
    blueStripe.position.y = 1.08;
    carGroup.add(blueStripe);

    const redStripe = new THREE.Mesh(
      new THREE.BoxGeometry(carLength + 0.03, 0.14, 2.59),
      trainAccentStripeMat
    );
    redStripe.position.y = 0.84;
    carGroup.add(redStripe);

    // 지붕 공조기 & 팬터그래프
    const acUnit = new THREE.Mesh(
      new THREE.BoxGeometry(6.8, 0.28, 1.5),
      darkMetalMat
    );
    acUnit.position.y = 2.95;
    carGroup.add(acUnit);

    // 따뜻한 실내 조명 창문 (8칸)
    for (let w = 0; w < 8; w += 1) {
      const wx = (w - 3.5) * 1.72;
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(1.18, 0.78, 2.62),
        trainWindowMat
      );
      win.position.set(wx, 1.72, 0);
      carGroup.add(win);
    }

    // 하부 대차(Bogie)
    for (const bx of [-4.6, 4.6]) {
      const bogie = new THREE.Mesh(
        new THREE.BoxGeometry(2.4, 0.42, 2.2),
        darkMetalMat
      );
      bogie.position.set(bx, 0.22, 0);
      carGroup.add(bogie);
    }

    trainGroup.add(carGroup);
  }

  // 전조등(화이트) + 후미등(레드)
  const frontX = 2.0 * (carLength + carGap) - 0.3;
  const rearX = -2.0 * (carLength + carGap) + 0.3;
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  headlightMat.toneMapped = false;
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });
  taillightMat.toneMapped = false;

  for (const lz of [-0.65, 0.65]) {
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      headlightMat
    );
    head.position.set(frontX, 1.25, lz);
    trainGroup.add(head);

    const tail = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 8, 8),
      taillightMat
    );
    tail.position.set(rearX, 1.25, lz);
    trainGroup.add(tail);
  }

  scene.add(trainGroup);

  // ── 3. 한강 2층 유람선 (Hangang Cruise Ferryboat, Z = -84) ──
  const boatGroup = new THREE.Group();
  boatGroup.position.set(-22, -2.15, -84);

  const hullMat = new THREE.MeshStandardMaterial({
    color: 0xfcfbf7,
    roughness: 0.62,
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0xb32626,
    roughness: 0.65,
  });
  const cabinMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.5,
  });
  const boatWinMat = new THREE.MeshBasicMaterial({
    color: 0xffe49e,
  });
  boatWinMat.toneMapped = false;
  const railingMat = new THREE.MeshStandardMaterial({
    color: 0x525a66,
    roughness: 0.42,
  });

  // 메인 선체 + 날렵한 뱃머리(Bow)
  const hull = new THREE.Mesh(new THREE.BoxGeometry(28, 2.5, 7.2), hullMat);
  hull.position.set(-1.5, 1.25, 0);
  boatGroup.add(hull);

  const bow = new THREE.Mesh(
    new THREE.ConeGeometry(5.1, 6.2, 4),
    hullMat
  );
  bow.rotation.z = -Math.PI / 2;
  bow.rotation.x = Math.PI / 4;
  bow.scale.set(0.5, 1.0, 1.0);
  bow.position.set(15.6, 1.25, 0);
  boatGroup.add(bow);

  const waterline = new THREE.Mesh(
    new THREE.BoxGeometry(28.2, 0.44, 7.28),
    stripeMat
  );
  waterline.position.set(-1.5, 0.48, 0);
  boatGroup.add(waterline);

  const lowerCabin = new THREE.Mesh(
    new THREE.BoxGeometry(22.5, 2.15, 5.7),
    cabinMat
  );
  lowerCabin.position.set(-2.0, 3.35, 0);
  boatGroup.add(lowerCabin);

  for (let w = 0; w < 9; w += 1) {
    const wx = -2.0 + (w - 4) * 2.3;
    const win = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.92, 5.76),
      boatWinMat
    );
    win.position.set(wx, 3.5, 0);
    boatGroup.add(win);
  }

  const upperDeckFloor = new THREE.Mesh(
    new THREE.BoxGeometry(21, 0.18, 5.5),
    hullMat
  );
  upperDeckFloor.position.set(-2.0, 4.52, 0);
  boatGroup.add(upperDeckFloor);

  const bridgeCabin = new THREE.Mesh(
    new THREE.BoxGeometry(4.8, 1.85, 4.2),
    cabinMat
  );
  bridgeCabin.position.set(5.6, 5.45, 0);
  boatGroup.add(bridgeCabin);

  const bridgeWin = new THREE.Mesh(
    new THREE.BoxGeometry(4.86, 0.78, 3.4),
    boatWinMat
  );
  bridgeWin.position.set(5.6, 5.75, 0);
  boatGroup.add(bridgeWin);

  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(13.2, 0.14, 4.7),
    new THREE.MeshStandardMaterial({ color: 0x3b4352, roughness: 0.78 })
  );
  canopy.position.set(-4.8, 6.2, 0);
  boatGroup.add(canopy);

  // 유람선 야간 갑판 스트링 조명 구슬
  const stringBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
  stringBulbMat.toneMapped = false;
  const boatStringLights: THREE.Mesh[] = [];
  for (let s = 0; s < 8; s += 1) {
    const sx = -10.5 + s * 2.2;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 6, 6),
      stringBulbMat
    );
    bulb.position.set(sx, 6.1, 2.45);
    boatGroup.add(bulb);
    boatStringLights.push(bulb);
  }

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8),
    railingMat
  );
  mast.position.set(5.0, 7.35, 0);
  boatGroup.add(mast);

  const portLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xff2222 })
  );
  portLight.position.set(5.8, 5.8, -2.25);
  boatGroup.add(portLight);

  const stbdLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x22ff44 })
  );
  stbdLight.position.set(5.8, 5.8, 2.25);
  boatGroup.add(stbdLight);

  // 유람선 후미 흰색 물보라 항적(Wake)
  const sternWake = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 5.2),
    new THREE.MeshBasicMaterial({
      color: 0xeef6fa,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  sternWake.rotation.x = -Math.PI / 2;
  sternWake.position.set(-24, 0.15, 0);
  boatGroup.add(sternWake);

  scene.add(boatGroup);

  let currentTrainX = -60;
  let currentTrainProximity = 0.5;
  let prevBoatX = -22;

  return {
    update: (_dt: number, elapsed: number) => {
      // 1. 통근 전철 운행 (주기적으로 철교 횡단)
      currentTrainX = ((elapsed * 19 + 110) % 420) - 210;
      trainGroup.position.x = currentTrainX;

      // 노들섬 정면(-135..+135)을 통과할 때 0..1 근접도 (수면 반사 + Web Audio 연동)
      const normDist = Math.abs(currentTrainX) / 145;
      currentTrainProximity = Math.max(0, Math.cos(Math.min(1, normDist) * Math.PI * 0.5));

      // 2. 한강 유람선 유유히 항해 & 방향 전환
      const nextBoatX = Math.sin(elapsed * 0.055) * 92;
      boatGroup.position.x = nextBoatX;
      boatGroup.position.y = -2.15 + Math.sin(elapsed * 1.5) * 0.04;
      boatGroup.rotation.z = Math.sin(elapsed * 1.15) * 0.018;
      boatGroup.rotation.y = nextBoatX >= prevBoatX ? 0 : Math.PI;
      prevBoatX = nextBoatX;
    },
    applyMood: (palette: MoodPalette) => {
      const showNightLights = palette.nightFactor > 0.25 || palette.sunsetFactor > 0.5;
      for (const lamp of bridgeLampMeshes) {
        lamp.visible = showNightLights;
      }
      for (const bulb of boatStringLights) {
        bulb.visible = showNightLights;
      }
      if (palette.nightFactor > 0.6) {
        trainWindowMat.color.setHex(0xffdf78);
        boatWinMat.color.setHex(0xffd970);
      } else if (palette.sunsetFactor > 0.5) {
        trainWindowMat.color.setHex(0xffe6a6);
        boatWinMat.color.setHex(0xffe8ad);
      } else {
        trainWindowMat.color.setHex(0xcce2f0);
        boatWinMat.color.setHex(0xd6ebf5);
      }
    },
    getTrainX: () => currentTrainX,
    getTrainProximity: () => currentTrainProximity,
  };
}
