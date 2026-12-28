import * as THREE from 'three';
import {
  MOOD_PALETTES,
  type FireworkLightState,
  type MoodPalette,
} from '@/scene/world/types';

export interface WildlifeAndEffectsModule {
  windChimeHitMesh: THREE.Mesh;
  windChimePaper: THREE.Mesh;
  weatherParticles: THREE.Points;
  update: (dt: number, elapsed: number, now: number) => void;
  applyMood: (palette: MoodPalette) => void;
  getFireworkLightState: () => FireworkLightState;
  ringWindChime: () => void;
}

const FIREWORK_VERTEX_SHADER = /* glsl */ `
  uniform float uAge;
  uniform float uMaxLife;
  uniform float uPointScale;
  attribute vec3 aVelocity;
  attribute float aPhase;
  attribute float aTrailOffset;
  varying float vLife;
  varying float vTrail;
  varying float vPhase;

  void main() {
    float effAge = max(0.0, uAge - aTrailOffset);
    float progress = clamp(effAge / uMaxLife, 0.0, 1.0);
    // 공기 저항(exponential drag) + 중력 낙하 곡선
    float drag = 1.0 - exp(-effAge * 1.45);
    vec3 offset = aVelocity * (drag * 1.18) + vec3(0.0, -4.6 * effAge * effAge, 0.0);
    vec4 mvPos = modelViewMatrix * vec4(position + offset, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float fade = smoothstep(0.0, 0.08, progress) * (1.0 - smoothstep(0.42, 1.0, progress));
    float trailWeight = 1.0 - aTrailOffset * 2.1;
    vLife = fade * max(0.15, trailWeight);
    vTrail = aTrailOffset;
    vPhase = aPhase;

    float size = uPointScale * (0.55 + 0.75 * max(0.0, trailWeight)) * (1.0 - progress * 0.45);
    gl_PointSize = clamp(size * (140.0 / max(10.0, -mvPos.z)), 1.5, 22.0);
  }
`;

const FIREWORK_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uPrimaryColor;
  uniform vec3 uSecondaryColor;
  uniform float uTime;
  varying float vLife;
  varying float vTrail;
  varying float vPhase;

  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;

    float core = smoothstep(0.5, 0.04, d);
    float sparkle = 0.65 + 0.35 * sin(uTime * 18.0 + vPhase * 42.0);
    vec3 col = mix(uPrimaryColor, uSecondaryColor, clamp(vTrail * 2.8, 0.0, 1.0));
    col = mix(col, vec3(1.0, 0.98, 0.92), core * 0.55);

    float alpha = core * vLife * sparkle;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(col * 1.5, alpha);
  }
`;

interface FireworkShell {
  points: THREE.Points;
  uniforms: {
    uAge: { value: number };
    uMaxLife: { value: number };
    uPointScale: { value: number };
    uPrimaryColor: { value: THREE.Color };
    uSecondaryColor: { value: THREE.Color };
    uTime: { value: number };
  };
  age: number;
  maxLife: number;
  cooldown: number;
  color: THREE.Color;
}

function createFireworkShell(seedOffset: number): FireworkShell {
  const rays = 72;
  const trailSteps = 5;
  const total = rays * trailSteps;

  const positions = new Float32Array(total * 3);
  const velocities = new Float32Array(total * 3);
  const phases = new Float32Array(total);
  const trailOffsets = new Float32Array(total);

  let ptr = 0;
  for (let r = 0; r < rays; r += 1) {
    // 피보나치 구면 분포 + 미세 랜덤 섭동으로 풍성한 국화꽃 불꽃 형태
    const phi = Math.acos(1 - (2 * (r + 0.5)) / rays);
    const theta = Math.PI * (1 + Math.sqrt(5)) * r + seedOffset;
    const speed = 12.5 + (r % 5) * 1.85 + Math.random() * 2.8;
    const vx = Math.sin(phi) * Math.cos(theta) * speed;
    const vy = Math.cos(phi) * speed + 2.2;
    const vz = Math.sin(phi) * Math.sin(theta) * speed;
    const ph = Math.random();

    for (let t = 0; t < trailSteps; t += 1) {
      positions[ptr * 3] = 0;
      positions[ptr * 3 + 1] = 0;
      positions[ptr * 3 + 2] = 0;
      velocities[ptr * 3] = vx;
      velocities[ptr * 3 + 1] = vy;
      velocities[ptr * 3 + 2] = vz;
      phases[ptr] = ph;
      trailOffsets[ptr] = t * 0.065;
      ptr += 1;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aVelocity', new THREE.BufferAttribute(velocities, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aTrailOffset', new THREE.BufferAttribute(trailOffsets, 1));

  const primary = new THREE.Color(0xff7b9c);
  const secondary = new THREE.Color(0xffe184);
  const uniforms = {
    uAge: { value: 0 },
    uMaxLife: { value: 2.6 },
    uPointScale: { value: 11.5 },
    uPrimaryColor: { value: primary.clone() },
    uSecondaryColor: { value: secondary.clone() },
    uTime: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: FIREWORK_VERTEX_SHADER,
    fragmentShader: FIREWORK_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  return {
    points,
    uniforms,
    age: 0.4 + seedOffset * 0.7,
    maxLife: 2.6,
    cooldown: 0,
    color: primary,
  };
}

export function createWildlifeAndEffectsModule(
  scene: THREE.Scene
): WildlifeAndEffectsModule {
  const initial = MOOD_PALETTES.starlight;

  // ── 1. 계절별 대기 파티클 (눈송이 / 벚꽃잎 / 단풍 / 별빛 먼지) ──
  const pCount = 340;
  const pPositions = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i += 1) {
    pPositions[i * 3] = (Math.random() - 0.5) * 38;
    pPositions[i * 3 + 1] = Math.random() * 15 + 0.5;
    pPositions[i * 3 + 2] = (Math.random() - 0.5) * 30;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));

  const pMat = new THREE.PointsMaterial({
    color: initial.particleColorHex,
    size: initial.particleSize,
    transparent: true,
    opacity: initial.particleOpacity,
    depthWrite: false,
  });
  const weatherParticles = new THREE.Points(pGeo, pMat);
  scene.add(weatherParticles);

  // ── 2. 한강 상공을 유유히 선회하는 갈매기/산새 무리 (8마리) ──
  const birdsGroup = new THREE.Group();
  const birdMat = new THREE.MeshBasicMaterial({
    color: 0x3a404a,
    side: THREE.DoubleSide,
  });
  for (let i = 0; i < 8; i += 1) {
    const bird = new THREE.Group();
    bird.userData = {
      offset: i * ((Math.PI * 2) / 8),
      speed: 0.24 + (i % 3) * 0.03,
      rX: 28 + i * 2.2,
      rZ: 20 + i * 1.6,
      baseY: 16 + (i % 4) * 2.2,
    };

    const bBody = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.32, 4),
      birdMat
    );
    bBody.rotation.x = Math.PI / 2;
    bird.add(bBody);

    const wingGeo = new THREE.PlaneGeometry(0.32, 0.12);
    const wingL = new THREE.Mesh(wingGeo, birdMat);
    wingL.position.set(-0.18, 0.02, 0);
    wingL.name = 'wingL';
    bird.add(wingL);

    const wingR = new THREE.Mesh(wingGeo, birdMat);
    wingR.position.set(0.18, 0.02, 0);
    wingR.name = 'wingR';
    bird.add(wingR);

    birdsGroup.add(bird);
  }
  scene.add(birdsGroup);

  // ── 3. 노을·밤 전용 반딧불이 (낮에는 숨겨서 화면 노이즈 제거!) ──
  const ffCount = 42;
  const ffGeo = new THREE.SphereGeometry(0.036, 6, 6);
  const ffMat = new THREE.MeshBasicMaterial({
    color: 0xecff78,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  ffMat.toneMapped = false;
  const firefliesMesh = new THREE.InstancedMesh(ffGeo, ffMat, ffCount);
  firefliesMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  firefliesMesh.visible = false;

  const ffDummy = new THREE.Object3D();
  const ffData: Array<{
    baseX: number;
    baseY: number;
    baseZ: number;
    phase: number;
    speed: number;
  }> = [];

  for (let i = 0; i < ffCount; i += 1) {
    const ang = (i / ffCount) * Math.PI * 2;
    const dist = 7.2 + Math.random() * 6.5;
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist * 0.72;
    const by = 0.45 + Math.random() * 1.65;
    ffDummy.position.set(bx, by, bz);
    ffDummy.updateMatrix();
    firefliesMesh.setMatrixAt(i, ffDummy.matrix);
    ffData.push({
      baseX: bx,
      baseY: by,
      baseZ: bz,
      phase: Math.random() * Math.PI * 2,
      speed: 0.75 + Math.random() * 0.7,
    });
  }
  scene.add(firefliesMesh);

  // ── 4. 처마 밑 고요 풍경 (Wind Chime) ──
  const chimeGroup = new THREE.Group();
  chimeGroup.position.set(0, 3.2, -6.95);

  const bell = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.11, 12, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0x9e8054,
      roughness: 0.45,
      metalness: 0.7,
    })
  );
  bell.rotation.x = Math.PI;
  chimeGroup.add(bell);

  const stringMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.004, 0.004, 0.45, 4),
    new THREE.MeshBasicMaterial({ color: 0x333333 })
  );
  stringMesh.position.y = -0.22;
  chimeGroup.add(stringMesh);

  const windChimePaper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.075, 0.28),
    new THREE.MeshBasicMaterial({ color: 0xfff0dd, side: THREE.DoubleSide })
  );
  windChimePaper.position.set(0, -0.42, 0);
  chimeGroup.add(windChimePaper);

  const windChimeHitMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 8, 8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  windChimeHitMesh.position.y = -0.25;
  windChimeHitMesh.userData = { type: 'wind_chime' };
  chimeGroup.add(windChimeHitMesh);
  scene.add(chimeGroup);

  // ── 5. 밤하늘 유성우 (별똥별) ──
  const starCount = 28;
  const starMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.22, 0.22, 0.22),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    starCount
  );
  starMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  starMesh.visible = false;
  scene.add(starMesh);

  const starState = {
    active: false,
    startTime: 0,
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
    nextTime: 0,
  };
  const starDummy = new THREE.Object3D();

  // ── 6. 밤하늘 소원 풍등 무리 (16개) ──
  const lanternsGroup = new THREE.Group();
  const lanternMat = new THREE.MeshBasicMaterial({
    color: 0xffa630,
    transparent: true,
    opacity: 0.88,
  });
  lanternMat.toneMapped = false;

  for (let i = 0; i < 16; i += 1) {
    const lantern = new THREE.Group();
    const baseX = (Math.random() - 0.5) * 56;
    const baseZ = -34 - Math.random() * 42;
    const baseY = 5 + Math.random() * 24;
    lantern.userData = {
      baseX,
      baseY,
      baseZ,
      speed: 0.42 + Math.random() * 0.42,
      rotSpeed: 0.22 + Math.random() * 0.28,
    };

    lantern.add(
      new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.19, 0.46, 6), lanternMat)
    );
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    core.position.y = -0.05;
    lantern.add(core);

    lantern.position.set(baseX, baseY, baseZ);
    lanternsGroup.add(lantern);
  }
  lanternsGroup.visible = false;
  scene.add(lanternsGroup);

  // ── 7. 커스텀 GLSL 불꽃놀이 3연발 파티클 & 트레일 시스템 (한강 야경 위 폭발!) ──
  const fireworksGroup = new THREE.Group();
  fireworksGroup.visible = false;
  scene.add(fireworksGroup);

  const fireworkColors = [
    [0xff6b9d, 0xffe082], // 로즈 핑크 -> 골드
    [0x48dbfb, 0xc7ecee], // 스카이 시안 -> 화이트
    [0xffbe76, 0xff7979], // 선셋 골드 -> 코랄
    [0xa29bfe, 0xffeaa7], // 라벤더 -> 크림
    [0x55efc4, 0xfef08a], // 민트 -> 레몬
  ];

  const shellAnchors: ReadonlyArray<[number, number, number]> = [
    [-28, 32, -125],
    [22, 37, -135],
    [0, 29, -112],
  ];

  const shells: FireworkShell[] = shellAnchors.map((pos, idx) => {
    const shell = createFireworkShell(idx * 1.15);
    shell.points.position.set(pos[0], pos[1], pos[2]);
    const pair = fireworkColors[idx % fireworkColors.length];
    shell.uniforms.uPrimaryColor.value.setHex(pair[0]);
    shell.uniforms.uSecondaryColor.value.setHex(pair[1]);
    shell.color.setHex(pair[0]);
    fireworksGroup.add(shell.points);
    return shell;
  });

  const fireworksFlashLight = new THREE.PointLight(0xffa07a, 0, 110, 2);
  fireworksFlashLight.position.set(0, 32, -120);
  scene.add(fireworksFlashLight);

  let currentNightFactor = initial.nightFactor;
  let currentSunsetFactor = initial.sunsetFactor;
  let chimeKick = 0;

  const activeFireworkState: FireworkLightState = {
    active: false,
    pos: new THREE.Vector3(0, 32, -120),
    color: new THREE.Color(0xff7b9c),
    intensity: 0,
  };

  return {
    windChimeHitMesh,
    windChimePaper,
    weatherParticles,
    update: (dt: number, elapsed: number, now: number) => {
      // 1. 계절 파티클 낙하
      const posAttr = weatherParticles.geometry.getAttribute(
        'position'
      ) as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i += 1) {
        let y = posAttr.getY(i) - dt * 0.72;
        let x = posAttr.getX(i) + Math.sin(elapsed * 0.9 + i) * dt * 0.22;
        if (y < 0.2) {
          y = 14.5;
          x = (Math.random() - 0.5) * 38;
        }
        posAttr.setXY(i, x, y);
      }
      posAttr.needsUpdate = true;

      // 2. 한강 갈매기/산새 선회
      const birds = birdsGroup.children;
      for (let i = 0; i < birds.length; i += 1) {
        const b = birds[i];
        const u = b.userData as {
          offset: number;
          speed: number;
          rX: number;
          rZ: number;
          baseY: number;
        };
        const angle = elapsed * u.speed + u.offset;
        b.position.x = Math.cos(angle) * u.rX;
        b.position.z = -38 + Math.sin(angle) * u.rZ;
        b.position.y = u.baseY + Math.sin(elapsed * 0.8 + i) * 0.9;
        b.rotation.y = -angle + Math.PI / 2;

        const flap = Math.sin(elapsed * 6.8 + i * 1.4) * 0.45;
        const wL = b.getObjectByName('wingL');
        const wR = b.getObjectByName('wingR');
        if (wL) wL.rotation.z = flap;
        if (wR) wR.rotation.z = -flap;
      }

      // 3. 반딧불이 (노을·밤에만 부드럽게 유영)
      if (firefliesMesh.visible) {
        for (let i = 0; i < ffData.length; i += 1) {
          const fd = ffData[i];
          const t = elapsed * fd.speed + fd.phase;
          const x = fd.baseX + Math.sin(t * 0.85) * 0.65;
          const y = fd.baseY + Math.sin(t * 1.35) * 0.35;
          const z = fd.baseZ + Math.cos(t * 0.78) * 0.65;
          const s = Math.max(0.18, 0.72 + Math.sin(t * 4.2) * 0.38);
          ffDummy.position.set(x, y, z);
          ffDummy.scale.set(s, s, s);
          ffDummy.updateMatrix();
          firefliesMesh.setMatrixAt(i, ffDummy.matrix);
        }
        firefliesMesh.instanceMatrix.needsUpdate = true;
      }

      // 4. 풍경 단작 흔들림
      chimeKick = Math.max(0, chimeKick - dt * 0.9);
      windChimePaper.rotation.z =
        Math.sin(elapsed * 3.4) * (0.14 + chimeKick * 0.55) +
        Math.cos(elapsed * 1.7) * 0.06;
      windChimePaper.rotation.x = Math.sin(elapsed * 2.1) * 0.1;

      // 5. 밤하늘 유성우
      const isNight = currentNightFactor > 0.7;
      if (isNight) {
        if (!starState.active && now > starState.nextTime) {
          starState.active = true;
          starState.startTime = now;
          starState.from.set(
            -45 + Math.random() * 90,
            46 + Math.random() * 20,
            -160 - Math.random() * 60
          );
          starState.to
            .copy(starState.from)
            .add(new THREE.Vector3(-34 - Math.random() * 18, -18, 12));
          starMesh.visible = true;
        }
        if (starState.active) {
          const progress = (now - starState.startTime) / 1150;
          if (progress >= 1.0) {
            starState.active = false;
            starMesh.visible = false;
            starState.nextTime = now + 9000 + Math.random() * 12000;
          } else {
            for (let i = 0; i < starCount; i += 1) {
              const t = Math.max(0, Math.min(1, progress - i * 0.011));
              starDummy.position
                .copy(starState.from)
                .lerp(starState.to, t);
              const s = (1 - i / starCount) * 0.95;
              starDummy.scale.set(s, s, s * 2.4);
              starDummy.lookAt(starState.to);
              starDummy.updateMatrix();
              starMesh.setMatrixAt(i, starDummy.matrix);
            }
            starMesh.instanceMatrix.needsUpdate = true;
          }
        }
      } else {
        starMesh.visible = false;
      }

      // 6. 소원 풍등 상승
      if (lanternsGroup.visible) {
        for (const l of lanternsGroup.children) {
          const u = l.userData as {
            baseX: number;
            baseY: number;
            baseZ: number;
            speed: number;
            rotSpeed: number;
          };
          l.position.y += u.speed * dt;
          l.rotation.y += u.rotSpeed * dt;
          l.position.x = u.baseX + Math.sin(elapsed * 0.55 + u.baseY) * 0.9;
          if (l.position.y > 38) {
            l.position.y = 4.5;
            u.baseX = (Math.random() - 0.5) * 56;
            l.position.x = u.baseX;
          }
        }
      }

      // 7. 커스텀 GLSL 불꽃놀이 3연발 갱신 + 수면/하늘 반사광 연동
      activeFireworkState.active = false;
      activeFireworkState.intensity = 0;
      if (fireworksGroup.visible) {
        let brightest = 0;
        for (let i = 0; i < shells.length; i += 1) {
          const sh = shells[i];
          sh.uniforms.uTime.value = elapsed;

          if (sh.cooldown > 0) {
            sh.cooldown -= dt;
            sh.points.visible = false;
            continue;
          }

          sh.points.visible = true;
          sh.age += dt;
          sh.uniforms.uAge.value = sh.age;

          if (sh.age >= sh.maxLife) {
            sh.age = 0;
            sh.cooldown = 0.6 + Math.random() * 1.6;
            const pair =
              fireworkColors[Math.floor(Math.random() * fireworkColors.length)];
            sh.uniforms.uPrimaryColor.value.setHex(pair[0]);
            sh.uniforms.uSecondaryColor.value.setHex(pair[1]);
            sh.color.setHex(pair[0]);
            sh.points.position.set(
              (Math.random() - 0.5) * 78,
              28 + Math.random() * 14,
              -108 - Math.random() * 44
            );
          } else {
            const p = sh.age / sh.maxLife;
            const flash = Math.sin(Math.min(1, p * 2.2) * Math.PI) * (1 - p);
            if (flash > brightest) {
              brightest = flash;
              activeFireworkState.active = true;
              activeFireworkState.pos.copy(sh.points.position);
              activeFireworkState.color.copy(sh.color);
              activeFireworkState.intensity = flash;
            }
          }
        }

        fireworksFlashLight.color.copy(activeFireworkState.color);
        fireworksFlashLight.position.copy(activeFireworkState.pos);
        fireworksFlashLight.intensity = activeFireworkState.intensity * 3.0;
      } else {
        fireworksFlashLight.intensity = 0;
      }

      // 노을 시 반딧불이 투명도 미세 조정
      if (firefliesMesh.visible) {
        ffMat.opacity = currentNightFactor > 0.7 ? 0.85 : 0.42 * currentSunsetFactor;
      }
    },
    applyMood: (palette: MoodPalette) => {
      currentNightFactor = palette.nightFactor;
      currentSunsetFactor = palette.sunsetFactor;

      pMat.color.setHex(palette.particleColorHex);
      pMat.size = palette.particleSize;
      pMat.opacity = palette.particleOpacity;

      const isNight = palette.nightFactor > 0.7;
      const showFireflies = isNight || palette.sunsetFactor > 0.75;
      firefliesMesh.visible = showFireflies;
      lanternsGroup.visible = isNight;
      fireworksGroup.visible = isNight;
      birdsGroup.visible = !isNight;
      if (isNight) {
        // 야경 전환 즉시 풍성한 불꽃이 밤하늘에 보이도록 초기 타이밍 보정
        shells.forEach((sh, idx) => {
          sh.cooldown = 0;
          sh.age = 0.45 + idx * 0.55;
          sh.uniforms.uAge.value = sh.age;
        });
      }
    },
    getFireworkLightState: () => activeFireworkState,
    ringWindChime: () => {
      chimeKick = 1.0;
    },
  };
}
