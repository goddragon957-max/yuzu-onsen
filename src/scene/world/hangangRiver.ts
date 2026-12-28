import * as THREE from 'three';
import {
  MOOD_PALETTES,
  type FireworkLightState,
  type MoodPalette,
} from '@/scene/world/types';

export interface HangangRiverModule {
  update: (
    dt: number,
    elapsed: number,
    trainX: number,
    firework: FireworkLightState
  ) => void;
  applyMood: (palette: MoodPalette) => void;
}

const RIVER_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldPos;
  varying float vWaveHeight;

  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // 4-octave layered Gerstner-style gentle Han River swells
    float w1 = sin(wp.x * 0.055 + wp.z * 0.032 + uTime * 1.15) * 0.11;
    float w2 = cos(wp.x * 0.095 - wp.z * 0.068 + uTime * 1.45) * 0.065;
    float w3 = sin(wp.x * 0.18 + wp.z * 0.14 - uTime * 1.9) * 0.035;
    float w4 = cos(wp.z * 0.26 - wp.x * 0.08 + uTime * 2.2) * 0.025;
    float disp = w1 + w2 + w3 + w4;
    wp.y += disp;
    vWorldPos = wp.xyz;
    vWaveHeight = disp;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RIVER_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyTop;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uNightFactor;
  uniform float uSunsetFactor;
  uniform float uTrainX;
  uniform float uTrainReflectIntensity;
  uniform vec3 uFireworkPos;
  uniform vec3 uFireworkColor;
  uniform float uFireworkIntensity;

  varying vec3 vWorldPos;
  varying float vWaveHeight;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.12);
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

    // 멀티스케일 물결 노멀 섭동 (선명한 윤슬 + 잔물결)
    float n1 = vnoise(p * 0.24 + vec2(uTime * 0.32, uTime * 0.18));
    float n2 = vnoise(p * 0.62 - vec2(uTime * 0.42, -uTime * 0.24));
    float n3 = vnoise(p * 1.45 + vec2(uTime * 0.55, uTime * 0.35));
    float nx = (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.12 + (n3 - 0.5) * 0.08;
    float nz = (n2 - 0.5) * 0.18 + (n3 - 0.5) * 0.10 + sin(p.x * 0.18 + uTime * 1.6) * 0.04;
    vec3 N = normalize(vec3(nx, 1.0, nz));

    vec3 V = normalize(cameraPosition - vWorldPos);
    float NoV = clamp(dot(N, V), 0.0, 1.0);
    // 프레넬 하늘 반사 (낮은 시선각일수록 하늘색 반사가 강해짐)
    float fresnel = 0.06 + 0.88 * pow(1.0 - NoV, 3.6);

    // 수심 그라데이션 (강변 제방 근처는 얕고 밝은 에메랄드, 강 중앙은 깊은 블루-틸)
    float shoreDist = abs(vWorldPos.z - (-15.2));
    float shallowFactor = exp(-shoreDist * 0.045);
    vec3 baseWater = mix(uDeepColor, uShallowColor, clamp(shallowFactor + vWaveHeight * 1.4, 0.0, 1.0));

    vec3 R = reflect(-V, N);
    vec3 skyReflect = mix(uSkyHorizon, uSkyTop, clamp(R.y * 1.6, 0.0, 1.0));
    vec3 col = mix(baseWater, skyReflect, clamp(fresnel * 0.72, 0.0, 0.88));

    // 태양 / 달 정반사 윤슬 (Sparkling Specular Glitter Path)
    vec3 L = normalize(uSunDirection);
    vec3 H = normalize(L + V);
    float NoH = max(0.0, dot(N, H));
    float broadSpec = pow(NoH, 36.0) * (0.45 + uSunsetFactor * 0.55);
    float crispGlint = pow(NoH, 240.0) * (1.25 + uSunsetFactor * 1.15);
    float sparkleMask = smoothstep(0.56, 0.86, n3 * 0.65 + n2 * 0.35);
    col += uSunColor * (broadSpec + crispGlint * (0.65 + sparkleMask * 1.35)) * (1.0 - uNightFactor * 0.45);

    // 제방 주변 & 한강철교 교각 주변 물거품 림 (Shoreline & Pier Foam)
    float shoreWave = sin(shoreDist * 1.9 - uTime * 2.6 + n1 * 4.5) * 0.5 + 0.5;
    float shoreFoam = smoothstep(3.4, 0.1, shoreDist) * smoothstep(0.32, 0.78, shoreWave * 0.65 + n2 * 0.55);
    float pierZDist = abs(vWorldPos.z - (-165.0));
    float pierSpacing = mod(vWorldPos.x + 14.0, 28.0) - 14.0;
    float pierRing = length(vec2(pierSpacing, pierZDist * 0.75));
    float pierFoam = smoothstep(5.8, 2.2, pierRing) * smoothstep(0.35, 0.75, n2 + sin(uTime * 2.1 - pierRing) * 0.25);
    col = mix(col, uFoamColor, clamp(shoreFoam * 0.62 + pierFoam * 0.52, 0.0, 0.78));

    // 한강 철교 위 전철 통과 시 창문 황금빛 수면 반사 컬럼
    if (uTrainReflectIntensity > 0.01 && vWorldPos.z > -166.0 && vWorldPos.z < -24.0) {
      float dxTrain = abs(vWorldPos.x - uTrainX);
      // 4량 편성 길이(~64m)에 맞춘 창문 패턴 반사
      float trainSpan = smoothstep(35.0, 24.0, dxTrain);
      float zFade = smoothstep(-166.0, -155.0, vWorldPos.z) * smoothstep(-28.0, -148.0, vWorldPos.z);
      float windowStripe = 0.55 + 0.45 * sin((vWorldPos.x - uTrainX) * 2.1 + n2 * 3.0);
      float rippleBreak = smoothstep(0.28, 0.85, n3 * 0.7 + n1 * 0.3 + sin(vWorldPos.z * 0.55 + uTime * 3.8) * 0.2);
      float reflStrength = trainSpan * zFade * windowStripe * rippleBreak * uTrainReflectIntensity;
      vec3 trainGlow = mix(vec3(1.0, 0.85, 0.52), vec3(1.0, 0.78, 0.36), uNightFactor);
      col += trainGlow * reflStrength * (0.28 + uNightFactor * 0.95 + uSunsetFactor * 0.45);
    }

    // 야간 여의도 빌딩 스카이라인 은은한 수면 반사
    if (uNightFactor > 0.2 && vWorldPos.z < -120.0) {
      float cityBand = smoothstep(-120.0, -320.0, vWorldPos.z) * smoothstep(220.0, 30.0, abs(vWorldPos.x));
      float cityTwinkle = smoothstep(0.45, 0.88, n2 * 0.6 + sin(vWorldPos.x * 0.14 + uTime * 1.3) * 0.25 + 0.25);
      col += vec3(0.95, 0.76, 0.46) * cityBand * cityTwinkle * 0.24 * uNightFactor;
    }

    // 밤하늘 불꽃놀이 컬러 수면 반사
    if (uFireworkIntensity > 0.01) {
      float fwDist = length(vWorldPos.xz - uFireworkPos.xz);
      float fwSpread = exp(-fwDist * 0.022) * smoothstep(0.3, 0.88, n3 * 0.7 + n2 * 0.4);
      col += uFireworkColor * fwSpread * uFireworkIntensity * 0.85;
    }

    // 원경 선형 안개(THREE.Fog)와 완벽 일치하는 거리 안개 블렌딩
    float camDist = length(cameraPosition - vWorldPos);
    float fogFactor = smoothstep(uFogNear, uFogFar, camDist);
    col = mix(col, uFogColor, fogFactor);

    gl_FragColor = vec4(col, 0.97);
  }
`;

export function createHangangRiverModule(
  scene: THREE.Scene
): HangangRiverModule {
  const initial = MOOD_PALETTES.starlight;

  const uniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color(initial.riverDeepHex) },
    uShallowColor: { value: new THREE.Color(initial.riverShallowHex) },
    uFoamColor: { value: new THREE.Color(initial.riverFoamHex) },
    uSkyHorizon: { value: new THREE.Color(initial.skyHorizonHex) },
    uSkyTop: { value: new THREE.Color(initial.skyTopHex) },
    uSunDirection: {
      value: new THREE.Vector3(...initial.sunDirection).normalize(),
    },
    uSunColor: { value: new THREE.Color(initial.sunColorHex) },
    uFogColor: { value: new THREE.Color(initial.fogHex) },
    uFogNear: { value: initial.fogNear },
    uFogFar: { value: initial.fogFar },
    uNightFactor: { value: initial.nightFactor },
    uSunsetFactor: { value: initial.sunsetFactor },
    uTrainX: { value: 0 },
    uTrainReflectIntensity: { value: 0.4 },
    uFireworkPos: { value: new THREE.Vector3(0, 20, -120) },
    uFireworkColor: { value: new THREE.Color(0xffb3c6) },
    uFireworkIntensity: { value: 0 },
  };

  const riverMat = new THREE.ShaderMaterial({
    vertexShader: RIVER_VERTEX_SHADER,
    fragmentShader: RIVER_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
  });

  // 세분화된 버텍스 격자로 파도 변위를 부드럽게 표현
  const riverGeo = new THREE.PlaneGeometry(680, 420, 128, 84);
  const riverMesh = new THREE.Mesh(riverGeo, riverMat);
  riverMesh.rotation.x = -Math.PI / 2;
  riverMesh.position.set(0, -2.15, -210);
  scene.add(riverMesh);

  // 한강을 헤엄치는 청둥오리 가족 (V자 대형 5마리 + 미세 물결 링)
  const ducksGroup = new THREE.Group();
  ducksGroup.position.set(-16, -2.08, -32);

  const duckHeadMat = new THREE.MeshStandardMaterial({
    color: 0x1d5e39,
    roughness: 0.48,
  });
  const duckBillMat = new THREE.MeshStandardMaterial({
    color: 0xffa600,
    roughness: 0.4,
  });
  const duckBodyMat = new THREE.MeshStandardMaterial({
    color: 0x61412b,
    roughness: 0.82,
  });
  const wakeMat = new THREE.MeshBasicMaterial({
    color: 0xeef6fa,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });

  const duckOffsets: ReadonlyArray<[number, number]> = [
    [0, 0],
    [-1.7, 1.35],
    [1.7, 1.45],
    [-3.2, 2.8],
    [3.1, 2.9],
  ];

  const duckMeshes: THREE.Group[] = [];
  for (let d = 0; d < duckOffsets.length; d += 1) {
    const [dx, dz] = duckOffsets[d];
    const duck = new THREE.Group();
    duck.position.set(dx, 0, dz);
    const scale = d === 0 ? 0.72 : 0.56;
    duck.scale.set(scale, scale, scale);

    const dBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 10, 8),
      duckBodyMat
    );
    dBody.scale.set(0.85, 0.65, 1.28);
    duck.add(dBody);

    const dHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 8),
      duckHeadMat
    );
    dHead.position.set(0, 0.25, 0.28);
    duck.add(dHead);

    const dBill = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.06, 0.18),
      duckBillMat
    );
    dBill.position.set(0, 0.22, 0.44);
    duck.add(dBill);

    const wake = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.48, 14),
      wakeMat
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.y = -0.05;
    duck.add(wake);

    ducksGroup.add(duck);
    duckMeshes.push(duck);
  }
  scene.add(ducksGroup);

  return {
    update: (
      _dt: number,
      elapsed: number,
      trainX: number,
      firework: FireworkLightState
    ) => {
      uniforms.uTime.value = elapsed;
      uniforms.uTrainX.value = trainX;

      // 전철이 다리 중앙 구간을 지날 때 수면 반사 자연스럽게 증폭
      const inBridgeSpan = Math.max(0, 1 - Math.abs(trainX) / 165);
      uniforms.uTrainReflectIntensity.value = inBridgeSpan;

      if (firework.active) {
        uniforms.uFireworkPos.value.copy(firework.pos);
        uniforms.uFireworkColor.value.copy(firework.color);
        uniforms.uFireworkIntensity.value = firework.intensity;
      } else {
        uniforms.uFireworkIntensity.value = 0;
      }

      ducksGroup.position.x = -16 + Math.sin(elapsed * 0.16) * 4.5;
      ducksGroup.position.z = -32 + Math.cos(elapsed * 0.11) * 1.8;
      ducksGroup.rotation.y = Math.cos(elapsed * 0.16) * 0.35;
      for (let i = 0; i < duckMeshes.length; i += 1) {
        duckMeshes[i].position.y = Math.sin(elapsed * 2.2 + i * 0.9) * 0.04;
      }
    },
    applyMood: (palette: MoodPalette) => {
      uniforms.uDeepColor.value.setHex(palette.riverDeepHex);
      uniforms.uShallowColor.value.setHex(palette.riverShallowHex);
      uniforms.uFoamColor.value.setHex(palette.riverFoamHex);
      uniforms.uSkyHorizon.value.setHex(palette.skyHorizonHex);
      uniforms.uSkyTop.value.setHex(palette.skyTopHex);
      uniforms.uSunDirection.value
        .set(...palette.sunDirection)
        .normalize();
      uniforms.uSunColor.value.setHex(palette.sunColorHex);
      uniforms.uFogColor.value.setHex(palette.fogHex);
      uniforms.uFogNear.value = palette.fogNear;
      uniforms.uFogFar.value = palette.fogFar;
      uniforms.uNightFactor.value = palette.nightFactor;
      uniforms.uSunsetFactor.value = palette.sunsetFactor;
    },
  };
}
