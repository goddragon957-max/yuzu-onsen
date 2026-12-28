import * as THREE from 'three';
import { MOOD_PALETTES, type MoodPalette } from '@/scene/world/types';

export interface SeoulSkylineModule {
  update: (dt: number, elapsed: number) => void;
  applyMood: (palette: MoodPalette) => void;
}

const WINDOW_GRID_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const WINDOW_GRID_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uNightFactor;
  uniform float uSunsetFactor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform vec2 uGridScale;
  uniform float uSeed;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  void main() {
    vec2 cell = floor(vUv * uGridScale);
    vec2 f = fract(vUv * uGridScale);

    // 창틀 여백 마스크
    float pane = step(0.16, f.x) * step(f.x, 0.84) * step(0.22, f.y) * step(f.y, 0.78);
    float rnd = hash21(cell + vec2(uSeed * 17.3, uSeed * 9.7));

    // 시간대에 따라 켜지는 창문 비율 조절 (낮에는 반사광, 노을/밤에는 반짝이는 야경 불빛)
    float litThreshold = mix(0.82, 0.36, clamp(uNightFactor + uSunsetFactor * 0.45, 0.0, 1.0));
    float isLit = step(litThreshold, rnd);
    float slowShift = 0.85 + 0.15 * sin(uTime * (0.4 + rnd * 1.4) + rnd * 31.0);

    vec3 warmOffice = vec3(1.0, 0.85, 0.56);
    vec3 coolOffice = vec3(0.76, 0.90, 1.0);
    vec3 glassDay = vec3(0.74, 0.83, 0.91);

    vec3 litColor = mix(warmOffice, coolOffice, step(0.78, fract(rnd * 13.7)));
    float nightGlow = clamp(uNightFactor * 1.15 + uSunsetFactor * 0.48, 0.0, 1.2);
    vec3 finalWin = mix(glassDay, litColor * (0.95 + nightGlow * 0.35) * slowShift, isLit * clamp(nightGlow + 0.15, 0.0, 1.0));

    float alpha = pane * mix(0.28, 0.95, isLit * clamp(uNightFactor + uSunsetFactor * 0.55, 0.0, 1.0));
    if (alpha < 0.04) discard;

    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    vec3 col = mix(finalWin, uFogColor, fogFactor * 0.82);

    gl_FragColor = vec4(col, alpha);
  }
`;

export function createSeoulSkylineModule(
  scene: THREE.Scene
): SeoulSkylineModule {
  const initial = MOOD_PALETTES.starlight;
  const skylineGroup = new THREE.Group();
  skylineGroup.position.set(0, -2.0, -405);

  const sharedWindowUniforms = {
    uTime: { value: 0 },
    uNightFactor: { value: initial.nightFactor },
    uSunsetFactor: { value: initial.sunsetFactor },
    uFogColor: { value: new THREE.Color(initial.fogHex) },
    uFogNear: { value: initial.fogNear },
    uFogFar: { value: initial.fogFar },
  };

  function makeWindowGridMaterial(
    cols: number,
    rows: number,
    seed: number
  ): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: WINDOW_GRID_VERTEX_SHADER,
      fragmentShader: WINDOW_GRID_FRAGMENT_SHADER,
      uniforms: {
        uTime: sharedWindowUniforms.uTime,
        uNightFactor: sharedWindowUniforms.uNightFactor,
        uSunsetFactor: sharedWindowUniforms.uSunsetFactor,
        uFogColor: sharedWindowUniforms.uFogColor,
        uFogNear: sharedWindowUniforms.uFogNear,
        uFogFar: sharedWindowUniforms.uFogFar,
        uGridScale: { value: new THREE.Vector2(cols, rows) },
        uSeed: { value: seed },
      },
      transparent: true,
      depthWrite: false,
    });
  }

  // ── 1. 63빌딩 (63스퀘어 — 상징적인 경사형 황금 브론즈 타워, X = -108) ──
  const tower63 = new THREE.Group();
  tower63.position.set(-108, 0, 22);

  const gold63Mat = new THREE.MeshStandardMaterial({
    color: 0xd4a23e,
    roughness: 0.24,
    metalness: 0.62,
  });
  const goldDarkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x8f6922,
    roughness: 0.35,
    metalness: 0.55,
  });
  const base63Mat = new THREE.MeshStandardMaterial({
    color: 0x525864,
    roughness: 0.72,
  });

  // 63빌딩 저층 포디움 및 별관
  const base63 = new THREE.Mesh(
    new THREE.BoxGeometry(28, 7.5, 16),
    base63Mat
  );
  base63.position.y = 3.75;
  tower63.add(base63);

  // 경사 테이퍼드(사다리꼴) 본체: 3단으로 자연스럽게 좁아지는 실루엣
  const tier1 = new THREE.Mesh(
    new THREE.CylinderGeometry(9.6, 11.8, 28, 4),
    gold63Mat
  );
  tier1.rotation.y = Math.PI / 4;
  tier1.scale.set(1.22, 1, 0.72);
  tier1.position.y = 21.5;
  tower63.add(tier1);

  const tier2 = new THREE.Mesh(
    new THREE.CylinderGeometry(7.6, 9.6, 26, 4),
    gold63Mat
  );
  tier2.rotation.y = Math.PI / 4;
  tier2.scale.set(1.22, 1, 0.72);
  tier2.position.y = 48.5;
  tower63.add(tier2);

  const tier3 = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 7.6, 18, 4),
    gold63Mat
  );
  tier3.rotation.y = Math.PI / 4;
  tier3.scale.set(1.22, 1, 0.72);
  tier3.position.y = 70.5;
  tower63.add(tier3);

  // 63빌딩 수평 커튼월 띠 & 황금 야경 창문 그리드
  for (let band = 0; band < 7; band += 1) {
    const by = 14 + band * 9.5;
    const bw = 19.6 - band * 1.45;
    const bandMesh = new THREE.Mesh(
      new THREE.BoxGeometry(bw, 0.55, 12.2 - band * 0.85),
      goldDarkTrimMat
    );
    bandMesh.position.y = by;
    tower63.add(bandMesh);
  }

  const win63 = new THREE.Mesh(
    new THREE.PlaneGeometry(13.8, 62),
    makeWindowGridMaterial(10, 34, 6.3)
  );
  win63.position.set(0, 44, 6.4);
  win63.rotation.x = -0.065;
  tower63.add(win63);

  // 최상부 전망대 크라운 + 안테나 첨탑 + 점멸 항공등
  const crown63 = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 4.2, 5.8),
    goldDarkTrimMat
  );
  crown63.position.y = 81.5;
  tower63.add(crown63);

  const spire63 = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.45, 15, 8),
    new THREE.MeshStandardMaterial({
      color: 0xb2b8c2,
      metalness: 0.75,
      roughness: 0.3,
    })
  );
  spire63.position.y = 91;
  tower63.add(spire63);

  const beacon63Mat = new THREE.MeshBasicMaterial({ color: 0xff2424 });
  beacon63Mat.toneMapped = false;
  const beacon63 = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 8, 8),
    beacon63Mat
  );
  beacon63.position.y = 98.8;
  tower63.add(beacon63);
  skylineGroup.add(tower63);

  // ── 2. 여의도 파크원 (Parc1 타워 1 & 2 — 시그니처 붉은 외골격 철골 프레임, X = -36) ──
  const parc1Group = new THREE.Group();
  parc1Group.position.set(-36, 0, 6);

  const parc1RedMat = new THREE.MeshStandardMaterial({
    color: 0xc82828,
    roughness: 0.42,
    metalness: 0.32,
  });
  const parc1GlassMat = new THREE.MeshStandardMaterial({
    color: 0x7b92a8,
    roughness: 0.25,
    metalness: 0.48,
  });

  const parcTowers = [
    { x: -11.5, w: 16.5, h: 74, d: 14.5, seed: 11.2 }, // Tower 1 (최고층)
    { x: 11.0, w: 15.0, h: 58, d: 13.5, seed: 12.7 },  // Tower 2
  ];

  for (const pt of parcTowers) {
    const tGroup = new THREE.Group();
    tGroup.position.set(pt.x, 0, 0);

    // 메인 글래스 코어
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(pt.w, pt.h, pt.d),
      parc1GlassMat
    );
    core.position.y = pt.h / 2;
    tGroup.add(core);

    // 4개 모서리 붉은 메가 기둥 (외부 노출 철골)
    const colOffsetX = pt.w / 2 + 0.55;
    const colOffsetZ = pt.d / 2 + 0.55;
    for (const cx of [-colOffsetX, colOffsetX]) {
      for (const cz of [-colOffsetZ, colOffsetZ]) {
        const megaCol = new THREE.Mesh(
          new THREE.BoxGeometry(1.35, pt.h + 4.2, 1.35),
          parc1RedMat
        );
        megaCol.position.set(cx, (pt.h + 4.2) / 2, cz);
        tGroup.add(megaCol);
      }
    }

    // 수평 붉은 외골격 트랜스퍼 빔 (5단)
    const beamCount = 5;
    for (let b = 1; b <= beamCount; b += 1) {
      const by = (pt.h / beamCount) * b;
      const frontBeam = new THREE.Mesh(
        new THREE.BoxGeometry(pt.w + 2.4, 1.15, 0.95),
        parc1RedMat
      );
      frontBeam.position.set(0, by, colOffsetZ);
      tGroup.add(frontBeam);

      const sideBeamL = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 1.15, pt.d + 2.4),
        parc1RedMat
      );
      sideBeamL.position.set(-colOffsetX, by, 0);
      tGroup.add(sideBeamL);

      const sideBeamR = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 1.15, pt.d + 2.4),
        parc1RedMat
      );
      sideBeamR.position.set(colOffsetX, by, 0);
      tGroup.add(sideBeamR);
    }

    // 파크원 정면 창문 야경 그리드
    const winMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(pt.w * 0.88, pt.h * 0.9),
      makeWindowGridMaterial(10, Math.round(pt.h * 0.45), pt.seed)
    );
    winMesh.position.set(0, pt.h * 0.5, pt.d / 2 + 0.14);
    tGroup.add(winMesh);

    parc1Group.add(tGroup);
  }
  skylineGroup.add(parc1Group);

  // ── 3. 남산 & N서울타워 (X = 76, Z = -28 — 산봉우리 실루엣 + 야간 컬러 조명 링) ──
  const namsanGroup = new THREE.Group();
  namsanGroup.position.set(76, 0, -28);

  const namsanHillMat = new THREE.MeshStandardMaterial({
    color: 0x5c7265,
    roughness: 0.96,
    flatShading: true,
  });
  const namsanMainHill = new THREE.Mesh(
    new THREE.ConeGeometry(88, 66, 9),
    namsanHillMat
  );
  namsanMainHill.scale.set(1.25, 1.0, 0.9);
  namsanMainHill.position.set(0, 29, 0);
  namsanGroup.add(namsanMainHill);

  const namsanSubHill = new THREE.Mesh(
    new THREE.ConeGeometry(62, 46, 8),
    namsanHillMat
  );
  namsanSubHill.position.set(-46, 19, 10);
  namsanGroup.add(namsanSubHill);

  // N서울타워 본체 (정상부 y = 60m에서 상승)
  const towerRoot = new THREE.Group();
  towerRoot.position.set(0, 58, 4);

  const towerWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe6ebf0,
    roughness: 0.48,
    metalness: 0.25,
  });
  const towerDarkMat = new THREE.MeshStandardMaterial({
    color: 0x454f5e,
    roughness: 0.55,
  });

  // 타워 베이스 포디움
  const nBase = new THREE.Mesh(
    new THREE.CylinderGeometry(5.6, 7.2, 6.5, 10),
    towerDarkMat
  );
  nBase.position.y = 3.25;
  towerRoot.add(nBase);

  // 가늘고 우아한 타워 샤프트
  const nShaft = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.85, 38, 12),
    towerWhiteMat
  );
  nShaft.position.y = 25;
  towerRoot.add(nShaft);

  // 야간 컬러 조명 링 3단 (미세먼지 좋음 파랑 -> 민트 -> 골드/코랄로 서서히 숨쉬는 조명)
  const namsanGlowRingMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
  });
  namsanGlowRingMat.toneMapped = false;

  const nPodLower = new THREE.Mesh(
    new THREE.CylinderGeometry(5.2, 2.2, 4.5, 8),
    towerWhiteMat
  );
  nPodLower.position.y = 44.5;
  towerRoot.add(nPodLower);

  const nPodMid = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 5.6, 5.4, 8),
    towerDarkMat
  );
  nPodMid.position.y = 49.4;
  towerRoot.add(nPodMid);

  // 전망대 발광 띠 2줄 + 기둥 발광 링
  const podGlowRing1 = new THREE.Mesh(
    new THREE.CylinderGeometry(6.05, 6.05, 1.35, 12),
    namsanGlowRingMat
  );
  podGlowRing1.position.y = 48.2;
  towerRoot.add(podGlowRing1);

  const podGlowRing2 = new THREE.Mesh(
    new THREE.CylinderGeometry(5.95, 5.95, 0.95, 12),
    namsanGlowRingMat
  );
  podGlowRing2.position.y = 51.2;
  towerRoot.add(podGlowRing2);

  const shaftGlowRing = new THREE.Mesh(
    new THREE.CylinderGeometry(1.75, 1.75, 12.0, 12),
    namsanGlowRingMat
  );
  shaftGlowRing.position.y = 35.5;
  towerRoot.add(shaftGlowRing);

  const nPodCap = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 5.5, 3.2, 8),
    towerWhiteMat
  );
  nPodCap.position.y = 53.7;
  towerRoot.add(nPodCap);

  // 상부 송신 안테나 첨탑 (흰색/빨강 포인트)
  const nAntenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.72, 28, 8),
    towerWhiteMat
  );
  nAntenna.position.y = 69;
  towerRoot.add(nAntenna);

  const namsanBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b4e });
  namsanBeaconMat.toneMapped = false;
  const namsanBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.75, 8, 8),
    namsanBeaconMat
  );
  namsanBeacon.position.y = 83.2;
  towerRoot.add(namsanBeacon);

  namsanGroup.add(towerRoot);
  skylineGroup.add(namsanGroup);

  // ── 4. 여의도 IFC 및 주변 현대식 초고층 오피스 빌딩군 (12동) ──
  const towerColors = [
    0x7c8da3, 0x9aaac0, 0x5c6676, 0x8798ad, 0xb5c2d1, 0x677586,
    0x90a6bd, 0x4d5869, 0xa8b8c9, 0x6f7e91, 0x849ab2, 0x586475,
  ];
  const towerDefs = [
    { x: -175, z: -18, w: 22, h: 42, d: 18 },
    { x: -146, z: -4, w: 19, h: 54, d: 16 },
    { x: -78, z: 12, w: 21, h: 50, d: 17 },
    { x: -64, z: -14, w: 18, h: 62, d: 16 },
    { x: -5, z: 14, w: 19, h: 52, d: 16 },
    { x: 18, z: -6, w: 22, h: 44, d: 18 },
    { x: 40, z: 12, w: 20, h: 38, d: 17 },
    { x: 118, z: 12, w: 21, h: 44, d: 18 },
    { x: 145, z: -6, w: 18, h: 50, d: 16 },
    { x: 172, z: 8, w: 23, h: 38, d: 18 },
    { x: 198, z: -15, w: 20, h: 46, d: 17 },
    { x: -202, z: -6, w: 24, h: 36, d: 18 },
  ];

  for (let t = 0; t < towerDefs.length; t += 1) {
    const def = towerDefs[t];
    const bMat = new THREE.MeshStandardMaterial({
      color: towerColors[t % towerColors.length],
      roughness: 0.42,
      metalness: 0.26,
    });

    const tower = new THREE.Mesh(
      new THREE.BoxGeometry(def.w, def.h, def.d),
      bMat
    );
    tower.position.set(def.x, def.h / 2, def.z);
    skylineGroup.add(tower);

    // 옥상 기계실(Setback Penthouse) 디테일
    if (t % 2 === 0) {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(def.w * 0.62, 4.5, def.d * 0.62),
        bMat
      );
      cap.position.set(def.x, def.h + 2.25, def.z);
      skylineGroup.add(cap);
    }

    const winGrid = new THREE.Mesh(
      new THREE.PlaneGeometry(def.w * 0.84, def.h * 0.84),
      makeWindowGridMaterial(
        Math.max(6, Math.round(def.w * 0.45)),
        Math.max(12, Math.round(def.h * 0.42)),
        t + 1.5
      )
    );
    winGrid.position.set(def.x, def.h * 0.52, def.z + def.d / 2 + 0.14);
    skylineGroup.add(winGrid);
  }

  // ── 5. 서울 원경 산맥 실루엣 (북한산·인왕산 능선) ──
  const mountainMat = new THREE.MeshStandardMaterial({
    color: 0x7d8f9e,
    roughness: 0.98,
    flatShading: true,
  });
  const mountainPeaks = [
    { x: -225, z: -105, r: 95, h: 98 },
    { x: -120, z: -125, r: 115, h: 112 },
    { x: -12, z: -115, r: 100, h: 102 },
    { x: 178, z: -120, r: 115, h: 114 },
  ];
  for (const m of mountainPeaks) {
    const peak = new THREE.Mesh(
      new THREE.ConeGeometry(m.r, m.h, 7),
      mountainMat
    );
    peak.position.set(m.x, m.h / 2 - 14, m.z);
    skylineGroup.add(peak);
  }

  scene.add(skylineGroup);

  const namsanNightPalette = [
    new THREE.Color(0x38bdf8), // 청정 블루
    new THREE.Color(0x34d399), // 에메랄드 민트
    new THREE.Color(0xf472b6), // 로즈 핑크
    new THREE.Color(0xfbbf24), // 웜 골드
  ];
  const tempColor = new THREE.Color();
  let currentNightFactor = initial.nightFactor;

  return {
    update: (_dt: number, elapsed: number) => {
      sharedWindowUniforms.uTime.value = elapsed;

      // 63빌딩 & 남산타워 항공 장애등 점멸
      const pulse = Math.sin(elapsed * 2.6) > 0.25 ? 1.0 : 0.25;
      beacon63Mat.color.setRGB(pulse, 0.12 * pulse, 0.12 * pulse);
      namsanBeaconMat.color.setRGB(pulse, 0.16 * pulse, 0.28 * pulse);

      // 남산타워 야간/노을 컬러 조명 서서히 크로스페이드
      const showNamsanGlow = currentNightFactor > 0.22;
      podGlowRing1.visible = showNamsanGlow;
      podGlowRing2.visible = showNamsanGlow;
      shaftGlowRing.visible = showNamsanGlow;

      if (showNamsanGlow) {
        const cycle = (elapsed * 0.12) % namsanNightPalette.length;
        const idxA = Math.floor(cycle);
        const idxB = (idxA + 1) % namsanNightPalette.length;
        const frac = cycle - idxA;
        tempColor
          .copy(namsanNightPalette[idxA])
          .lerp(namsanNightPalette[idxB], frac);
        namsanGlowRingMat.color.copy(tempColor);
      }
    },
    applyMood: (palette: MoodPalette) => {
      currentNightFactor = palette.nightFactor;
      sharedWindowUniforms.uNightFactor.value = palette.nightFactor;
      sharedWindowUniforms.uSunsetFactor.value = palette.sunsetFactor;
      sharedWindowUniforms.uFogColor.value.setHex(palette.fogHex);
      sharedWindowUniforms.uFogNear.value = palette.fogNear;
      sharedWindowUniforms.uFogFar.value = palette.fogFar;

      if (palette.id === 'aurora') {
        namsanHillMat.color.setHex(0x1f2b38);
        mountainMat.color.setHex(0x192336);
      } else if (palette.id === 'rainstorm') {
        namsanHillMat.color.setHex(0x6e5954);
        mountainMat.color.setHex(0x886c6d);
      } else if (palette.id === 'dawn') {
        namsanHillMat.color.setHex(0x7c7482);
        mountainMat.color.setHex(0x9a8fa3);
      } else {
        namsanHillMat.color.setHex(0x5c7265);
        mountainMat.color.setHex(0x7d8f9e);
      }
    },
  };
}
