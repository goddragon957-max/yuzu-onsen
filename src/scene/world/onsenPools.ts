import * as THREE from 'three';
import { STUDY_CHAIR_SLOTS } from '@/scene/hallLayout';
import {
  makeWoodenSignTexture,
  TEX_BATH_TILE_SLATE,
  TEX_BATH_TILE_TEAL,
  TEX_FOREST_MOSS,
  TEX_HINOKI_BENCH,
  TEX_ROCK_SURFACE,
  TEX_STONE_PAVING,
  TEX_VERTICAL_WOOD,
  TEX_WATERFALL_STREAM,
  tileTexture,
} from '@/scene/proceduralTextures';
import {
  MOOD_PALETTES,
  rand,
  type BathSpotProps,
  type MoodPalette,
  type ScrolledTextureItem,
} from '@/scene/world/types';

export interface OnsenPoolsModule {
  bathSpots: BathSpotProps[];
  spotHitMeshes: THREE.Mesh[];
  bambooSpoutGroup: THREE.Group;
  update: (dt: number, elapsed: number) => void;
  applyMood: (palette: MoodPalette) => void;
  triggerSplashRipple: (x: number, z: number) => void;
}

const ONSEN_WATER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uSplashPos;
  uniform float uSplashAge;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vRipple;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);

    float w1 = sin(wp.x * 2.2 + wp.z * 1.7 + uTime * 1.8) * 0.014;
    float w2 = cos(wp.x * 3.1 - wp.z * 2.6 + uTime * 2.3) * 0.009;

    // 바가지 물 끼얹기 / 시시오도시 동심원 파문
    float splashWave = 0.0;
    if (uSplashAge < 3.2) {
      float dist = length(wp.xz - uSplashPos);
      float ring = exp(-abs(dist - uSplashAge * 2.2) * 2.8) * exp(-uSplashAge * 0.9);
      splashWave = sin(dist * 10.0 - uSplashAge * 14.0) * 0.032 * ring;
    }

    float disp = w1 + w2 + splashWave;
    wp.y += disp;
    vWorldPos = wp.xyz;
    vRipple = disp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ONSEN_WATER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uPoolMode; // 0.0 = oval main bath, 1.0 = rect hinoki bath
  uniform vec2 uSplashPos;
  uniform float uSplashAge;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vRipple;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 19.19);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  void main() {
    vec2 p = vWorldPos.xz;
    float n1 = vnoise(p * 1.45 + vec2(uTime * 0.34, uTime * 0.22));
    float n2 = vnoise(p * 2.95 - vec2(uTime * 0.48, -uTime * 0.31));
    float caustic = pow(clamp(n1 * 0.55 + n2 * 0.55, 0.0, 1.0), 2.4);

    vec3 N = normalize(vec3((n1 - 0.5) * 0.24, 1.0, (n2 - 0.5) * 0.24));
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NoV = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = 0.08 + 0.62 * pow(1.0 - NoV, 3.0);

    // 가장자리 및 중앙 바위섬 주변 미네랄 포말 림(Foam Rim)
    float edgeDist = 0.0;
    float islandFoam = 0.0;
    if (uPoolMode < 0.5) {
      vec2 centered = (vUv - 0.5) * 2.0;
      float r = length(centered);
      edgeDist = clamp(1.0 - r, 0.0, 1.0);
      // 중앙 석등 바위섬 반경(~0.27..0.34) 주변 포말
      float islandBand = abs(r - 0.31);
      islandFoam = smoothstep(0.075, 0.01, islandBand) * smoothstep(0.32, 0.78, n2 + sin(uTime * 2.5 - r * 14.0) * 0.2);
    } else {
      vec2 d = min(vUv, 1.0 - vUv);
      edgeDist = min(d.x, d.y) * 2.0;
    }

    float rimWave = sin(edgeDist * 26.0 - uTime * 2.8 + n1 * 5.0) * 0.5 + 0.5;
    float edgeFoam = smoothstep(0.11, 0.008, edgeDist) * smoothstep(0.28, 0.75, rimWave * 0.65 + n2 * 0.55);

    // 바가지 동심원 물거품 링
    float splashFoam = 0.0;
    if (uSplashAge < 3.2) {
      float sdist = length(p - uSplashPos);
      float sring = exp(-abs(sdist - uSplashAge * 2.2) * 3.8) * exp(-uSplashAge * 0.95);
      splashFoam = sring * 0.85;
    }

    vec3 waterBase = mix(uDeepColor, uShallowColor, clamp(caustic * 0.75 + (1.0 - edgeDist) * 0.25, 0.0, 1.0));
    vec3 col = mix(waterBase, uSkyHorizon, fresnel * 0.45);

    // 따뜻한 수면 정반사 윤슬
    vec3 L = normalize(uSunDirection);
    vec3 H = normalize(L + V);
    float spec = pow(max(0.0, dot(N, H)), 96.0) * 0.85;
    col += uSunColor * spec + vec3(0.75, 0.96, 0.94) * caustic * 0.16;

    float foam = clamp(edgeFoam * 0.65 + islandFoam * 0.62 + splashFoam, 0.0, 0.85);
    col = mix(col, vec3(0.96, 0.99, 1.0), foam);

    // 수조 바닥 타일이 은은하게 비쳐 보이도록 반투명 알파 조절
    float alpha = clamp(0.62 + fresnel * 0.18 + foam * 0.25 + abs(vRipple) * 2.0, 0.56, 0.9);
    gl_FragColor = vec4(col, alpha);
  }
`;

const VOLUMETRIC_STEAM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // 카메라를 부드럽게 바라보는 수직 원통형 빌보드(Cylindrical Billboard)
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 up = vec3(0.0, 1.0, 0.0);
    vec4 centerWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    vec3 scale = vec3(
      length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2])),
      length(vec3(modelMatrix[1][0], modelMatrix[1][1], modelMatrix[1][2])),
      1.0
    );
    vec3 worldPos = centerWorld.xyz
      + right * position.x * scale.x
      + up * position.y * scale.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const VOLUMETRIC_STEAM_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSeed;
  uniform vec3 uSteamColor;
  uniform float uOpacityScale;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p *= 2.04;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float sway = sin(uv.y * 4.0 - uTime * 0.9 + uSeed * 6.28) * 0.08 * uv.y;
    vec2 flowUv = vec2(uv.x + sway, uv.y - uTime * 0.26);

    float n1 = fbm(flowUv * vec2(2.6, 2.1) + vec2(uSeed * 7.1, uSeed * 3.3));
    float n2 = fbm(flowUv * vec2(4.4, 3.6) - vec2(uTime * 0.14, 0.0));
    float wisp = smoothstep(0.32, 0.78, n1 * 0.65 + n2 * 0.45);

    // 좌우·상하 가장자리가 완전히 녹아 사라지는 소프트 마스크
    float horizMask = smoothstep(0.0, 0.36, uv.x) * smoothstep(1.0, 0.64, uv.x);
    float vertMask = smoothstep(0.0, 0.22, uv.y) * smoothstep(1.0, 0.28, uv.y);

    float alpha = wisp * horizMask * vertMask * 0.17 * uOpacityScale;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(uSteamColor, alpha);
  }
`;

/**
 * 전통 한옥 곡선 기와 지붕 빌더 (처마 곡선 + 기왓골 + 용마루 + 서까래)
 * 동쪽 히노끼 편백탕 정자 및 북쪽 한강 전망 누각에서 공용으로 사용
 */
export function buildHanokGiwaRoof(
  width: number,
  depth: number,
  ridgeHeight: number,
  hipRatio = 0.58
): THREE.Group {
  const roofGroup = new THREE.Group();

  const giwaDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2c323d,
    roughness: 0.72,
    metalness: 0.12,
    flatShading: true,
  });
  const ridgeTileMat = new THREE.MeshStandardMaterial({
    color: 0x3b4250,
    roughness: 0.68,
    metalness: 0.15,
  });
  const rafterWoodMat = new THREE.MeshStandardMaterial({
    color: 0x734b2c,
    roughness: 0.85,
  });

  // 지붕 곡면(처마 귀솟음 + 부드러운 오목 곡선) 버텍스 생성
  const segX = 18;
  const segZ = 12;
  const roofGeo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  roofGeo.rotateX(-Math.PI / 2);

  const pos = roofGeo.attributes.position;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const ridgeHalfW = halfW * hipRatio;

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const absZ = Math.abs(z) / halfD; // 0 (중앙 용마루) -> 1 (처마 끝)
    const sideExcess = Math.max(0, (Math.abs(x) - ridgeHalfW) / Math.max(0.01, halfW - ridgeHalfW));
    const slopeParam = Math.max(absZ, sideExcess);

    // 한옥 특유의 오목한 현수선(Catenary) 지붕 곡선
    const concave = Math.pow(1 - slopeParam, 1.55);
    // 처마 네 모서리 귀솟음(Corner Upturn)
    const cornerFactor = Math.pow(Math.abs(x) / halfW, 2.2) * Math.pow(absZ, 1.8);
    const y = concave * ridgeHeight + cornerFactor * (ridgeHeight * 0.24);
    pos.setY(i, y);
  }
  roofGeo.computeVertexNormals();

  const roofShell = new THREE.Mesh(roofGeo, giwaDarkMat);
  roofShell.castShadow = true;
  roofShell.receiveShadow = true;
  roofGroup.add(roofShell);

  // 지붕 밑면 따뜻한 목재 서까래(Rafters) & 처마 도리
  const eaveUnderside = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.92, 0.08, depth * 0.9),
    rafterWoodMat
  );
  eaveUnderside.position.y = 0.02;
  roofGroup.add(eaveUnderside);

  // 기왓골(암키와/수키와 줄무늬) 리브 배치 (전면/후면 경사)
  const ribCount = Math.max(8, Math.floor(width * 2.1));
  const slopeLen = Math.hypot(halfD * 0.96, ridgeHeight * 0.94);
  const slopeAngle = Math.atan2(ridgeHeight * 0.9, halfD);

  for (let r = 0; r < ribCount; r += 1) {
    const rx = -halfW * 0.9 + (r / (ribCount - 1)) * (width * 0.9);
    const sideFade = Math.max(0, (Math.abs(rx) - ridgeHalfW) / Math.max(0.01, halfW - ridgeHalfW));
    const localLen = slopeLen * (1 - sideFade * 0.45);
    if (localLen < 0.4) continue;

    for (const dirZ of [-1, 1]) {
      const rib = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.04, localLen, 6),
        ridgeTileMat
      );
      rib.rotation.x = Math.PI / 2 + dirZ * slopeAngle;
      rib.position.set(
        rx,
        ridgeHeight * 0.44 * (1 - sideFade * 0.4),
        dirZ * (halfD * 0.49)
      );
      roofGroup.add(rib);
    }
  }

  // 상단 용마루(Main Ridge) + 양 끝 망와/치미 장식
  const mainRidge = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.6, ridgeHalfW * 2.05), 0.2, 0.22),
    ridgeTileMat
  );
  mainRidge.position.set(0, ridgeHeight + 0.06, 0);
  mainRidge.castShadow = true;
  roofGroup.add(mainRidge);

  for (const endSign of [-1, 1]) {
    const finial = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.34, 0.24),
      ridgeTileMat
    );
    finial.position.set(endSign * (ridgeHalfW + 0.04), ridgeHeight + 0.16, 0);
    finial.rotation.z = -endSign * 0.22;
    roofGroup.add(finial);
  }

  // 처마 끝 하단 수막새(와당) 테두리
  for (const dirZ of [-1, 1]) {
    const eaveBar = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.98, 0.09, 0.11),
      ridgeTileMat
    );
    eaveBar.position.set(0, 0.04, dirZ * (halfD - 0.05));
    roofGroup.add(eaveBar);
  }

  return roofGroup;
}

export function buildStoneLantern(
  parent: THREE.Object3D,
  lanternLights: THREE.PointLight[],
  x: number,
  y: number,
  z: number
): void {
  const rockMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_ROCK_SURFACE, 1, 1),
    color: 0xe6dfd3,
    roughness: 0.88,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffdf8e });
  glowMat.toneMapped = false;

  const g = new THREE.Group();
  g.position.set(x, y, z);

  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 0.85, 8),
    rockMat
  );
  post.position.y = 0.42;
  post.castShadow = true;
  g.add(post);

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.3, 0.38), rockMat);
  box.position.y = 0.98;
  g.add(box);

  const lightCore = new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 0.22, 0.4),
    glowMat
  );
  lightCore.position.y = 0.98;
  g.add(lightCore);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.24, 6), rockMat);
  cap.position.y = 1.24;
  cap.castShadow = true;
  g.add(cap);

  const ptLight = new THREE.PointLight(0xffae42, 0.75, 5.5, 2);
  ptLight.position.set(0, 1.0, 0);
  g.add(ptLight);
  lanternLights.push(ptLight);

  parent.add(g);
}

export function createOnsenPoolsModule(
  scene: THREE.Scene,
  walkableMeshes: THREE.Mesh[],
  scrolledTextures: ScrolledTextureItem[],
  lanternLights: THREE.PointLight[]
): OnsenPoolsModule {
  const initial = MOOD_PALETTES.starlight;

  // ── 1. 외곽 숲/녹지 바닥 (북쪽 한강 수면과 겹치지 않도록 Z >= -12 범위 유지) ──
  const forestShape = new THREE.Shape();
  forestShape.moveTo(-75, -55);
  forestShape.lineTo(75, -55);
  forestShape.lineTo(75, 11.5);
  forestShape.lineTo(-75, 11.5);
  forestShape.lineTo(-75, -55);

  const innerCutout = new THREE.Path();
  innerCutout.moveTo(-14.2, -9.2);
  innerCutout.lineTo(-14.2, 8.2);
  innerCutout.lineTo(14.2, 8.2);
  innerCutout.lineTo(14.2, -9.2);
  innerCutout.lineTo(-14.2, -9.2);
  forestShape.holes.push(innerCutout);

  const forestGeo = new THREE.ShapeGeometry(forestShape);
  const fPos = forestGeo.attributes.position;
  const fUv = forestGeo.attributes.uv;
  for (let i = 0; i < fPos.count; i += 1) {
    fUv.setXY(i, fPos.getX(i) * 0.2, fPos.getY(i) * 0.2);
  }

  const outerForestFloor = new THREE.Mesh(
    forestGeo,
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_FOREST_MOSS, 1, 1),
      roughness: 0.98,
    })
  );
  outerForestFloor.rotation.x = -Math.PI / 2;
  outerForestFloor.position.y = -0.025;
  outerForestFloor.receiveShadow = true;
  scene.add(outerForestFloor);

  // ── 2. 노천탕 메인 자연석 판석 마당 (중앙 대노천탕 & 동쪽 히노끼탕 홀 타공!) ──
  const courtyardShape = new THREE.Shape();
  courtyardShape.moveTo(-15.5, -10.5);
  courtyardShape.lineTo(15.5, -10.5);
  courtyardShape.lineTo(15.5, 9.5);
  courtyardShape.lineTo(-15.5, 9.5);
  courtyardShape.lineTo(-15.5, -10.5);

  const mainBathHole = new THREE.Path();
  mainBathHole.absellipse(0, -0.5, 5.7, 4.4, 0, Math.PI * 2, true, 0);
  courtyardShape.holes.push(mainBathHole);

  const hinokiHole = new THREE.Path();
  hinokiHole.moveTo(8.4, 2.9);
  hinokiHole.lineTo(8.4, -0.9);
  hinokiHole.lineTo(12.6, -0.9);
  hinokiHole.lineTo(12.6, 2.9);
  hinokiHole.lineTo(8.4, 2.9);
  courtyardShape.holes.push(hinokiHole);

  const courtyardGeo = new THREE.ShapeGeometry(courtyardShape, 48);
  const posAttr = courtyardGeo.attributes.position;
  const uvAttr = courtyardGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i += 1) {
    uvAttr.setXY(i, posAttr.getX(i) * 0.22, posAttr.getY(i) * 0.22);
  }

  const courtyardMesh = new THREE.Mesh(
    courtyardGeo,
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_STONE_PAVING, 1, 1),
      color: 0xe6dfd4,
      roughness: 0.92,
    })
  );
  courtyardMesh.rotation.x = -Math.PI / 2;
  courtyardMesh.receiveShadow = true;
  scene.add(courtyardMesh);
  walkableMeshes.push(courtyardMesh);

  // ── 3. 커스텀 GLSL 온천수 셰이더 공유 유니폼 ──
  const sharedWaterUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(initial.onsenDeepHex) },
    uShallowColor: { value: new THREE.Color(initial.onsenShallowHex) },
    uSkyHorizon: { value: new THREE.Color(initial.skyHorizonHex) },
    uSunDirection: {
      value: new THREE.Vector3(...initial.sunDirection).normalize(),
    },
    uSunColor: { value: new THREE.Color(initial.sunColorHex) },
    uSplashPos: { value: new THREE.Vector2(0, 0.5) },
    uSplashAge: { value: 10.0 },
  };

  function makeOnsenWaterMaterial(poolMode: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: ONSEN_WATER_VERTEX_SHADER,
      fragmentShader: ONSEN_WATER_FRAGMENT_SHADER,
      uniforms: {
        uTime: sharedWaterUniforms.uTime,
        uDeepColor: sharedWaterUniforms.uDeepColor,
        uShallowColor: sharedWaterUniforms.uShallowColor,
        uSkyHorizon: sharedWaterUniforms.uSkyHorizon,
        uSunDirection: sharedWaterUniforms.uSunDirection,
        uSunColor: sharedWaterUniforms.uSunColor,
        uPoolMode: { value: poolMode },
        uSplashPos: sharedWaterUniforms.uSplashPos,
        uSplashAge: sharedWaterUniforms.uSplashAge,
      },
      transparent: true,
      depthWrite: false,
    });
  }

  // ── 4. 중앙 유자 대노천탕 (rx=5.75, rz=4.45, cz=0.5) ──
  const rx = 5.75;
  const rz = 4.45;
  const depth = 0.72;

  const poolWall = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, depth, 48, 1, true),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_ROCK_SURFACE, 8, 1),
      color: 0xd8d0c5,
      roughness: 0.9,
      side: THREE.DoubleSide,
    })
  );
  poolWall.scale.set(rx, 1, rz);
  poolWall.position.set(0, -depth / 2, 0.5);
  scene.add(poolWall);

  const poolBottom = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_BATH_TILE_TEAL, 5, 5),
      roughness: 0.58,
    })
  );
  poolBottom.rotation.x = -Math.PI / 2;
  poolBottom.scale.set(rx, rz, 1);
  poolBottom.position.set(0, -depth, 0.5);
  poolBottom.receiveShadow = true;
  scene.add(poolBottom);

  // 세분화된 원형/타원형 메쉬에 커스텀 GLSL 온천수 적용
  const mainWaterGeo = new THREE.CircleGeometry(1, 64);
  const mainWater = new THREE.Mesh(mainWaterGeo, makeOnsenWaterMaterial(0.0));
  mainWater.rotation.x = -Math.PI / 2;
  mainWater.scale.set(rx, rz, 1);
  mainWater.position.set(0, -0.05, 0.5);
  scene.add(mainWater);
  walkableMeshes.push(mainWater);

  // 자연석 바위 테두리 44개
  const rockMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_ROCK_SURFACE, 1, 1),
    color: 0xe8e2d8,
    roughness: 0.88,
  });
  for (let i = 0; i < 44; i += 1) {
    const angle = (i / 44) * Math.PI * 2 + rand(-0.04, 0.04);
    const rSize = rand(0.28, 0.52);
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(rSize, 1),
      rockMat
    );
    rock.position.set(
      Math.cos(angle) * (rx + rSize * 0.35),
      rSize * 0.32,
      0.5 + Math.sin(angle) * (rz + rSize * 0.35)
    );
    rock.scale.set(1.35, 0.68, 1.05);
    rock.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  // 중앙 바위섬 + 석등 + 대나무 시시오도시
  const islandGroup = new THREE.Group();
  islandGroup.position.set(0, 0, 0.5);

  const islandBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.75, 0.55, 16),
    rockMat
  );
  islandBase.position.y = -0.05;
  islandBase.receiveShadow = true;
  islandGroup.add(islandBase);

  for (let i = 0; i < 8; i += 1) {
    const ang = (i / 8) * Math.PI * 2;
    const subRock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.38, 0),
      rockMat
    );
    subRock.scale.set(1.2, 0.65, 1.1);
    subRock.position.set(Math.cos(ang) * 1.35, 0.12, Math.sin(ang) * 1.15);
    subRock.castShadow = true;
    islandGroup.add(subRock);
  }

  buildStoneLantern(islandGroup, lanternLights, 0, 0.22, 0);

  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0x6b8e4e,
    roughness: 0.65,
  });
  const post = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.09, 0.85, 10),
    bambooMat
  );
  post.position.set(0.75, 0.45, 0.45);
  islandGroup.add(post);

  const bambooSpoutGroup = new THREE.Group();
  bambooSpoutGroup.position.set(0.75, 0.78, 0.65);
  const spoutPipe = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 0.65, 10),
    bambooMat
  );
  spoutPipe.rotation.x = Math.PI / 2.6;
  bambooSpoutGroup.add(spoutPipe);
  islandGroup.add(bambooSpoutGroup);

  const streamTex = tileTexture(TEX_WATERFALL_STREAM, 1, 1);
  scrolledTextures.push({ tex: streamTex, vx: 0, vy: 1.5 });
  const waterStream = new THREE.Mesh(
    new THREE.PlaneGeometry(0.14, 0.72),
    new THREE.MeshBasicMaterial({
      map: streamTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  waterStream.position.set(0.75, 0.36, 0.92);
  islandGroup.add(waterStream);
  scene.add(islandGroup);

  // 탕 속에 동동 떠 있는 유자 16개 (물결 따라 부드럽게 바운스)
  const yuzuMat = new THREE.MeshStandardMaterial({
    color: 0xffa600,
    roughness: 0.42,
  });
  const yuzuLeafMat = new THREE.MeshStandardMaterial({
    color: 0x3b8f29,
    roughness: 0.65,
  });
  const floatingYuzus: Array<{ mesh: THREE.Group; phase: number }> = [];
  for (let i = 0; i < 16; i += 1) {
    const ang = (i / 16) * Math.PI * 2 + 0.2;
    const dist = 2.4 + (i % 3) * 0.92;
    const yg = new THREE.Group();
    const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), yuzuMat);
    fruit.scale.set(1.12, 0.86, 1.12);
    yg.add(fruit);
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 6), yuzuLeafMat);
    leaf.scale.set(1.6, 0.35, 0.8);
    leaf.position.set(0.03, 0.078, 0);
    yg.add(leaf);
    yg.position.set(
      Math.cos(ang) * dist,
      -0.02,
      0.5 + Math.sin(ang) * (dist * 0.76)
    );
    scene.add(yg);
    floatingYuzus.push({ mesh: yg, phase: i * 0.73 });
  }

  // ── 5. 동쪽 히노끼 편백 노천탕 (전통 한옥 곡선 기와 지붕 업그레이드!) ──
  const cx = 10.5;
  const cz = -1.0;
  const w = 4.2;
  const d = 3.8;
  const hDepth = 0.65;

  const hinokiFrameMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_HINOKI_BENCH, 2, 1),
    roughness: 0.72,
  });
  const hinokiWallMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_VERTICAL_WOOD, 3, 1),
    roughness: 0.8,
  });

  const bottom = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_BATH_TILE_SLATE, 3, 3),
      roughness: 0.55,
    })
  );
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.set(cx, -hDepth, cz);
  bottom.receiveShadow = true;
  scene.add(bottom);

  const rimTop = [
    { w: w + 0.4, d: 0.26, x: cx, z: cz - d / 2 - 0.1 },
    { w: w + 0.4, d: 0.26, x: cx, z: cz + d / 2 + 0.1 },
    { w: 0.26, d: d + 0.4, x: cx - w / 2 - 0.1, z: cz },
    { w: 0.26, d: d + 0.4, x: cx + w / 2 + 0.1, z: cz },
  ];
  for (const r of rimTop) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(r.w, 0.24, r.d),
      hinokiFrameMat
    );
    mesh.position.set(r.x, 0.08, r.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
  }

  const hinokiWater = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d, 24, 24),
    makeOnsenWaterMaterial(1.0)
  );
  hinokiWater.rotation.x = -Math.PI / 2;
  hinokiWater.position.set(cx, -0.05, cz);
  scene.add(hinokiWater);
  walkableMeshes.push(hinokiWater);

  const pillarOffsets: ReadonlyArray<[number, number]> = [
    [-2.1, -1.9],
    [2.1, -1.9],
    [-2.1, 1.9],
    [2.1, 1.9],
  ];
  for (const [px, pz] of pillarOffsets) {
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.12, 2.8, 12),
      hinokiWallMat
    );
    pillar.position.set(cx + px, 1.4, cz + pz);
    pillar.castShadow = true;
    scene.add(pillar);
  }

  // 전통 한옥 곡선 기와 사모지붕 적용
  const hinokiHanokRoof = buildHanokGiwaRoof(5.4, 5.0, 1.35, 0.22);
  hinokiHanokRoof.position.set(cx, 2.78, cz);
  scene.add(hinokiHanokRoof);

  const signMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.48),
    new THREE.MeshStandardMaterial({
      map: makeWoodenSignTexture('편백 히노끼탕', '40.5°C 솔향기 노천욕'),
      roughness: 0.7,
    })
  );
  signMesh.position.set(cx - 2.12, 2.38, cz);
  signMesh.rotation.y = -Math.PI / 2;
  scene.add(signMesh);

  for (let i = 0; i < 3; i += 1) {
    const bucket = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 0.22, 16),
      hinokiFrameMat
    );
    bucket.position.set(cx + 1.8, 0.3 + i * 0.21, cz - 1.7);
    scene.add(bucket);
  }

  // ── 6. 커스텀 GLSL 볼류메트릭 수증기 셰이더 ──
  const steamUniformsShared = {
    uTime: { value: 0 },
    uSteamColor: { value: new THREE.Color(initial.steamColorHex) },
    uOpacityScale: { value: initial.steamOpacityScale },
  };
  const steamPlaneGeo = new THREE.PlaneGeometry(1, 1);

  const steamCount = 26;
  for (let i = 0; i < steamCount; i += 1) {
    const isHinoki = i >= 20;
    const ang = (i / (isHinoki ? 6 : 20)) * Math.PI * 2 + rand(-0.2, 0.2);
    const rad = isHinoki ? rand(0.35, 1.45) : rand(1.4, 4.7);
    const bx = isHinoki ? cx + Math.cos(ang) * rad : Math.cos(ang) * rad;
    const bz = isHinoki
      ? cz + Math.sin(ang) * rad
      : 0.5 + Math.sin(ang) * (rad * 0.75);

    const sMat = new THREE.ShaderMaterial({
      vertexShader: VOLUMETRIC_STEAM_VERTEX_SHADER,
      fragmentShader: VOLUMETRIC_STEAM_FRAGMENT_SHADER,
      uniforms: {
        uTime: steamUniformsShared.uTime,
        uSeed: { value: i * 0.193 + rand(0, 1) },
        uSteamColor: steamUniformsShared.uSteamColor,
        uOpacityScale: steamUniformsShared.uOpacityScale,
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const steamQuad = new THREE.Mesh(steamPlaneGeo, sMat);
    const sw = rand(1.6, 2.5);
    const sh = rand(1.45, 2.2);
    steamQuad.scale.set(sw, sh, 1);
    steamQuad.position.set(bx, sh * 0.48, bz);
    scene.add(steamQuad);
  }

  // ── 7. 42석 온천 좌석 히트 메쉬 & 미니 트레이 배치 ──
  const bathSpots: BathSpotProps[] = [];
  const spotHitMeshes: THREE.Mesh[] = [];
  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0xd9a05b,
    roughness: 0.85,
  });
  const trayWoodMat = new THREE.MeshStandardMaterial({
    map: tileTexture(TEX_HINOKI_BENCH, 1, 1),
    roughness: 0.72,
  });

  for (const slot of STUDY_CHAIR_SLOTS) {
    if (slot.zone === 'pavilion') {
      const cushion = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.07, 0.48),
        cushionMat
      );
      cushion.position.set(slot.seatX, 0.41, slot.seatZ);
      scene.add(cushion);
    }

    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 0.45, 0.5, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.set(slot.seatX, 0.2, slot.seatZ);
    hitMesh.userData = { chairIndex: slot.index };
    scene.add(hitMesh);
    spotHitMeshes.push(hitMesh);

    const floatingTrayGroup = new THREE.Group();
    floatingTrayGroup.position.set(
      slot.deskX,
      slot.isWater ? -0.02 : slot.seatY + 0.38,
      slot.deskZ
    );
    floatingTrayGroup.rotation.y = slot.facingYaw;
    floatingTrayGroup.visible = false;

    const trayBoard = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.035, 0.26),
      trayWoodMat
    );
    floatingTrayGroup.add(trayBoard);

    const miniYuzu = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffa200, roughness: 0.45 })
    );
    miniYuzu.position.set(-0.08, 0.055, 0);
    floatingTrayGroup.add(miniYuzu);

    scene.add(floatingTrayGroup);
    bathSpots.push({
      slot,
      spotHitMesh: hitMesh,
      floatingTrayGroup,
    });
  }

  return {
    bathSpots,
    spotHitMeshes,
    bambooSpoutGroup,
    update: (dt: number, elapsed: number) => {
      sharedWaterUniforms.uTime.value = elapsed;
      if (sharedWaterUniforms.uSplashAge.value < 10.0) {
        sharedWaterUniforms.uSplashAge.value += dt;
      }
      steamUniformsShared.uTime.value = elapsed;
      bambooSpoutGroup.rotation.x = Math.sin(elapsed * 1.4) * 0.08;

      for (const fy of floatingYuzus) {
        fy.mesh.position.y = -0.02 + Math.sin(elapsed * 2.1 + fy.phase) * 0.018;
        fy.mesh.rotation.y += dt * 0.25;
      }
    },
    applyMood: (palette: MoodPalette) => {
      sharedWaterUniforms.uDeepColor.value.setHex(palette.onsenDeepHex);
      sharedWaterUniforms.uShallowColor.value.setHex(palette.onsenShallowHex);
      sharedWaterUniforms.uSkyHorizon.value.setHex(palette.skyHorizonHex);
      sharedWaterUniforms.uSunDirection.value
        .set(...palette.sunDirection)
        .normalize();
      sharedWaterUniforms.uSunColor.value.setHex(palette.sunColorHex);
      steamUniformsShared.uSteamColor.value.setHex(palette.steamColorHex);
      steamUniformsShared.uOpacityScale.value = palette.steamOpacityScale;
    },
    triggerSplashRipple: (x: number, z: number) => {
      sharedWaterUniforms.uSplashPos.value.set(x, z);
      sharedWaterUniforms.uSplashAge.value = 0.0;
    },
  };
}
