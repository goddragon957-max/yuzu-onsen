import * as THREE from 'three';
import {
  makeGinghamTexture,
  makeLedBillboardTexture,
  makeWoodenSignTexture,
  TEX_AWNING_STRIPE,
  TEX_BAMBOO_FENCE,
  TEX_DARK_DECK,
  TEX_HINOKI_BENCH,
  TEX_ROCK_SURFACE,
  TEX_VERTICAL_WOOD,
  TEX_WOOD_FLOOR,
  tileTexture,
} from '@/scene/proceduralTextures';
import { buildHanokGiwaRoof, buildStoneLantern } from '@/scene/world/onsenPools';
import {
  rand,
  type MoodPalette,
  type OnsenCatRig,
} from '@/scene/world/types';

export interface NodeulParkModule {
  onsenCat: OnsenCatRig;
  pianoHitMesh: THREE.Mesh;
  pianoCandleLight: THREE.PointLight;
  update: (dt: number, elapsed: number) => void;
  applyMood: (palette: MoodPalette) => void;
}

interface CyclistEntry {
  group: THREE.Group;
  frontWheel: THREE.Mesh;
  rearWheel: THREE.Mesh;
  headLight: THREE.Mesh;
  tailLight: THREE.Mesh;
  direction: 1 | -1;
  speed: number;
  laneZ: number;
  startX: number;
}

function buildOnsenCat(): OnsenCatRig {
  const root = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({
    color: 0xe8862e,
    roughness: 0.9,
  });
  const creamMat = new THREE.MeshStandardMaterial({
    color: 0xf7ebd2,
    roughness: 0.9,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x3a2416 });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), furMat);
  body.scale.set(1, 1.1, 1.15);
  body.position.set(0, 0.16, -0.02);
  root.add(body);

  const chest = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 14, 10),
    creamMat
  );
  chest.scale.set(1, 1.15, 0.65);
  chest.position.set(0, 0.17, 0.09);
  root.add(chest);

  const head = new THREE.Group();
  head.position.set(0, 0.38, 0.04);
  root.add(head);

  const headSphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.135, 16, 12),
    furMat
  );
  headSphere.scale.set(1.12, 0.95, 1);
  head.add(headSphere);

  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), eyeMat);
  leftEye.position.set(-0.052, 0.018, 0.12);
  leftEye.scale.set(1, 1.2, 0.5);
  head.add(leftEye);

  const rightEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.02, 10, 8),
    eyeMat
  );
  rightEye.position.set(0.052, 0.018, 0.12);
  rightEye.scale.set(1, 1.2, 0.5);
  head.add(rightEye);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.095, 4), furMat);
    ear.position.set(side * 0.08, 0.12, 0);
    ear.rotation.set(0, Math.PI / 4, -side * 0.32);
    head.add(ear);
  }

  const tail = new THREE.Group();
  tail.position.set(0.04, 0.06, -0.15);
  const tailMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.028, 0.24, 8),
    furMat
  );
  tailMesh.rotation.x = Math.PI / 3;
  tailMesh.position.set(0, 0.06, -0.08);
  tail.add(tailMesh);
  root.add(tail);

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.6, 0.55),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitMesh.position.y = 0.25;
  hitMesh.userData = { kind: 'cat' };
  root.add(hitMesh);

  return {
    root,
    head,
    eyes: [leftEye, rightEye],
    tail,
    hitMesh,
    petTimer: -1,
  };
}

/**
 * 한강 피크닉 돗자리 위 시그니처 소품: 은박지 한강 즉석 라면 & 후라이드 치킨 박스 & 음료캔
 */
function buildHanRiverPicnicFoodProps(
  parent: THREE.Object3D,
  x: number,
  z: number,
  variant: number
): void {
  const propGroup = new THREE.Group();
  propGroup.position.set(x, 0.01, z);

  // 1. 한강 은박지 즉석 라면 그릇
  const foilMat = new THREE.MeshStandardMaterial({
    color: 0xd8dee6,
    metalness: 0.72,
    roughness: 0.28,
  });
  const brothMat = new THREE.MeshStandardMaterial({
    color: 0xc93b1a,
    roughness: 0.22,
  });
  const noodleMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf6b,
    roughness: 0.65,
  });
  const eggWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf5,
    roughness: 0.4,
  });
  const yolkMat = new THREE.MeshStandardMaterial({
    color: 0xffa600,
    roughness: 0.35,
  });
  const scallionMat = new THREE.MeshStandardMaterial({
    color: 0x3b8f29,
    roughness: 0.7,
  });
  const chopstickMat = new THREE.MeshStandardMaterial({
    color: 0xd8b888,
    roughness: 0.8,
  });

  const ramen = new THREE.Group();
  ramen.position.set(-0.28, 0, 0.18);

  const bowl = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.11, 0.11, 14),
    foilMat
  );
  bowl.position.y = 0.055;
  bowl.castShadow = true;
  ramen.add(bowl);

  const broth = new THREE.Mesh(
    new THREE.CircleGeometry(0.145, 14),
    brothMat
  );
  broth.rotation.x = -Math.PI / 2;
  broth.position.y = 0.098;
  ramen.add(broth);

  const noodles = new THREE.Mesh(
    new THREE.SphereGeometry(0.115, 10, 8),
    noodleMat
  );
  noodles.scale.set(1.0, 0.28, 1.0);
  noodles.position.y = 0.105;
  ramen.add(noodles);

  const eggWhite = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.055, 0.015, 10),
    eggWhiteMat
  );
  eggWhite.position.set(0.035, 0.125, -0.02);
  ramen.add(eggWhite);

  const eggYolk = new THREE.Mesh(
    new THREE.SphereGeometry(0.026, 8, 8),
    yolkMat
  );
  eggYolk.position.set(0.035, 0.135, -0.02);
  ramen.add(eggYolk);

  for (let s = 0; s < 5; s += 1) {
    const bit = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.012, 0.018),
      scallionMat
    );
    bit.position.set(
      Math.cos(s * 1.4) * 0.065,
      0.13,
      Math.sin(s * 1.4) * 0.065
    );
    ramen.add(bit);
  }

  // 나무젓가락 한 쌍
  for (const offset of [-0.012, 0.012]) {
    const stick = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.004, 0.34, 6),
      chopstickMat
    );
    stick.rotation.z = Math.PI / 2;
    stick.rotation.y = 0.28 + offset * 4;
    stick.position.set(0.06, 0.125, 0.09 + offset);
    ramen.add(stick);
  }
  propGroup.add(ramen);

  // 2. 한강 후라이드 치킨 박스 & 황금 닭다리/치킨 조각 + 치킨무
  const chickenBox = new THREE.Group();
  chickenBox.position.set(0.28, 0, -0.14);
  chickenBox.rotation.y = 0.35 + variant * 0.4;

  const boxMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xf6eedf : 0xffe4b5,
    roughness: 0.85,
  });
  const boxLidMat = new THREE.MeshStandardMaterial({
    color: variant % 2 === 0 ? 0xc93b2b : 0xe07a24,
    roughness: 0.75,
  });
  const friedMat = new THREE.MeshStandardMaterial({
    color: 0xc97b28,
    roughness: 0.78,
  });

  const cBase = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.11, 0.26), boxMat);
  cBase.position.y = 0.055;
  cBase.castShadow = true;
  chickenBox.add(cBase);

  const openLid = new THREE.Mesh(
    new THREE.BoxGeometry(0.36, 0.015, 0.24),
    boxLidMat
  );
  openLid.position.set(0, 0.2, -0.17);
  openLid.rotation.x = -1.15;
  chickenBox.add(openLid);

  for (let p = 0; p < 6; p += 1) {
    const piece = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.055, 0),
      friedMat
    );
    piece.scale.set(1.25, 0.8, 0.9);
    piece.position.set(
      ((p % 3) - 1) * 0.09,
      0.115 + (p >= 3 ? 0.03 : 0),
      (Math.floor(p / 3) - 0.5) * 0.09
    );
    chickenBox.add(piece);
  }

  // 하얀 치킨무 컵
  const radishCup = new THREE.Mesh(
    new THREE.BoxGeometry(0.095, 0.06, 0.095),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  radishCup.position.set(-0.26, 0.03, -0.06);
  chickenBox.add(radishCup);

  propGroup.add(chickenBox);

  // 3. 피크닉 음료 캔 2개 & 바구니
  const canColors = [0x2ea043, 0x3b82f6, 0xef4444];
  for (let c = 0; c < 2; c += 1) {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.12, 10),
      new THREE.MeshStandardMaterial({
        color: canColors[(variant + c) % canColors.length],
        metalness: 0.45,
        roughness: 0.35,
      })
    );
    can.position.set(-0.02 + c * 0.11, 0.06, -0.32);
    propGroup.add(can);
  }

  const basket = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.26, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xb5824e, roughness: 0.86 })
  );
  basket.position.set(0.65, 0.13, 0.45);
  basket.castShadow = true;
  propGroup.add(basket);

  parent.add(propGroup);
}

/**
 * 한강 강변 자전거 도로를 달리는 저폴리 자전거 라이더 생성
 */
function buildCyclist(
  jacketHex: number,
  bikeHex: number,
  helmetHex: number
): Omit<CyclistEntry, 'direction' | 'speed' | 'laneZ' | 'startX'> {
  const group = new THREE.Group();

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.85,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: bikeHex,
    roughness: 0.38,
    metalness: 0.45,
  });
  const jacketMat = new THREE.MeshStandardMaterial({
    color: jacketHex,
    roughness: 0.72,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x2e3642,
    roughness: 0.82,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xf1c7a4,
    roughness: 0.7,
  });
  const helmetMat = new THREE.MeshStandardMaterial({
    color: helmetHex,
    roughness: 0.35,
  });

  // 바퀴 2개 (토러스 + 스포크 크로스바)
  const wheelGeo = new THREE.TorusGeometry(0.32, 0.038, 8, 16);
  const spokeMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2 });

  function makeWheel(xPos: number): THREE.Mesh {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(xPos, 0.34, 0);
    wheel.castShadow = true;
    for (let s = 0; s < 3; s += 1) {
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.015, 0.015),
        spokeMat
      );
      spoke.rotation.z = (s * Math.PI) / 3;
      wheel.add(spoke);
    }
    return wheel;
  }

  const rearWheel = makeWheel(-0.56);
  const frontWheel = makeWheel(0.56);
  group.add(rearWheel, frontWheel);

  // 자전거 프레임 & 핸들바
  const topTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.88, 6),
    frameMat
  );
  topTube.rotation.z = Math.PI / 2 - 0.14;
  topTube.position.set(0.02, 0.72, 0);
  group.add(topTube);

  const downTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.78, 6),
    frameMat
  );
  downTube.rotation.z = -0.68;
  downTube.position.set(0.18, 0.56, 0);
  group.add(downTube);

  const seatPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.024, 0.024, 0.58, 6),
    frameMat
  );
  seatPost.rotation.z = 0.24;
  seatPost.position.set(-0.22, 0.62, 0);
  group.add(seatPost);

  const handleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.022, 0.54, 6),
    tireMat
  );
  handleBar.rotation.x = Math.PI / 2;
  handleBar.position.set(0.45, 0.92, 0);
  group.add(handleBar);

  // 전조등(화이트) & 후미등(레드)
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff8d6 });
  headLightMat.toneMapped = false;
  const headLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.045, 6, 6),
    headLightMat
  );
  headLight.position.set(0.55, 0.88, 0);
  group.add(headLight);

  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0xff2828 });
  tailLightMat.toneMapped = false;
  const tailLight = new THREE.Mesh(
    new THREE.SphereGeometry(0.042, 6, 6),
    tailLightMat
  );
  tailLight.position.set(-0.48, 0.8, 0);
  group.add(tailLight);

  // 라이더 상체(약간 앞으로 숙인 스포티 자세) + 헬멧
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.52, 0.34),
    jacketMat
  );
  torso.position.set(-0.08, 1.18, 0);
  torso.rotation.z = -0.45;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skinMat);
  head.position.set(0.12, 1.52, 0);
  group.add(head);

  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.155, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetMat
  );
  helmet.position.set(0.11, 1.54, 0);
  group.add(helmet);

  for (const side of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.044, 0.54, 6),
      pantsMat
    );
    leg.position.set(-0.14 + side * 0.3, 0.72, side);
    leg.rotation.z = side > 0 ? 0.35 : -0.25;
    group.add(leg);

    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.032, 0.48, 6),
      jacketMat
    );
    arm.position.set(0.22, 1.12, side * 1.15);
    arm.rotation.z = 0.85;
    group.add(arm);
  }

  return { group, frontWheel, rearWheel, headLight, tailLight };
}

export function createNodeulParkModule(
  scene: THREE.Scene,
  walkableMeshes: THREE.Mesh[],
  lanternLights: THREE.PointLight[],
  treeFoliageMeshes: THREE.Mesh[],
  campfireFlames: THREE.Mesh[]
): NodeulParkModule {
  // ── 1. 북쪽 한강 전망 누각(전통 한옥 곡선 기와 지붕) & 고요 매점 & 치즈 고양이 ──
  const pavilion = new THREE.Group();
  pavilion.position.set(0, 0, -9.2);

  const deckMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_WOOD_FLOOR, 5, 2),
    roughness: 0.84,
  });
  const pillarMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_VERTICAL_WOOD, 1, 2),
    roughness: 0.78,
  });

  // 툇마루 목조 데크
  const verandaDeck = new THREE.Mesh(
    new THREE.BoxGeometry(13.2, 0.38, 3.2),
    deckMat
  );
  verandaDeck.position.set(0, 0.19, 1.1);
  verandaDeck.receiveShadow = true;
  pavilion.add(verandaDeck);
  walkableMeshes.push(verandaDeck);

  // 시야가 시원하게 트인 낮은 원목 난간
  const balustrade = new THREE.Mesh(
    new THREE.BoxGeometry(12.6, 0.72, 0.14),
    pillarMat
  );
  balustrade.position.set(0, 0.54, -0.35);
  balustrade.castShadow = true;
  balustrade.receiveShadow = true;
  pavilion.add(balustrade);

  // 슬림 원목 기둥 6쌍
  for (const px of [-5.8, -3.5, -1.2, 1.2, 3.5, 5.8]) {
    const colFront = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.125, 3.38, 12),
      pillarMat
    );
    colFront.position.set(px, 1.89, 0.92);
    colFront.castShadow = true;
    pavilion.add(colFront);

    const colBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115, 0.125, 3.38, 12),
      pillarMat
    );
    colBack.position.set(px, 1.89, -0.35);
    colBack.castShadow = true;
    pavilion.add(colBack);
  }

  // 전통 한옥 팔작 곡선 기와 지붕 (처마 귀솟음 + 기왓골 + 용마루)
  const pavilionHanokRoof = buildHanokGiwaRoof(14.8, 4.6, 1.65, 0.62);
  pavilionHanokRoof.position.set(0, 3.55, 0.28);
  pavilion.add(pavilionHanokRoof);

  // 처마 아래 따뜻한 전통 초롱등 4개
  const eaveLanternMat = new THREE.MeshBasicMaterial({ color: 0xffd78c });
  eaveLanternMat.toneMapped = false;
  for (const lx of [-4.65, -2.35, 2.35, 4.65]) {
    const chong = new THREE.Group();
    chong.position.set(lx, 3.22, 1.38);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.01, 0.34, 4),
      pillarMat
    );
    cord.position.y = 0.18;
    chong.add(cord);

    const lanternBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.26, 8),
      eaveLanternMat
    );
    chong.add(lanternBody);

    const topCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.04, 8),
      pillarMat
    );
    topCap.position.y = 0.14;
    chong.add(topCap);

    const botCap = topCap.clone();
    botCap.position.y = -0.14;
    chong.add(botCap);

    pavilion.add(chong);
  }

  // 정면 대현판 (지붕 처마 아래 깔끔하게 배치)
  const mainSign = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.8),
    new THREE.MeshStandardMaterial({
      map: makeWoodenSignTexture('유자 노천탕', '수온 41.2°C · 노들섬 한강 쉼터'),
      roughness: 0.65,
    })
  );
  mainSign.position.set(0, 3.3, 2.15);
  pavilion.add(mainSign);

  // 온천 매점 가판대
  const cafeGroup = new THREE.Group();
  cafeGroup.position.set(2.35, 0.38, 1.45);

  const counterBody = new THREE.Mesh(
    new THREE.BoxGeometry(2.4, 0.72, 0.58),
    new THREE.MeshStandardMaterial({ color: 0xf4ebd9, roughness: 0.8 })
  );
  counterBody.position.y = 0.36;
  cafeGroup.add(counterBody);

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(2.56, 0.06, 0.68),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_HINOKI_BENCH, 2, 1),
      roughness: 0.6,
    })
  );
  counterTop.position.y = 0.75;
  cafeGroup.add(counterTop);

  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 0.9),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_AWNING_STRIPE, 5, 1),
      roughness: 0.9,
      side: THREE.DoubleSide,
    })
  );
  awning.position.set(0, 1.95, 0.15);
  awning.rotation.x = -Math.PI / 2.8;
  cafeGroup.add(awning);

  const basket = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.14, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: 0xb98b56, roughness: 0.95 })
  );
  basket.position.set(-0.75, 0.84, 0);
  cafeGroup.add(basket);

  for (const [dx, col] of [
    [-0.2, 0xf1e6c8],
    [0.25, 0xffd166],
    [0.68, 0xc08a4a],
  ] as const) {
    const jar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 0.28, 16),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.3 })
    );
    jar.position.set(dx, 0.92, 0);
    cafeGroup.add(jar);
  }
  pavilion.add(cafeGroup);
  scene.add(pavilion);

  // 치즈태비 온천 고양이
  const onsenCat = buildOnsenCat();
  onsenCat.root.position.set(-2.3, 0.38, -7.2);
  onsenCat.root.rotation.y = 0.35;
  scene.add(onsenCat.root);

  // ── 2. 서남쪽 숲속 외기욕 리클라이너 & 모닥불 족욕탕 (x = -10.2, z = 3.2) ──
  const wcx = -10.2;
  const wcz = 3.2;
  const darkDeckMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_DARK_DECK, 3, 3),
    roughness: 0.88,
  });
  const benchMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_HINOKI_BENCH, 2, 1),
    roughness: 0.75,
  });

  const restDeck = new THREE.Mesh(
    new THREE.BoxGeometry(5.2, 0.18, 5.2),
    darkDeckMat
  );
  restDeck.position.set(wcx, 0.08, wcz);
  restDeck.receiveShadow = true;
  scene.add(restDeck);

  const fireRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.14, 10, 20),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_ROCK_SURFACE, 2, 1),
      roughness: 0.95,
    })
  );
  fireRing.rotation.x = Math.PI / 2;
  fireRing.position.set(wcx, 0.22, wcz);
  scene.add(fireRing);

  const logMat = new THREE.MeshStandardMaterial({
    color: 0x4a2e1b,
    roughness: 0.95,
  });
  for (let i = 0; i < 4; i += 1) {
    const log = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.85, 8),
      logMat
    );
    log.position.set(wcx, 0.26, wcz);
    log.rotation.z = Math.PI / 2.3;
    log.rotation.y = (i / 4) * Math.PI;
    scene.add(log);
  }

  const flameColors = [0xff5400, 0xff9e00, 0xffd166];
  for (let i = 0; i < 3; i += 1) {
    const flameMat = new THREE.MeshBasicMaterial({ color: flameColors[i] });
    flameMat.toneMapped = false;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.24 - i * 0.05, 0.65 + i * 0.12, 10),
      flameMat
    );
    flame.position.set(
      wcx + (i - 1) * 0.06,
      0.52 + i * 0.06,
      wcz + (i % 2 === 0 ? 0.04 : -0.04)
    );
    campfireFlames.push(flame);
    scene.add(flame);
  }

  const reclinerCoords: ReadonlyArray<[number, number, number]> = [
    [wcx - 1.5, wcz - 1.3, Math.PI / 4],
    [wcx + 1.5, wcz - 1.3, -Math.PI / 4],
    [wcx + 1.5, wcz + 1.3, (-3 * Math.PI) / 4],
    [wcx - 1.5, wcz + 1.3, (3 * Math.PI) / 4],
  ];
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0xe9dfd0,
    roughness: 0.95,
  });
  for (const [rx, rz, ry] of reclinerCoords) {
    const chairGroup = new THREE.Group();
    chairGroup.position.set(rx, 0.17, rz);
    chairGroup.rotation.y = ry;

    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 1.45), benchMat);
    bed.rotation.x = 0.32;
    bed.position.y = 0.42;
    chairGroup.add(bed);

    const pillow = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 0.05, 0.36),
      cushionMat
    );
    pillow.rotation.x = 0.32;
    pillow.position.set(0, 0.58, -0.42);
    chairGroup.add(pillow);

    scene.add(chairGroup);
  }

  const restSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.46),
    new THREE.MeshStandardMaterial({
      map: makeWoodenSignTexture('외기욕 · 모닥불', '숲속 리클라이너 쉼터'),
      roughness: 0.7,
    })
  );
  restSign.position.set(wcx, 1.85, wcz - 2.55);
  scene.add(restSign);

  // ── 3. 노들섬 한강 수변 잔디밭 + 강변 자전거 도로 + 제방 + 볼라드 ──
  const parkGroup = new THREE.Group();

  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0xa4b982,
    roughness: 0.96,
  });
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(88, 30), lawnMat);
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.set(0, -0.04, 0.5);
  lawn.receiveShadow = true;
  parkGroup.add(lawn);
  walkableMeshes.push(lawn);

  // 한강 강변 테라코타 자전거 도로 (Z = -11.4, 폭 2.2m) + 흰색 점선 중앙선
  const bikePathMat = new THREE.MeshStandardMaterial({
    color: 0x9b5a4d,
    roughness: 0.88,
  });
  const bikePath = new THREE.Mesh(
    new THREE.PlaneGeometry(86, 2.2),
    bikePathMat
  );
  bikePath.rotation.x = -Math.PI / 2;
  bikePath.position.set(0, -0.025, -11.4);
  bikePath.receiveShadow = true;
  parkGroup.add(bikePath);

  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf4f1e8 });
  for (let dx = -38; dx <= 38; dx += 3.2) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.08), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(dx, -0.02, -11.4);
    parkGroup.add(dash);
  }

  // 계단식 화강암 수변 제방 (Z = -13.2 .. -16.0)
  const stoneQuayMat = new THREE.MeshStandardMaterial({
    color: 0x7a7874,
    roughness: 0.88,
  });
  const quaySteps = [
    { y: -0.38, z: -13.2 },
    { y: -1.12, z: -14.6 },
    { y: -1.86, z: -16.0 },
  ];
  for (const qs of quaySteps) {
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(86, 0.76, 1.8),
      stoneQuayMat
    );
    step.position.set(0, qs.y, qs.z);
    step.receiveShadow = true;
    parkGroup.add(step);
  }

  // 강변 볼라드 조명
  const bollardMat = new THREE.MeshStandardMaterial({
    color: 0x454a52,
    roughness: 0.68,
  });
  const bollardCapMat = new THREE.MeshBasicMaterial({ color: 0xffe8b0 });
  bollardCapMat.toneMapped = false;
  for (let bx = -32; bx <= 32; bx += 4.6) {
    const bollard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.78, 10),
      bollardMat
    );
    bollard.position.set(bx, 0.38, -12.65);
    bollard.castShadow = true;
    parkGroup.add(bollard);

    const capLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 6),
      bollardCapMat
    );
    capLight.position.set(bx, 0.79, -12.65);
    parkGroup.add(capLight);
  }

  // ── 4. 한강 강변 자전거 라이더 3명 (양방향 주행) ──
  const cyclistConfigs: ReadonlyArray<{
    jacket: number;
    bike: number;
    helmet: number;
    direction: 1 | -1;
    speed: number;
    laneZ: number;
    startX: number;
  }> = [
    {
      jacket: 0xe66a4c,
      bike: 0xe2e8f0,
      helmet: 0xf8fafc,
      direction: 1,
      speed: 4.1,
      laneZ: -11.9,
      startX: -18,
    },
    {
      jacket: 0x3b82c4,
      bike: 0x2dd4bf,
      helmet: 0x1e293b,
      direction: -1,
      speed: 3.5,
      laneZ: -10.9,
      startX: 16,
    },
    {
      jacket: 0xeab308,
      bike: 0xf97316,
      helmet: 0xffffff,
      direction: 1,
      speed: 4.7,
      laneZ: -11.9,
      startX: 28,
    },
  ];

  const cyclists: CyclistEntry[] = [];
  for (const cfg of cyclistConfigs) {
    const built = buildCyclist(cfg.jacket, cfg.bike, cfg.helmet);
    built.group.position.set(cfg.startX, -0.02, cfg.laneZ);
    built.group.rotation.y = cfg.direction === 1 ? 0 : Math.PI;
    parkGroup.add(built.group);
    cyclists.push({
      ...built,
      direction: cfg.direction,
      speed: cfg.speed,
      laneZ: cfg.laneZ,
      startX: cfg.startX,
    });
  }

  // ── 5. 깅엄 체크 피크닉 돗자리 3곳 + 한강 라면 & 치킨 소품 ──
  const redGinghamTex = makeGinghamTexture('#d9534f', '#a92b27');
  const navyGinghamTex = makeGinghamTexture('#4169e1', '#213a85');
  const yellowGinghamTex = makeGinghamTexture('#f0ad4e', '#c87a1e');

  const blanketsData = [
    { x: -8.6, z: -7.2, rot: 0.14, tex: redGinghamTex },
    { x: 11.4, z: -7.6, rot: -0.18, tex: navyGinghamTex },
    { x: -11.6, z: -3.6, rot: 0.24, tex: yellowGinghamTex },
  ];

  blanketsData.forEach((b, idx) => {
    const bMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.2),
      new THREE.MeshStandardMaterial({
        map: b.tex,
        roughness: 0.9,
        side: THREE.DoubleSide,
      })
    );
    bMesh.rotation.x = -Math.PI / 2;
    bMesh.rotation.z = b.rot;
    bMesh.position.set(b.x, 0.015, b.z);
    bMesh.receiveShadow = true;
    parkGroup.add(bMesh);

    buildHanRiverPicnicFoodProps(parkGroup, b.x, b.z, idx);
  });

  // ── 6. 한강 수온 LED 전광판 (15.4°C — 기둥에 가리지 않도록 X = -9.4, 약간 안쪽 각도) ──
  const billboardGroup = new THREE.Group();
  billboardGroup.position.set(-9.4, 0, -10.3);
  billboardGroup.rotation.y = 0.2;

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.6,
  });
  for (const px of [-1.1, 1.1]) {
    const bPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 2.35, 10),
      postMat
    );
    bPost.position.set(px, 1.175, 0);
    bPost.castShadow = true;
    billboardGroup.add(bPost);
  }

  const ledTex = makeLedBillboardTexture('15.4°C', '노들섬 한강공원 · 수온');
  const ledMat = new THREE.MeshBasicMaterial({ map: ledTex });
  ledMat.toneMapped = false;

  const ledScreen = new THREE.Mesh(new THREE.BoxGeometry(2.85, 1.48, 0.16), [
    postMat,
    postMat,
    postMat,
    postMat,
    ledMat,
    postMat,
  ]);
  ledScreen.position.set(0, 2.15, 0);
  ledScreen.castShadow = true;
  billboardGroup.add(ledScreen);
  parkGroup.add(billboardGroup);

  // ── 7. 동쪽 모던 원목 퍼골라 그늘 쉼터 (x = 14.8, z = -2.5) ──
  const pergolaGroup = new THREE.Group();
  pergolaGroup.position.set(14.8, 0, -2.5);

  const woodBeamMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_VERTICAL_WOOD, 1, 2),
    roughness: 0.78,
  });

  for (const [gx, gz] of [
    [-1.8, -1.4],
    [1.8, -1.4],
    [1.8, 1.4],
    [-1.8, 1.4],
  ]) {
    const pCol = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 2.8, 0.18),
      woodBeamMat
    );
    pCol.position.set(gx, 1.4, gz);
    pCol.castShadow = true;
    pergolaGroup.add(pCol);
  }

  for (let s = 0; s < 8; s += 1) {
    const sx = (s - 3.5) * 0.52;
    const slat = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.16, 3.2),
      woodBeamMat
    );
    slat.position.set(sx, 2.85, 0);
    slat.castShadow = true;
    pergolaGroup.add(slat);
  }

  const pBench = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 0.42, 0.48),
    woodBeamMat
  );
  pBench.position.set(0, 0.21, 0);
  pBench.castShadow = true;
  pergolaGroup.add(pBench);
  parkGroup.add(pergolaGroup);

  scene.add(parkGroup);

  // ── 8. 강변 전망 야외 업라이트 피아노 & 촛불 램프 (x = 7.4, z = -6.8) ──
  const pianoGroup = new THREE.Group();
  pianoGroup.position.set(7.4, 0.0, -6.8);

  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: 0x241711,
    roughness: 0.35,
    metalness: 0.1,
  });
  const keyWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xfaf6ef,
    roughness: 0.25,
  });
  const keyBlackMat = new THREE.MeshStandardMaterial({
    color: 0x181818,
    roughness: 0.3,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37,
    roughness: 0.4,
    metalness: 0.7,
  });

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.68, 1.15, 0.62),
    darkWoodMat
  );
  body.position.y = 0.68;
  body.castShadow = true;
  body.receiveShadow = true;
  pianoGroup.add(body);

  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(1.72, 0.04, 0.66),
    darkWoodMat
  );
  lid.position.y = 1.27;
  pianoGroup.add(lid);

  const keybed = new THREE.Mesh(
    new THREE.BoxGeometry(1.58, 0.1, 0.28),
    darkWoodMat
  );
  keybed.position.set(0, 0.62, 0.42);
  pianoGroup.add(keybed);

  for (const lx of [-0.72, 0.72]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.035, 0.6, 12),
      darkWoodMat
    );
    leg.position.set(lx, 0.3, 0.46);
    pianoGroup.add(leg);
  }

  const whiteKeysCount = 21;
  const wKeyW = 1.48 / whiteKeysCount;
  for (let i = 0; i < whiteKeysCount; i += 1) {
    const kx = -0.74 + i * wKeyW + wKeyW / 2;
    const key = new THREE.Mesh(
      new THREE.BoxGeometry(wKeyW * 0.92, 0.024, 0.22),
      keyWhiteMat
    );
    key.position.set(kx, 0.675, 0.44);
    pianoGroup.add(key);

    const noteInOctave = i % 7;
    if (noteInOctave !== 2 && noteInOctave !== 6 && i < whiteKeysCount - 1) {
      const bKey = new THREE.Mesh(
        new THREE.BoxGeometry(wKeyW * 0.58, 0.032, 0.14),
        keyBlackMat
      );
      bKey.position.set(kx + wKeyW / 2, 0.695, 0.39);
      pianoGroup.add(bKey);
    }
  }

  const musicRest = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.24, 0.025),
    darkWoodMat
  );
  musicRest.position.set(0, 0.92, 0.32);
  musicRest.rotation.x = -0.15;
  pianoGroup.add(musicRest);

  const sheetMusic = new THREE.Mesh(
    new THREE.PlaneGeometry(0.48, 0.2),
    new THREE.MeshBasicMaterial({ color: 0xf5f0e6, side: THREE.DoubleSide })
  );
  sheetMusic.position.set(0, 0.93, 0.335);
  sheetMusic.rotation.x = -0.15;
  pianoGroup.add(sheetMusic);

  const candleLamp = new THREE.Group();
  candleLamp.position.set(0.62, 1.29, 0.1);
  candleLamp.add(
    new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.03, 16), brassMat)
  );
  const glassShade = new THREE.Mesh(
    new THREE.CylinderGeometry(0.05, 0.045, 0.14, 16, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.35,
      roughness: 0.1,
    })
  );
  glassShade.position.y = 0.085;
  candleLamp.add(glassShade);

  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffb703 })
  );
  flame.scale.set(0.8, 1.6, 0.8);
  flame.position.y = 0.075;
  candleLamp.add(flame);

  const pianoCandleLight = new THREE.PointLight(0xffaa33, 1.4, 4.5, 2);
  pianoCandleLight.position.set(0, 0.1, 0);
  candleLamp.add(pianoCandleLight);
  pianoGroup.add(candleLamp);

  const pBenchSeat = new THREE.Mesh(
    new THREE.BoxGeometry(0.85, 0.06, 0.36),
    benchMat
  );
  pBenchSeat.position.set(0, 0.38, 0.78);
  pianoGroup.add(pBenchSeat);

  for (const bx of [-0.34, 0.34]) {
    const bLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.025, 0.38, 8),
      darkWoodMat
    );
    bLeg.position.set(bx, 0.19, 0.78);
    pianoGroup.add(bLeg);
  }

  const pianoHitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 1.8, 1.8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  pianoHitMesh.position.set(0, 0.8, 0.4);
  pianoHitMesh.userData = { type: 'piano' };
  pianoGroup.add(pianoHitMesh);
  scene.add(pianoGroup);

  // ── 9. 대나무 울타리, 석등 6기, 외곽 소나무/벚꽃 정원수 ──
  const bambooFenceMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_BAMBOO_FENCE, 7, 1),
    roughness: 0.9,
    side: THREE.DoubleSide,
  });

  const leftFence = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 2.2),
    bambooFenceMat
  );
  leftFence.position.set(-15.2, 1.1, 2.0);
  leftFence.rotation.y = Math.PI / 2;
  scene.add(leftFence);

  const rightFence = new THREE.Mesh(
    new THREE.PlaneGeometry(18, 2.2),
    bambooFenceMat
  );
  rightFence.position.set(15.2, 1.1, 2.0);
  rightFence.rotation.y = -Math.PI / 2;
  scene.add(rightFence);

  const lanternPositions: ReadonlyArray<[number, number]> = [
    [-6.2, -4.6],
    [6.2, -4.6],
    [-6.8, 4.2],
    [6.8, 4.2],
    [8.2, -3.4],
    [-7.8, -1.2],
  ];
  for (const [lx, lz] of lanternPositions) {
    buildStoneLantern(scene, lanternLights, lx, 0, lz);
  }

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4a3525,
    roughness: 0.98,
  });
  for (let i = 0; i < 48; i += 1) {
    const ang = (i / 48) * Math.PI * 2 + rand(-0.04, 0.04);
    const radius = 16.5 + (i % 3) * 3.8;
    const tx = Math.cos(ang) * radius;
    const tz = Math.sin(ang) * (radius * 0.82);

    // 북쪽 한강 전망 파노라마(z < -5.5, |x| < 26) & 남쪽 카메라 시야 통로 개방
    if (tz < -5.5 && Math.abs(tx) < 26) continue;
    if (tz > 10 && Math.abs(tx) < 6.5) continue;

    const scale = rand(1.1, 2.1);
    const treeGroup = new THREE.Group();
    treeGroup.position.set(tx, 0, tz);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(
        0.12 * scale,
        0.17 * scale,
        1.4 * scale,
        7
      ),
      trunkMat
    );
    trunk.position.y = 0.7 * scale;
    treeGroup.add(trunk);

    const foliageMat = new THREE.MeshStandardMaterial({
      color: 0x376944,
      roughness: 0.92,
    });
    for (let tier = 0; tier < 3; tier += 1) {
      const coneH = scale * (1.45 - tier * 0.32);
      const coneR = scale * (0.95 - tier * 0.22);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(coneR, coneH, 8),
        foliageMat
      );
      cone.position.y = scale * 1.1 + tier * scale * 0.8 + coneH / 2;
      cone.castShadow = true;
      treeFoliageMeshes.push(cone);
      treeGroup.add(cone);
    }

    scene.add(treeGroup);
  }

  return {
    onsenCat,
    pianoHitMesh,
    pianoCandleLight,
    update: (dt: number, elapsed: number) => {
      // 1. 강변 자전거 라이더 부드러운 주행 & 바퀴 회전
      for (const cyc of cyclists) {
        const span = 84;
        const travel =
          ((cyc.startX + elapsed * cyc.speed * cyc.direction + 42) % span +
            span) %
            span -
          42;
        cyc.group.position.x = travel;
        cyc.group.position.y = -0.02 + Math.abs(Math.sin(elapsed * 5.2)) * 0.018;
        const wheelSpin = -dt * cyc.speed * 3.1;
        cyc.frontWheel.rotation.z += wheelSpin;
        cyc.rearWheel.rotation.z += wheelSpin;
      }

      // 2. 피아노 촛불 램프 미세 플리커
      pianoCandleLight.intensity =
        1.25 + Math.sin(elapsed * 11) * 0.26 + Math.cos(elapsed * 17) * 0.14;
    },
    applyMood: (palette: MoodPalette) => {
      const bikeLightsOn = palette.nightFactor > 0.25 || palette.sunsetFactor > 0.5;
      for (const cyc of cyclists) {
        cyc.headLight.visible = bikeLightsOn;
        cyc.tailLight.visible = bikeLightsOn;
      }
      if (palette.id === 'aurora') {
        lawnMat.color.setHex(0x4b5c42);
      } else if (palette.id === 'rainstorm') {
        lawnMat.color.setHex(0x9a9c69);
      } else if (palette.id === 'dawn') {
        lawnMat.color.setHex(0xa8b88a);
      } else {
        lawnMat.color.setHex(0xa4b982);
      }
    },
  };
}
