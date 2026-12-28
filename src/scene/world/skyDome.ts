import * as THREE from 'three';
import { MOOD_PALETTES, type MoodPalette } from '@/scene/world/types';

export interface SkyDomeModule {
  update: (dt: number, elapsed: number) => void;
  applyMood: (palette: MoodPalette) => void;
  setFlash: (intensity: number, color: THREE.Color) => void;
}

interface VoxelCloudEntry {
  cloud: THREE.Group;
  baseX: number;
  baseY: number;
  speed: number;
  phase: number;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uBottomColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform float uSunGlow;
  uniform float uNightFactor;
  uniform float uTime;
  uniform float uFlashIntensity;
  uniform vec3 uFlashColor;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x),
        f.y
      ),
      mix(
        mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x),
        f.y
      ),
      f.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p *= 2.03;
      a *= 0.5;
    }
    return v;
  }

  float starSegmentDist(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a;
    vec2 ba = b - a;
    float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
    return length(pa - ba * h);
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 grad;
    if (dir.y < 0.0) {
      grad = mix(uBottomColor, uHorizonColor, clamp(dir.y * 3.0 + 1.0, 0.0, 1.0));
    } else if (dir.y < 0.26) {
      grad = mix(uHorizonColor, mix(uHorizonColor, uTopColor, 0.42), dir.y / 0.26);
    } else {
      grad = mix(mix(uHorizonColor, uTopColor, 0.42), uTopColor, clamp((dir.y - 0.26) / 0.74, 0.0, 1.0));
    }

    // 화가풍 태양 / 달 디스크 및 계단식 대기 헤일로
    vec3 sunDir = normalize(uSunDirection);
    float toward = max(0.0, dot(dir, sunDir));
    float steppedDisc = floor(pow(toward, 64.0) * 5.0) / 5.0 * 0.34;
    float softHalo = pow(toward, 5.5) * 0.18;
    float crispCore = smoothstep(0.9982, 0.9994, toward) * (0.95 - uNightFactor * 0.2);
    vec3 col = grad + uSunColor * (steppedDisc + softHalo + crispCore) * uSunGlow;

    // 밤하늘 은하수(Milky Way) + 반짝이는 별무리 + 북두칠성/카시오페이아 별자리
    if (uNightFactor > 0.02 && dir.y > 0.02) {
      float elevMask = smoothstep(0.03, 0.24, dir.y);
      float nightVis = uNightFactor * elevMask;

      // 기울어진 은하수 성운 띠
      vec3 mwDir = vec3(
        dir.x * 0.78 - dir.y * 0.62,
        dir.x * 0.62 + dir.y * 0.78,
        dir.z
      );
      float band = exp(-abs(mwDir.y - 0.18) * 5.2);
      float dust1 = fbm3(dir * 6.5 + vec3(0.0, uTime * 0.002, 0.0));
      float dust2 = fbm3(dir * 14.0 + vec3(3.1, 1.7, 2.4));
      float darkLane = smoothstep(0.38, 0.68, dust2);
      float milky = band * smoothstep(0.32, 0.76, dust1) * (1.0 - darkLane * 0.45);
      vec3 mwColor = mix(vec3(0.28, 0.42, 0.78), vec3(0.76, 0.66, 0.92), dust2);
      col += mwColor * milky * 0.42 * nightVis;

      // 멀티스케일 반짝이는 배경 별들
      vec2 skyUv = vec2(atan(dir.x, -dir.z), asin(clamp(dir.y, -1.0, 1.0)));
      vec2 cell1 = floor(skyUv * 95.0);
      vec2 local1 = fract(skyUv * 95.0) - 0.5;
      float r1 = hash21(cell1);
      if (r1 > 0.968) {
        vec2 offset = vec2(hash21(cell1 + 11.3), hash21(cell1 + 27.9)) - 0.5;
        float d = length(local1 - offset * 0.55);
        float twinkle = 0.65 + 0.35 * sin(uTime * (2.0 + r1 * 5.0) + r1 * 40.0);
        float star = smoothstep(0.11, 0.01, d) * twinkle;
        vec3 starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.9, 0.72), fract(r1 * 37.0));
        col += starTint * star * 1.15 * nightVis;
      }

      vec2 cell2 = floor(skyUv * 190.0);
      vec2 local2 = fract(skyUv * 190.0) - 0.5;
      float r2 = hash21(cell2 + 91.0);
      if (r2 > 0.975) {
        float d2 = length(local2);
        float star2 = smoothstep(0.12, 0.015, d2) * (0.55 + 0.45 * sin(uTime * 3.1 + r2 * 80.0));
        col += vec3(0.86, 0.92, 1.0) * star2 * 0.65 * nightVis;
      }

      // 북쪽 하늘 시그니처 별자리 (북두칠성 스타일 + 희미한 별자리 연결선)
      vec2 p = skyUv;
      vec2 s0 = vec2(-0.56, 0.44);
      vec2 s1 = vec2(-0.44, 0.46);
      vec2 s2 = vec2(-0.33, 0.41);
      vec2 s3 = vec2(-0.22, 0.36);
      vec2 s4 = vec2(-0.19, 0.27);
      vec2 s5 = vec2(-0.07, 0.28);
      vec2 s6 = vec2(-0.08, 0.38);

      // 우측 상단 카시오페이아 W 별자리
      vec2 c0 = vec2(0.18, 0.42);
      vec2 c1 = vec2(0.25, 0.34);
      vec2 c2 = vec2(0.32, 0.39);
      vec2 c3 = vec2(0.39, 0.31);
      vec2 c4 = vec2(0.47, 0.38);

      float lineMask = 0.0;
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s0, s1)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s1, s2)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s2, s3)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s3, s4)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s4, s5)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s5, s6)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, s6, s3)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, c0, c1)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, c1, c2)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, c2, c3)));
      lineMask = max(lineMask, smoothstep(0.0032, 0.0005, starSegmentDist(p, c3, c4)));

      col += vec3(0.56, 0.74, 1.0) * lineMask * 0.16 * uNightFactor;

      float constStar = 0.0;
      vec2 stars[12];
      stars[0] = s0; stars[1] = s1; stars[2] = s2; stars[3] = s3;
      stars[4] = s4; stars[5] = s5; stars[6] = s6;
      stars[7] = c0; stars[8] = c1; stars[9] = c2; stars[10] = c3; stars[11] = c4;
      for (int i = 0; i < 12; i++) {
        vec2 dp = p - stars[i];
        float dist = length(dp);
        float core = smoothstep(0.011, 0.001, dist);
        float flare = exp(-abs(dp.x) * 280.0) * exp(-abs(dp.y) * 55.0)
                    + exp(-abs(dp.y) * 280.0) * exp(-abs(dp.x) * 55.0);
        float tw = 0.8 + 0.2 * sin(uTime * 2.5 + float(i) * 1.9);
        constStar += (core * 1.35 + flare * 0.45) * tw;
      }
      col += vec3(0.95, 0.97, 1.0) * constStar * uNightFactor;
    }

    // 불꽃놀이 폭발 시 밤하늘 은은한 산란광
    if (uFlashIntensity > 0.001) {
      float flashMask = smoothstep(0.0, 0.5, dir.y) * smoothstep(-0.2, 0.85, -dir.z);
      col += uFlashColor * uFlashIntensity * 0.22 * flashMask;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

export function createSkyDomeModule(scene: THREE.Scene): SkyDomeModule {
  const initial = MOOD_PALETTES.starlight;

  const uniforms = {
    uTopColor: { value: new THREE.Color(initial.skyTopHex) },
    uHorizonColor: { value: new THREE.Color(initial.skyHorizonHex) },
    uBottomColor: { value: new THREE.Color(initial.skyBottomHex) },
    uSunDirection: {
      value: new THREE.Vector3(...initial.sunDirection).normalize(),
    },
    uSunColor: { value: new THREE.Color(initial.sunColorHex) },
    uSunGlow: { value: initial.sunGlow },
    uNightFactor: { value: initial.nightFactor },
    uTime: { value: 0 },
    uFlashIntensity: { value: 0 },
    uFlashColor: { value: new THREE.Color(0xffb3c6) },
  };

  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });

  const skyMesh = new THREE.Mesh(
    new THREE.SphereGeometry(1200, 48, 24),
    skyMat
  );
  scene.add(skyMesh);

  // 복셀 파스텔 구름 군집 (12개)
  const cloudMat = new THREE.MeshStandardMaterial({
    color: initial.cloudTintHex,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
    transparent: true,
    opacity: 0.94,
  });

  const cloudDefs = [
    { x: -195, y: 66, z: -260, scale: 1.4, speed: 1.05 },
    { x: -130, y: 80, z: -310, scale: 1.6, speed: 0.85 },
    { x: -65, y: 58, z: -220, scale: 1.15, speed: 1.25 },
    { x: 5, y: 74, z: -270, scale: 1.45, speed: 0.95 },
    { x: 75, y: 62, z: -235, scale: 1.25, speed: 1.15 },
    { x: 145, y: 82, z: -320, scale: 1.75, speed: 0.78 },
    { x: -165, y: 72, z: -360, scale: 1.5, speed: 0.9 },
    { x: -30, y: 88, z: -370, scale: 1.7, speed: 0.72 },
    { x: 50, y: 56, z: -210, scale: 1.1, speed: 1.3 },
    { x: 120, y: 70, z: -290, scale: 1.5, speed: 0.92 },
    { x: -95, y: 64, z: -245, scale: 1.25, speed: 1.1 },
    { x: 195, y: 65, z: -255, scale: 1.35, speed: 1.0 },
  ];

  const voxelClouds: VoxelCloudEntry[] = [];
  for (let c = 0; c < cloudDefs.length; c += 1) {
    const def = cloudDefs[c];
    const cGroup = new THREE.Group();
    cGroup.position.set(def.x, def.y, def.z);

    const blockCount = 6 + (c % 3);
    for (let b = 0; b < blockCount; b += 1) {
      const bw = (4.8 + (b % 3) * 2.1) * def.scale;
      const bh = (1.9 + (b % 2) * 1.15) * def.scale;
      const bd = (4.2 + ((b + 1) % 3) * 1.7) * def.scale;
      const block = new THREE.Mesh(
        new THREE.BoxGeometry(bw, bh, bd),
        cloudMat
      );
      block.position.set(
        (b - (blockCount - 1) * 0.5) * 2.35 * def.scale,
        Math.sin(b * 1.45) * 0.75 * def.scale,
        Math.cos(b * 1.15) * 1.65 * def.scale
      );
      cGroup.add(block);
    }

    scene.add(cGroup);
    voxelClouds.push({
      cloud: cGroup,
      baseX: def.x,
      baseY: def.y,
      speed: def.speed,
      phase: c * 0.85,
    });
  }

  // 고공 여객기 & 비행운
  const airlinerGroup = new THREE.Group();
  airlinerGroup.position.set(45, 98, -310);
  airlinerGroup.rotation.y = -Math.PI / 1.7;

  const planeMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fb });
  const planeFuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.42, 6.0, 8),
    planeMat
  );
  planeFuselage.rotation.x = Math.PI / 2;
  airlinerGroup.add(planeFuselage);

  const wings = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.08, 1.3), planeMat);
  wings.position.set(0, 0, -0.35);
  airlinerGroup.add(wings);

  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 1.15), planeMat);
  tailFin.position.set(0, 0.75, -2.5);
  airlinerGroup.add(tailFin);

  const contrailMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const contrail = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.62, 66, 6),
    contrailMat
  );
  contrail.rotation.x = Math.PI / 2;
  contrail.position.set(0, 0, -35);
  airlinerGroup.add(contrail);

  scene.add(airlinerGroup);

  return {
    update: (_dt: number, elapsed: number) => {
      uniforms.uTime.value = elapsed;
      for (const vc of voxelClouds) {
        vc.cloud.position.x =
          ((vc.baseX + elapsed * vc.speed + 280) % 560) - 280;
        vc.cloud.position.y =
          vc.baseY + Math.sin(elapsed * 0.35 + vc.phase) * 0.75;
      }
      airlinerGroup.position.x = ((elapsed * 4.2 + 200) % 420) - 210;
    },
    applyMood: (palette: MoodPalette) => {
      uniforms.uTopColor.value.setHex(palette.skyTopHex);
      uniforms.uHorizonColor.value.setHex(palette.skyHorizonHex);
      uniforms.uBottomColor.value.setHex(palette.skyBottomHex);
      uniforms.uSunDirection.value
        .set(...palette.sunDirection)
        .normalize();
      uniforms.uSunColor.value.setHex(palette.sunColorHex);
      uniforms.uSunGlow.value = palette.sunGlow;
      uniforms.uNightFactor.value = palette.nightFactor;

      cloudMat.color.setHex(palette.cloudTintHex);
      cloudMat.opacity = palette.nightFactor > 0.7 ? 0.42 : 0.94;
      contrailMat.opacity = palette.nightFactor > 0.7 ? 0.16 : 0.52;
    },
    setFlash: (intensity: number, color: THREE.Color) => {
      uniforms.uFlashIntensity.value = intensity;
      uniforms.uFlashColor.value.copy(color);
    },
  };
}
