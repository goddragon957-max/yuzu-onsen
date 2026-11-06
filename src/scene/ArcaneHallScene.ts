import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
  STUDY_CHAIR_SLOTS,
  type StudyChairSlot,
} from '@/scene/hallLayout';
import {
  makeGinghamTexture,
  makeLedBillboardTexture,
  makeWoodenSignTexture,
  TEX_AWNING_STRIPE,
  TEX_BAMBOO_FENCE,
  TEX_BATH_TILE_SLATE,
  TEX_BATH_TILE_TEAL,
  TEX_DARK_DECK,
  TEX_FOREST_MOSS,
  TEX_HINOKI_BENCH,
  TEX_ROCK_SURFACE,
  TEX_STEAM_PUFF,
  TEX_STONE_PAVING,
  TEX_VERTICAL_WOOD,
  TEX_WATER_RIPPLES,
  TEX_WATERFALL_STREAM,
  TEX_WOOD_FLOOR,
  tileTexture,
} from '@/scene/proceduralTextures';
import {
  ScholarAvatarMesh,
  type SnackItemId,
} from '@/scene/ScholarAvatarMesh';
import {
  type ScholarDynamicState,
  type ScholarVisitor,
  type WeatherMood,
  type WishCandle,
} from '@/types/protocol';

export type CameraPresetId =
  | 'follow'
  | 'overview'
  | 'main_bath'
  | 'pavilion'
  | 'hinoki_bath'
  | 'footbath';

interface BathSpotProps {
  slot: StudyChairSlot;
  spotHitMesh: THREE.Mesh;
  floatingTrayGroup: THREE.Group;
}

interface SteamSpriteParticle {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  vel: THREE.Vector3;
  s0: number;
  s1: number;
  maxOp: number;
  baseX: number;
  baseZ: number;
}

interface WishYuzuEntry {
  wish: WishCandle;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  phase: number;
}

interface OnsenCatRig {
  root: THREE.Group;
  head: THREE.Group;
  eyes: [THREE.Mesh, THREE.Mesh];
  tail: THREE.Group;
  hitMesh: THREE.Mesh;
  petTimer: number;
}

export interface HallSceneCallbacks {
  onSelfStateChanged: (state: Omit<ScholarDynamicState, 'seat'>) => void;
  onWishCandleSelected: (wish: WishCandle) => void;
  onSeatChanged: (chairIndex: number, zoneName: string) => void;
  onToastMessage?: (msg: string) => void;
  onPianoOpenRequested?: () => void;
  onWindChimeRung?: () => void;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export class ArcaneHallScene {
  private readonly container: HTMLElement;
  private readonly callbacks: HallSceneCallbacks;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();

  private readonly walkableMeshes: THREE.Mesh[] = [];
  private readonly scrolledTextures: Array<{
    tex: THREE.Texture;
    vx: number;
    vy: number;
  }> = [];
  private readonly bathSpots: BathSpotProps[] = [];
  private readonly spotHitMeshes: THREE.Mesh[] = [];
  private readonly steamSprites: SteamSpriteParticle[] = [];
  private readonly wishEntries = new Map<string, WishYuzuEntry>();
  private readonly wishHitMeshes: THREE.Mesh[] = [];
  private readonly avatarMeshes = new Map<number, ScholarAvatarMesh>();
  private readonly latestVisitors = new Map<number, ScholarVisitor>();
  private readonly treeFoliageMeshes: THREE.Mesh[] = [];
  private readonly campfireFlames: THREE.Mesh[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];

  private onsenCat: OnsenCatRig | null = null;

  // 한강물온도 노들섬 스타일 생태계 & 피아노 & 하늘 연출 시스템
  private cableCarGroup: THREE.Group | null = null;
  private mountainBirdsGroup: THREE.Group | null = null;
  private firefliesMesh: THREE.InstancedMesh | null = null;
  private windChimeHitMesh: THREE.Mesh | null = null;
  private windChimePaper: THREE.Mesh | null = null;
  private pianoHitMesh: THREE.Mesh | null = null;
  private pianoCandleLight: THREE.PointLight | null = null;
  private sunsetGlitterMesh: THREE.Mesh | null = null;
  private shootingStarMesh: THREE.InstancedMesh | null = null;
  private skyLanternsGroup: THREE.Group | null = null;
  private fireworksGroup: THREE.Group | null = null;
  private fireworksFlashLight: THREE.PointLight | null = null;
  private fireworksReflectLight: THREE.PointLight | null = null;
  private currentRealtimeMood: WeatherMood = 'starlight';
  private isRealTimeSkySync = false;
  private shootingStarState = {
    active: false,
    startTime: 0,
    from: new THREE.Vector3(),
    to: new THREE.Vector3(),
  };
  private nextShootingStarTime = 0;
  private fireworksTimer = 0;
  private fireworksActiveBurst: {
    color: number;
    pos: THREE.Vector3;
    age: number;
    maxLife: number;
  } | null = null;

  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunDirLight: THREE.DirectionalLight;
  private readonly campfireLight: THREE.PointLight;
  private readonly weatherParticles: THREE.Points;
  private readonly bambooSpoutGroup = new THREE.Group();

  // 후처리 & 시네마틱 42도 카메라 & 한강 노들섬 파크 뷰 시스템
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private skyShaderMesh: THREE.Mesh | null = null;
  private skyShaderUniforms: Record<string, { value: any }> = {};
  private hangangCruiseBoat: THREE.Group | null = null;
  private commuterTrain: THREE.Group | null = null;
  private goldenWaterGlints: THREE.InstancedMesh | null = null;
  private readonly voxelClouds: Array<{
    cloud: THREE.Group;
    baseX: number;
    speed: number;
    phase: number;
  }> = [];
  private contrailAirliner: THREE.Group | null = null;
  private riverDucksGroup: THREE.Group | null = null;

  // 한강 노들섬(hangang-park) 스타일 42° 시네마틱 카메라 (dist = 10.5, pitch = 0.18 rad)
  private cameraPreset: CameraPresetId = 'follow';
  private customLookTarget: THREE.Vector3 | null = null;
  private cameraAzimuth = 0.02;
  private cameraElevation = 0.18;
  private cameraDistance = 10.5;
  private targetCameraDistance = 10.5;
  private readonly cameraTarget = new THREE.Vector3(0, 0.92, 0.5);
  private readonly tempCamDir = new THREE.Vector3();
  private isPointerDragging = false;
  private pointerDownPos = { x: 0, y: 0 };
  private lastPointerPos = { x: 0, y: 0 };

  // 로컬 플레이어 상태
  private selfSeat = 99;
  private selfPose: ScholarDynamicState['pose'] = 'sitting';
  private selfChairIndex = 0;
  private selfX = STUDY_CHAIR_SLOTS[0].seatX;
  private selfZ = STUDY_CHAIR_SLOTS[0].seatZ;
  private selfYaw = STUDY_CHAIR_SLOTS[0].facingYaw;
  private selfLumosAt: number | null = null;
  private selfBowAt: number | null = null;
  private selfFocusUntil: number | null = null;

  private walkTarget: { x: number; z: number; sitChairIndex: number } | null =
    null;
  private readonly keysPressed = new Set<string>();
  private lastStateBroadcastTime = 0;
  private bellResonanceFlash = 0;
  private lastFrameTime = performance.now();

  constructor(container: HTMLElement, callbacks: HallSceneCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    // 한강 노들섬(hangang-park) 스타일의 드넓은 지평선 선형 안개 & 배경색 (원경 시야 850m)
    this.scene.background = new THREE.Color(0xd4e2e8);
    this.scene.fog = new THREE.Fog(0xd4e2e8, 160, 850);

    // 42° 시네마틱 화각 (모바일 세로 52°, 데스크톱 42° - 원근 왜곡 없는 영화적 압축비)
    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(
      aspect < 0.8 ? 52 : 42,
      aspect,
      0.5,
      1400
    );

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.container.appendChild(this.renderer.domElement);

    // EffectComposer 후처리 파이프라인 (부드러운 언리얼 블룸)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.28,
      0.45,
      0.88
    );
    this.composer.addPass(this.bloomPass);

    // 한강 노들섬과 완벽히 동일한 태양광(3.2) & 부드러운 반구광(0.65)
    this.hemiLight = new THREE.HemisphereLight(0xd8dfee, 0x7a7f62, 0.65);
    this.hemiLight.position.set(0, 35, 0);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(0xffe8d4, 0.22);
    this.scene.add(this.ambientLight);

    this.sunDirLight = new THREE.DirectionalLight(0xffd18e, 3.2);
    this.sunDirLight.position.set(28, 42, 18);
    this.sunDirLight.castShadow = true;
    this.sunDirLight.shadow.mapSize.set(2048, 2048);
    const d = 55;
    this.sunDirLight.shadow.camera.left = -d;
    this.sunDirLight.shadow.camera.right = d;
    this.sunDirLight.shadow.camera.top = d;
    this.sunDirLight.shadow.camera.bottom = -d;
    this.sunDirLight.shadow.camera.near = 1;
    this.sunDirLight.shadow.camera.far = 450;
    this.sunDirLight.shadow.bias = -3e-5;
    this.sunDirLight.shadow.normalBias = 0.012;
    this.sunDirLight.shadow.radius = 2.5;
    this.scene.add(this.sunDirLight);

    const softFill = new THREE.DirectionalLight(0xc3d2ea, 0.25);
    softFill.position.set(-18, 12, 20);
    this.scene.add(softFill);

    this.campfireLight = new THREE.PointLight(0xff8c2b, 2.2, 9, 2);
    this.campfireLight.position.set(-10.2, 0.85, 3.2);
    this.scene.add(this.campfireLight);

    // 텍스처 기반 온천 마을 & 다중 구역 빌드
    this.buildTexturedOnsenWorld();
    this.buildBathSpotsAndFloatingTrays();
    this.buildSoftSteamSprites();
    this.weatherParticles = this.buildSeasonalParticles();

    // 신규 추가: 살아 숨쉬는 원경 생태계 & 피아노 & 하늘 연출 시스템
    this.buildOutdoorPianoProp();
    this.buildMountainCableCar();
    this.buildMountainBirds();
    this.buildFireflies();
    this.buildWindChimes();
    this.buildSunsetGlitter();
    this.buildShootingStarsSystem();
    this.buildNightSkyLanternsAndFireworks();

    // 초기 카메라 타겟을 내 캐릭터 위치에 즉시 맞춤
    this.cameraTarget.set(this.selfX, 0.85, this.selfZ);

    this.bindInputEvents();
    this.animate();
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    this.customLookTarget = null;
    if (preset === 'overview') {
      this.targetCameraDistance = 22.0;
      this.cameraElevation = 0.38;
      this.cameraAzimuth = 0.05;
    } else if (preset === 'main_bath') {
      this.targetCameraDistance = 9.5;
      this.cameraElevation = 0.22;
      this.cameraAzimuth = 0.02;
    } else if (preset === 'pavilion') {
      this.targetCameraDistance = 9.0;
      this.cameraElevation = 0.20;
      this.cameraAzimuth = 0.02;
    } else if (preset === 'hinoki_bath') {
      this.targetCameraDistance = 9.0;
      this.cameraElevation = 0.24;
      this.cameraAzimuth = -0.3;
    } else if (preset === 'footbath') {
      this.targetCameraDistance = 9.0;
      this.cameraElevation = 0.22;
      this.cameraAzimuth = 0.4;
    } else {
      this.targetCameraDistance = 10.5;
      this.cameraElevation = 0.18;
      this.cameraAzimuth = 0.02;
    }
  }

  public focusOnWorldPoint(x: number, y: number, z: number): void {
    this.cameraPreset = 'main_bath';
    this.customLookTarget = new THREE.Vector3(x, y + 0.45, z);
    this.targetCameraDistance = 4.5;
  }

  /**
   * 5가지 시간대·계절 분위기 전환 (낮 설경 / 노을빛 / 별밤 초롱불 / 봄 벚꽃 / 실제 서울 하늘)
   */
  public setWeatherMood(mood: WeatherMood): void {
    const pMat = this.weatherParticles.material as THREE.PointsMaterial;

    let effectiveMood = mood;
    if (mood === 'realtime') {
      this.isRealTimeSkySync = true;
      const solar = this.getSeoulSolarState();
      if (solar.phase === 'day') effectiveMood = 'starlight';
      else if (solar.phase === 'sunset' || solar.phase === 'dusk') effectiveMood = 'rainstorm';
      else if (solar.phase === 'night') effectiveMood = 'aurora';
      else effectiveMood = 'dawn';
    } else {
      this.isRealTimeSkySync = false;
    }
    this.currentRealtimeMood = effectiveMood;

    const isSunset = effectiveMood === 'rainstorm';
    const isNight = effectiveMood === 'aurora';

    if (this.sunsetGlitterMesh) {
      this.sunsetGlitterMesh.visible = isSunset;
      (this.sunsetGlitterMesh.material as THREE.MeshBasicMaterial).opacity = isSunset ? 0.62 : 0;
    }
    if (this.skyLanternsGroup) {
      this.skyLanternsGroup.visible = isNight;
    }
    if (this.shootingStarMesh) {
      this.shootingStarMesh.visible = isNight;
    }
    if (this.fireworksGroup) {
      this.fireworksGroup.visible = isNight;
    }

    if (effectiveMood === 'starlight') {
      // ☀️ 한강 노들섬 맑은 대낮 (기본)
      this.scene.background = new THREE.Color(0xd4e2e8);
      this.scene.fog = new THREE.Fog(0xd4e2e8, 160, 850);
      if (this.skyShaderUniforms.topColor) {
        this.skyShaderUniforms.topColor.value.setHex(0x9a9cb9);
        this.skyShaderUniforms.horizonColor.value.setHex(0xdce8ee);
        this.skyShaderUniforms.bottomColor.value.setHex(0xb5c8d0);
        this.skyShaderUniforms.sunGlow.value = 1.0;
        this.skyShaderUniforms.sunDirection.value.set(28, 42, 18).normalize();
      }
      this.hemiLight.color.setHex(0xd8dfee);
      this.hemiLight.groundColor.setHex(0x7a7f62);
      this.hemiLight.intensity = 0.65;
      this.sunDirLight.color.setHex(0xffd18e);
      this.sunDirLight.intensity = 3.2;
      pMat.color.setHex(0xffffff);
      this.updateTreeFoliageColor(0x356642);
      this.setLanternIntensity(0.8);
    } else if (effectiveMood === 'dawn') {
      // 🌸 아침 여명 & 벚꽃빛
      this.scene.background = new THREE.Color(0xe8c7c0);
      this.scene.fog = new THREE.Fog(0xe8c7c0, 150, 800);
      if (this.skyShaderUniforms.topColor) {
        this.skyShaderUniforms.topColor.value.setHex(0x6e789f);
        this.skyShaderUniforms.horizonColor.value.setHex(0xf3bfb3);
        this.skyShaderUniforms.bottomColor.value.setHex(0xd8a49c);
        this.skyShaderUniforms.sunGlow.value = 1.2;
        this.skyShaderUniforms.sunDirection.value.set(35, 22, 10).normalize();
      }
      this.hemiLight.color.setHex(0xffe2e8);
      this.hemiLight.groundColor.setHex(0x5e4844);
      this.hemiLight.intensity = 0.65;
      this.sunDirLight.color.setHex(0xffcfb8);
      this.sunDirLight.intensity = 2.8;
      pMat.color.setHex(0xffb3c6);
      this.updateTreeFoliageColor(0xe598ad);
      this.setLanternIntensity(1.0);
    } else if (effectiveMood === 'rainstorm') {
      // 🍁 한강 황금빛 노을 & 매직아워 윤슬
      this.scene.background = new THREE.Color(0xe8b89e);
      this.scene.fog = new THREE.Fog(0xe8b89e, 140, 750);
      if (this.skyShaderUniforms.topColor) {
        this.skyShaderUniforms.topColor.value.setHex(0x4a4568);
        this.skyShaderUniforms.horizonColor.value.setHex(0xf4a261);
        this.skyShaderUniforms.bottomColor.value.setHex(0xe76f51);
        this.skyShaderUniforms.sunGlow.value = 1.6;
        this.skyShaderUniforms.sunDirection.value.set(40, 15, -12).normalize();
      }
      this.hemiLight.color.setHex(0xffd2b8);
      this.hemiLight.groundColor.setHex(0x6e4a3b);
      this.hemiLight.intensity = 0.65;
      this.sunDirLight.color.setHex(0xff8c42);
      this.sunDirLight.intensity = 3.4;
      pMat.color.setHex(0xf48c06);
      this.updateTreeFoliageColor(0xb84a27);
      this.setLanternIntensity(1.4);
    } else if (effectiveMood === 'aurora') {
      // 🏮 별밤 초롱불 & 여의도 야경
      this.scene.background = new THREE.Color(0x141c2e);
      this.scene.fog = new THREE.Fog(0x141c2e, 120, 650);
      if (this.skyShaderUniforms.topColor) {
        this.skyShaderUniforms.topColor.value.setHex(0x0c1224);
        this.skyShaderUniforms.horizonColor.value.setHex(0x1d2948);
        this.skyShaderUniforms.bottomColor.value.setHex(0x121b2f);
        this.skyShaderUniforms.sunGlow.value = 0.2;
        this.skyShaderUniforms.sunDirection.value.set(-20, 30, -30).normalize();
      }
      this.hemiLight.color.setHex(0x3a4f7a);
      this.hemiLight.groundColor.setHex(0x161d2b);
      this.hemiLight.intensity = 0.42;
      this.sunDirLight.color.setHex(0x6078a8);
      this.sunDirLight.intensity = 0.8;
      pMat.color.setHex(0xffe66d);
      this.updateTreeFoliageColor(0x1f402b);
      this.setLanternIntensity(2.4);
    }
  }

  /**
   * 서울 실제 일출·일몰 및 태양 고도 실시간 계산
   */
  public getSeoulSolarState(): {
    phase: 'day' | 'sunset' | 'dusk' | 'night' | 'dawn';
    description: string;
    sunElevation: number;
    timeString: string;
  } {
    const now = new Date();
    const utc = now.getTime() + now.getTimezoneOffset() * 60000;
    const kst = new Date(utc + 9 * 3600000);
    const hours = kst.getHours() + kst.getMinutes() / 60;

    const startOfYear = new Date(kst.getFullYear(), 0, 0);
    const dayOfYear = Math.floor(
      (kst.getTime() - startOfYear.getTime()) / 86400000
    );
    const declination =
      23.45 * Math.sin(((360 / 365) * (dayOfYear - 81) * Math.PI) / 180);
    const lat = 37.5665;
    const hourAngle = (hours - 12) * 15;
    const sinAltitude =
      Math.sin((lat * Math.PI) / 180) *
        Math.sin((declination * Math.PI) / 180) +
      Math.cos((lat * Math.PI) / 180) *
        Math.cos((declination * Math.PI) / 180) *
        Math.cos((hourAngle * Math.PI) / 180);
    const altitude = (Math.asin(sinAltitude) * 180) / Math.PI;

    let phase: 'day' | 'sunset' | 'dusk' | 'night' | 'dawn' = 'day';
    let desc = '실제 서울 맑은 낮';

    if (altitude > 8) {
      phase = 'day';
      desc = '실제 서울 맑은 설경 낮';
    } else if (altitude > -1 && hourAngle >= 0) {
      phase = 'sunset';
      desc = '실제 서울 황금빛 노을 & 윤슬';
    } else if (altitude > -7 && hourAngle >= 0) {
      phase = 'dusk';
      desc = '실제 서울 매직아워 황혼';
    } else if (altitude <= -7) {
      phase = 'night';
      desc = '실제 서울 별빛 밤하늘 & 풍등';
    } else {
      phase = 'dawn';
      desc = '실제 서울 아침 여명';
    }

    const hh = String(kst.getHours()).padStart(2, '0');
    const mm = String(kst.getMinutes()).padStart(2, '0');
    return {
      phase,
      description: `${desc} (${hh}:${mm})`,
      sunElevation: altitude,
      timeString: `${hh}:${mm}`,
    };
  }

  private setLanternIntensity(val: number): void {
    for (const light of this.lanternLights) {
      light.intensity = val;
    }
  }

  private updateTreeFoliageColor(hex: number): void {
    for (const mesh of this.treeFoliageMeshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.setHex(hex);
    }
  }

  public setSelfIdentity(seat: number): void {
    const prevSeat = this.selfSeat;
    this.selfSeat = seat;
    if (prevSeat !== seat && this.avatarMeshes.has(prevSeat)) {
      const oldMesh = this.avatarMeshes.get(prevSeat);
      if (oldMesh) {
        this.scene.remove(oldMesh.group);
        oldMesh.dispose();
      }
      this.avatarMeshes.delete(prevSeat);
      this.latestVisitors.delete(prevSeat);
    }

    // 모든 신규 입장 손님이 중앙 유자 대노천탕에서 서로 바로 만날 수 있도록 대노천탕 빈 좌석(0..23 중 마스코트 제외)에 배치
    const mainBathHumanSlots = [
      0, 1, 3, 4, 5, 6, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 23,
    ];
    const slotIdx =
      mainBathHumanSlots[Math.abs(seat - 7) % mainBathHumanSlots.length] ?? 0;
    const slot = STUDY_CHAIR_SLOTS[slotIdx] ?? STUDY_CHAIR_SLOTS[0];
    this.selfChairIndex = slot.index;
    this.selfX = slot.seatX;
    this.selfZ = slot.seatZ;
    this.selfYaw = slot.facingYaw;
    this.selfPose = 'sitting';
    this.cameraTarget.set(this.selfX, 0.85, this.selfZ);
    this.callbacks.onSeatChanged(slot.index, slot.zoneName);
    this.broadcastSelfState(true);
  }

  public setSelfFocusUntil(focusUntil: number | null): void {
    this.selfFocusUntil = focusUntil;
    this.broadcastSelfState(true);
  }

  public triggerSelfSplash(): void {
    this.selfLumosAt = Date.now();
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      selfMesh.triggerSplash();
    }
    this.broadcastSelfState(true);
  }

  public triggerSelfLumos(): void {
    this.triggerSelfSplash();
  }

  public triggerSelfBow(): void {
    this.selfBowAt = Date.now();
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      selfMesh.triggerBow();
    }
    this.broadcastSelfState(true);
  }

  public getSelfPose(): ScholarDynamicState['pose'] {
    return this.selfPose;
  }

  /**
   * 오른손에 온천 매점 간식 들기 / 내려놓기
   */
  public setSelfSnack(itemId: SnackItemId): void {
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      selfMesh.setHeldSnack(itemId);
    }
  }

  /**
   * 들고 있는 간식 한 모금 / 한 입 먹기
   */
  public triggerSelfUseSnack(): boolean {
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      return selfMesh.triggerUseSnack();
    }
    return false;
  }

  /**
   * 특정 구역의 빈 좌석으로 즉시 이동/입수
   */
  public moveToZone(
    zoneId: 'main_bath' | 'hinoki_bath' | 'pavilion' | 'footbath'
  ): void {
    const candidates = STUDY_CHAIR_SLOTS.filter((s) => s.zone === zoneId);
    if (candidates.length === 0) return;
    const chosen =
      candidates[Math.floor(Math.random() * candidates.length)] ??
      candidates[0];
    this.walkTarget = null;
    this.selfChairIndex = chosen.index;
    this.selfX = chosen.seatX;
    this.selfZ = chosen.seatZ;
    this.selfYaw = chosen.facingYaw;
    this.selfPose = 'sitting';
    this.cameraPreset = 'follow';
    this.customLookTarget = null;
    this.targetCameraDistance = 5.2;
    this.callbacks.onSeatChanged(chosen.index, chosen.zoneName);
    this.broadcastSelfState(true);
  }

  /**
   * 현재 위치에서 앉기/입수하기 ↔ 일어서기 토글
   */
  public toggleSitOrStand(): string {
    if (this.selfPose === 'sitting') {
      this.selfPose = 'standing';
      this.broadcastSelfState(true);
      return '자리에서 일어났어요';
    }
    this.selfPose = 'sitting';
    this.broadcastSelfState(true);
    return '자리에 앉아 온천욕을 즐겨요';
  }

  public triggerBellResonanceWave(): void {
    this.bellResonanceFlash = 1.0;
  }

  public syncVisitors(visitors: ScholarVisitor[], selfSeat: number): void {
    this.selfSeat = selfSeat;
    const now = Date.now();
    const activeSeats = new Set<number>();

    for (const v of visitors) {
      activeSeats.add(v.seat);
      const isSelf = v.seat === selfSeat;

      if (isSelf) {
        const effectiveSelf: ScholarVisitor = {
          ...v,
          pose: this.selfPose,
          chairIndex: this.selfChairIndex,
          x: this.selfX,
          z: this.selfZ,
          yaw: this.selfYaw,
          lumosAt: this.selfLumosAt,
          bowAt: this.selfBowAt,
          focusUntil: this.selfFocusUntil,
        };
        let mesh = this.avatarMeshes.get(v.seat);
        if (!mesh) {
          mesh = new ScholarAvatarMesh(effectiveSelf, true);
          this.avatarMeshes.set(v.seat, mesh);
          this.scene.add(mesh.group);
        } else {
          mesh.syncAppearance(effectiveSelf, true, now);
        }
        this.latestVisitors.set(v.seat, effectiveSelf);
      } else {
        let mesh = this.avatarMeshes.get(v.seat);
        if (!mesh) {
          mesh = new ScholarAvatarMesh(v, false);
          this.avatarMeshes.set(v.seat, mesh);
          this.scene.add(mesh.group);
        } else {
          mesh.syncAppearance(v, false, now);
        }
        this.latestVisitors.set(v.seat, v);
      }
    }

    for (const [seat, mesh] of this.avatarMeshes.entries()) {
      if (!activeSeats.has(seat)) {
        this.scene.remove(mesh.group);
        mesh.dispose();
        this.avatarMeshes.delete(seat);
        this.latestVisitors.delete(seat);
      }
    }
  }

  public syncWishes(wishes: WishCandle[]): void {
    const incomingIds = new Set<string>();
    for (const w of wishes) {
      incomingIds.add(w.id);
      if (!this.wishEntries.has(w.id)) {
        this.addWishCandleMesh(w);
      }
    }

    for (const [id, entry] of this.wishEntries.entries()) {
      if (!incomingIds.has(id)) {
        this.scene.remove(entry.group);
        const hitIdx = this.wishHitMeshes.indexOf(entry.hitMesh);
        if (hitIdx >= 0) {
          this.wishHitMeshes.splice(hitIdx, 1);
        }
        this.wishEntries.delete(id);
      }
    }
  }

  public addWishCandleMesh(wish: WishCandle): void {
    if (this.wishEntries.has(wish.id)) return;

    const group = new THREE.Group();
    group.position.set(wish.x, -0.02, wish.z);

    // 물 위에 동동 떠 있는 편백나무 미니 쟁반 + 황금 소원 유자
    const tray = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.15, 0.04, 16),
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_HINOKI_BENCH, 1, 1),
        roughness: 0.75,
      })
    );
    group.add(tray);

    const yuzuMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 14),
      new THREE.MeshStandardMaterial({
        color: 0xffa200,
        emissive: 0xff7b00,
        emissiveIntensity: 0.25,
        roughness: 0.4,
      })
    );
    yuzuMesh.scale.set(1.12, 0.88, 1.12);
    yuzuMesh.position.y = 0.095;
    group.add(yuzuMesh);

    const leafMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.038, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b8f29, roughness: 0.65 })
    );
    leafMesh.scale.set(1.6, 0.35, 0.8);
    leafMesh.position.set(0.035, 0.18, 0);
    leafMesh.rotation.z = -0.35;
    group.add(leafMesh);

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.32, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 0.1;
    hitMesh.userData = { wishId: wish.id };
    group.add(hitMesh);

    this.scene.add(group);
    this.wishEntries.set(wish.id, {
      wish,
      group,
      hitMesh,
      phase: Math.random() * Math.PI * 2,
    });
    this.wishHitMeshes.push(hitMesh);
  }

  /**
   * 한강 노들섬(hangang-park) 스타일 커스텀 셰이더 스카이 돔 (반경 1200m)
   * 3단계 그라디언트(bottom -> horizon -> top) 및 태양 방향 밴디드 헤일로 블룸
   */
  private buildVoxelSkyDome(): void {
    const vertexShader = `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `;

    const fragmentShader = `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      uniform vec3 sunDirection;
      uniform float sunGlow;
      uniform float flashIntensity;
      varying vec3 vWorldPosition;

      void main() {
        vec3 dir = normalize(vWorldPosition);
        vec3 grad;
        if (dir.y < 0.0) {
          grad = mix(bottomColor, horizonColor, clamp(dir.y * 3.0 + 1.0, 0.0, 1.0));
        } else if (dir.y < 0.28) {
          grad = mix(horizonColor, mix(horizonColor, topColor, 0.45), dir.y / 0.28);
        } else {
          grad = mix(mix(horizonColor, topColor, 0.45), topColor, (dir.y - 0.28) / 0.72);
        }

        // 태양 주변 화가풍 계단식 헤일로 블룸 (painterly stepped bloom)
        float dotSun = dot(dir, normalize(sunDirection));
        float toward = max(0.0, dotSun);
        float halo = (floor(pow(toward, 60.0) * 5.0) / 5.0 * 0.32 + pow(toward, 6.0) * 0.16) * sunGlow;
        vec3 sunColor = vec3(1.0, 0.88, 0.65);
        vec3 col = grad + sunColor * halo;

        if (flashIntensity > 0.0) {
          col += vec3(0.35, 0.4, 0.5) * flashIntensity;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    this.skyShaderUniforms = {
      topColor: { value: new THREE.Color(0x9a9cb9) },
      horizonColor: { value: new THREE.Color(0xdce8ee) },
      bottomColor: { value: new THREE.Color(0xb5c8d0) },
      sunDirection: { value: new THREE.Vector3(28, 42, 18).normalize() },
      sunGlow: { value: 1.0 },
      flashIntensity: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: this.skyShaderUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    const skyGeo = new THREE.SphereGeometry(1200, 32, 16);
    this.skyShaderMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyShaderMesh);
  }

  /**
   * 하늘을 유유히 떠다니는 복셀 구름 군집 (10개) 및 고공 여객기 비행운
   */
  private buildVoxelClouds(): void {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
    });

    const cloudDefs = [
      { x: -140, y: 55, z: -210, scale: 1.3, speed: 1.2 },
      { x: -75, y: 72, z: -260, scale: 1.6, speed: 0.9 },
      { x: -10, y: 48, z: -180, scale: 1.1, speed: 1.4 },
      { x: 55, y: 64, z: -230, scale: 1.5, speed: 1.0 },
      { x: 120, y: 78, z: -290, scale: 1.7, speed: 0.8 },
      { x: -110, y: 62, z: -320, scale: 1.4, speed: 1.1 },
      { x: 30, y: 52, z: -195, scale: 1.2, speed: 1.3 },
      { x: 95, y: 68, z: -250, scale: 1.5, speed: 0.95 },
      { x: -40, y: 82, z: -340, scale: 1.8, speed: 0.75 },
      { x: 160, y: 58, z: -220, scale: 1.3, speed: 1.15 },
    ];

    for (let c = 0; c < cloudDefs.length; c += 1) {
      const def = cloudDefs[c];
      const cGroup = new THREE.Group();
      cGroup.position.set(def.x, def.y, def.z);

      const blockCount = 6 + (c % 3);
      for (let b = 0; b < blockCount; b += 1) {
        const bw = (4.5 + (b % 3) * 2.2) * def.scale;
        const bh = (1.8 + (b % 2) * 1.2) * def.scale;
        const bd = (4.0 + ((b + 1) % 3) * 1.8) * def.scale;
        const block = new THREE.Mesh(
          new THREE.BoxGeometry(bw, bh, bd),
          cloudMat
        );
        block.position.set(
          (b - 2.5) * 2.4 * def.scale,
          Math.sin(b * 1.5) * 0.8 * def.scale,
          Math.cos(b * 1.2) * 1.8 * def.scale
        );
        cGroup.add(block);
      }

      this.scene.add(cGroup);
      this.voxelClouds.push({
        cloud: cGroup,
        baseX: def.x,
        speed: def.speed,
        phase: c * 0.8,
      });
    }

    // 고공 여객기 & 제트 비행운 (Airliner Contrail)
    const airlinerGroup = new THREE.Group();
    airlinerGroup.position.set(40, 92, -290);
    airlinerGroup.rotation.y = -Math.PI / 1.7;

    const planeMat = new THREE.MeshBasicMaterial({ color: 0xf0f4f8 });
    const planeFuselage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.45, 6.2, 8),
      planeMat
    );
    planeFuselage.rotation.x = Math.PI / 2;
    airlinerGroup.add(planeFuselage);

    const wings = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.08, 1.4),
      planeMat
    );
    wings.position.set(0, 0, -0.4);
    airlinerGroup.add(wings);

    const tailFin = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 1.6, 1.2),
      planeMat
    );
    tailFin.position.set(0, 0.8, -2.6);
    airlinerGroup.add(tailFin);

    const contrailMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.65,
    });
    const contrail = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.6, 68, 6),
      contrailMat
    );
    contrail.rotation.x = Math.PI / 2;
    contrail.position.set(0, 0, -36);
    airlinerGroup.add(contrail);

    this.contrailAirliner = airlinerGroup;
    this.scene.add(airlinerGroup);
  }

  /**
   * 한강 수면 (640m x 380m) 및 황금빛 윤슬 (110개 Instanced Quads) & 헤엄치는 청둥오리
   */
  private buildHangangRiverAndWaterGlints(): void {
    const waterTex = tileTexture(TEX_WATER_RIPPLES, 16, 24);
    this.scrolledTextures.push({ tex: waterTex, vx: 0.007, vy: 0.004 });

    const riverMat = new THREE.MeshStandardMaterial({
      map: waterTex,
      color: 0x6e93a6,
      roughness: 0.2,
      metalness: 0.16,
      transparent: true,
      opacity: 0.94,
    });

    const riverGeo = new THREE.PlaneGeometry(640, 380);
    const riverMesh = new THREE.Mesh(riverGeo, riverMat);
    riverMesh.rotation.x = -Math.PI / 2;
    riverMesh.position.set(0, -2.15, -180);
    riverMesh.receiveShadow = true;
    this.scene.add(riverMesh);

    // 황금빛 햇살 윤슬 (110개 Instanced Quads)
    const glintGeo = new THREE.PlaneGeometry(0.75, 0.26);
    const glintMat = new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    glintMat.toneMapped = false;

    const glintCount = 110;
    const glintInst = new THREE.InstancedMesh(glintGeo, glintMat, glintCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < glintCount; i += 1) {
      const gx = (Math.random() - 0.5) * 160;
      const gz = -26 - Math.random() * 125;
      dummy.position.set(gx, -2.1, gz);
      dummy.rotation.x = -Math.PI / 2;
      dummy.rotation.z = Math.random() * Math.PI;
      const s = 0.6 + Math.random() * 0.9;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      glintInst.setMatrixAt(i, dummy.matrix);
    }
    glintInst.instanceMatrix.needsUpdate = true;
    this.goldenWaterGlints = glintInst;
    this.scene.add(glintInst);

    // 한강을 헤엄치는 귀여운 청둥오리 가족 (5마리 V자 대형)
    const ducksGroup = new THREE.Group();
    ducksGroup.position.set(-16, -2.12, -34);

    const duckHeadMat = new THREE.MeshStandardMaterial({ color: 0x1f5c38, roughness: 0.5 });
    const duckBillMat = new THREE.MeshStandardMaterial({ color: 0xffa500, roughness: 0.4 });
    const duckBodyMat = new THREE.MeshStandardMaterial({ color: 0x593a26, roughness: 0.8 });

    const duckOffsets = [
      [0, 0],
      [-1.8, 1.4],
      [1.8, 1.5],
      [-3.4, 2.9],
      [3.2, 3.0],
    ];

    for (let d = 0; d < duckOffsets.length; d += 1) {
      const [dx, dz] = duckOffsets[d];
      const duck = new THREE.Group();
      duck.position.set(dx, 0, dz);
      duck.scale.set(0.65, 0.65, 0.65);

      const dBody = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 8),
        duckBodyMat
      );
      dBody.scale.set(0.85, 0.65, 1.25);
      duck.add(dBody);

      const dHead = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 10, 8),
        duckHeadMat
      );
      dHead.position.set(0, 0.26, 0.28);
      duck.add(dHead);

      const dBill = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.06, 0.18),
        duckBillMat
      );
      dBill.position.set(0, 0.23, 0.44);
      duck.add(dBill);

      ducksGroup.add(duck);
    }

    this.riverDucksGroup = ducksGroup;
    this.scene.add(ducksGroup);
  }

  /**
   * 한강 철교(280m 강철 아치 트러스 교량) 및 실시간 운행 통근 전철 (코레일 스타일 4량 편성)
   */
  private buildHangangRailwayBridgeAndTrain(): void {
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(0, 0, -165);

    const pierMat = new THREE.MeshStandardMaterial({
      color: 0x8f8c85,
      roughness: 0.9,
    });
    const deckMat = new THREE.MeshStandardMaterial({
      color: 0x4a4f54,
      roughness: 0.8,
    });
    const steelArchMat = new THREE.MeshStandardMaterial({
      color: 0x8da399,
      roughness: 0.55,
      metalness: 0.35,
    });

    const pierCount = 11;
    const pierSpacing = 28;
    for (let p = 0; p < pierCount; p += 1) {
      const px = (p - 5) * pierSpacing;
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(4.4, 6.2, 7.8),
        pierMat
      );
      pier.position.set(px, 0.8, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      bridgeGroup.add(pier);
    }

    const bridgeDeck = new THREE.Mesh(
      new THREE.BoxGeometry(294, 1.25, 6.4),
      deckMat
    );
    bridgeDeck.position.set(0, 3.85, 0);
    bridgeDeck.castShadow = true;
    bridgeDeck.receiveShadow = true;
    bridgeGroup.add(bridgeDeck);

    for (let a = 0; a < pierCount - 1; a += 1) {
      const archCenterX = (a - 4.5) * pierSpacing;
      const archGroup = new THREE.Group();
      archGroup.position.set(archCenterX, 4.45, 0);

      for (const zOffset of [-2.6, 2.6]) {
        const archRib = new THREE.Mesh(
          new THREE.TorusGeometry(14.2, 0.24, 8, 20, Math.PI * 0.52),
          steelArchMat
        );
        archRib.rotation.z = Math.PI * 0.24;
        archRib.position.set(0, -6.8, zOffset);
        archGroup.add(archRib);

        for (let t = -3; t <= 3; t += 1) {
          const colX = t * 3.6;
          const colH = Math.max(1.2, 5.8 - Math.abs(t) * 1.1);
          const col = new THREE.Mesh(
            new THREE.BoxGeometry(0.22, colH, 0.22),
            steelArchMat
          );
          col.position.set(colX, colH / 2, zOffset);
          archGroup.add(col);
        }
      }

      bridgeGroup.add(archGroup);
    }

    this.scene.add(bridgeGroup);

    // 통근 전철 (4량 편성)
    const trainGroup = new THREE.Group();
    trainGroup.position.set(0, 4.95, -165);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xd8dde3,
      metalness: 0.6,
      roughness: 0.35,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0x0088cc,
      roughness: 0.5,
    });
    const windowMat = new THREE.MeshBasicMaterial({
      color: 0xffe9a8,
    });
    windowMat.toneMapped = false;

    const carLength = 15.2;
    const carGap = 0.8;
    for (let c = 0; c < 4; c += 1) {
      const carGroup = new THREE.Group();
      carGroup.position.set((c - 1.5) * (carLength + carGap), 0, 0);

      const carBody = new THREE.Mesh(
        new THREE.BoxGeometry(carLength, 2.7, 2.5),
        bodyMat
      );
      carBody.position.y = 1.35;
      carGroup.add(carBody);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(carLength + 0.02, 0.38, 2.54),
        stripeMat
      );
      stripe.position.y = 1.1;
      carGroup.add(stripe);

      for (let w = 0; w < 8; w += 1) {
        const wx = (w - 3.5) * 1.7;
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(1.15, 0.72, 2.58),
          windowMat
        );
        win.position.set(wx, 1.65, 0);
        carGroup.add(win);
      }

      trainGroup.add(carGroup);
    }

    const headlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    headlightMat.toneMapped = false;
    const headlight = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 8, 8),
      headlightMat
    );
    headlight.position.set(2.0 * (carLength + carGap) - 2.0, 1.4, 0);
    trainGroup.add(headlight);

    this.commuterTrain = trainGroup;
    this.scene.add(trainGroup);
  }

  /**
   * 한강 2층 유람선 (Hangang Cruise Ferryboat, 길이 32m)
   */
  private buildHangangCruiseBoat(): void {
    const boatGroup = new THREE.Group();
    boatGroup.position.set(-20, -2.15, -82);

    const hullMat = new THREE.MeshStandardMaterial({
      color: 0xfcfbf7,
      roughness: 0.65,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xab2424,
      roughness: 0.7,
    });
    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.5,
    });
    const windowMat = new THREE.MeshBasicMaterial({
      color: 0xffe6a3,
    });
    windowMat.toneMapped = false;
    const railingMat = new THREE.MeshStandardMaterial({
      color: 0x5a6069,
      roughness: 0.4,
    });

    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(32, 2.6, 7.4),
      hullMat
    );
    hull.position.y = 1.3;
    boatGroup.add(hull);

    const waterline = new THREE.Mesh(
      new THREE.BoxGeometry(32.1, 0.45, 7.46),
      stripeMat
    );
    waterline.position.y = 0.5;
    boatGroup.add(waterline);

    const lowerCabin = new THREE.Mesh(
      new THREE.BoxGeometry(24, 2.2, 5.8),
      cabinMat
    );
    lowerCabin.position.set(-1.5, 3.4, 0);
    boatGroup.add(lowerCabin);

    for (let w = 0; w < 10; w += 1) {
      const wx = -1.5 + (w - 4.5) * 2.2;
      const win = new THREE.Mesh(
        new THREE.BoxGeometry(1.4, 0.95, 5.86),
        windowMat
      );
      win.position.set(wx, 3.55, 0);
      boatGroup.add(win);
    }

    const upperDeckFloor = new THREE.Mesh(
      new THREE.BoxGeometry(22, 0.18, 5.6),
      hullMat
    );
    upperDeckFloor.position.set(-1.5, 4.58, 0);
    boatGroup.add(upperDeckFloor);

    const bridgeCabin = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 1.8, 4.2),
      cabinMat
    );
    bridgeCabin.position.set(6.2, 5.45, 0);
    boatGroup.add(bridgeCabin);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x3d4450,
      roughness: 0.8,
    });
    const canopy = new THREE.Mesh(
      new THREE.BoxGeometry(13.5, 0.12, 4.8),
      canopyMat
    );
    canopy.position.set(-4.5, 6.2, 0);
    boatGroup.add(canopy);

    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 3.2, 8),
      railingMat
    );
    mast.position.set(5.5, 7.4, 0);
    boatGroup.add(mast);

    const portLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xff2222 })
    );
    portLight.position.set(6.2, 5.8, -2.2);
    boatGroup.add(portLight);

    const stbdLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x22ff44 })
    );
    stbdLight.position.set(6.2, 5.8, 2.2);
    boatGroup.add(stbdLight);

    this.hangangCruiseBoat = boatGroup;
    this.scene.add(boatGroup);
  }

  /**
   * 서울 여의도 스카이라인 & 63빌딩 (황금 타워, 높이 68m) 및 원경 산맥
   */
  private buildSeoulSkyscrapersAnd63Building(): void {
    const skylineGroup = new THREE.Group();
    skylineGroup.position.set(0, 0, -410);

    const gold63Mat = new THREE.MeshStandardMaterial({
      color: 0xc89838,
      roughness: 0.28,
      metalness: 0.58,
    });
    const base63Mat = new THREE.MeshStandardMaterial({
      color: 0x484d56,
      roughness: 0.7,
    });

    const tower63 = new THREE.Group();
    tower63.position.set(-95, 0, 15);

    const base63 = new THREE.Mesh(
      new THREE.BoxGeometry(24, 6.5, 14),
      base63Mat
    );
    base63.position.y = 3.25;
    tower63.add(base63);

    const body63 = new THREE.Mesh(
      new THREE.BoxGeometry(17.5, 64, 10.5),
      gold63Mat
    );
    body63.position.y = 38.5;
    tower63.add(body63);

    const crown63 = new THREE.Mesh(
      new THREE.BoxGeometry(11.2, 12, 7.8),
      gold63Mat
    );
    crown63.position.y = 75;
    tower63.add(crown63);

    const spire63 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.45, 16, 8),
      new THREE.MeshStandardMaterial({ color: 0x9fa4ad, metalness: 0.8, roughness: 0.3 })
    );
    spire63.position.y = 88;
    tower63.add(spire63);

    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff1111 });
    beaconMat.toneMapped = false;
    const beacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.45, 8, 8),
      beaconMat
    );
    beacon.position.y = 96;
    tower63.add(beacon);

    skylineGroup.add(tower63);

    const towerColors = [
      0x7e8ea3, 0xa3b1c4, 0x5a6372, 0x8a99ad, 0xc1ccd8, 0x687484,
      0x9db2c9, 0x475160, 0xb8c5d4, 0x6d7b8d, 0x8fa4bb, 0x556070,
    ];
    const towerPositions = [
      { x: -160, z: -25, w: 22, h: 44, d: 18 },
      { x: -130, z: -10, w: 18, h: 56, d: 16 },
      { x: -65, z: 5, w: 20, h: 52, d: 17 },
      { x: -40, z: -15, w: 24, h: 48, d: 20 },
      { x: -15, z: 12, w: 19, h: 62, d: 16 },
      { x: 15, z: -8, w: 21, h: 46, d: 18 },
      { x: 42, z: 8, w: 25, h: 54, d: 21 },
      { x: 70, z: -12, w: 17, h: 58, d: 15 },
      { x: 95, z: 16, w: 23, h: 42, d: 19 },
      { x: 122, z: -5, w: 19, h: 50, d: 16 },
      { x: 148, z: 10, w: 22, h: 38, d: 18 },
      { x: 175, z: -18, w: 20, h: 45, d: 17 },
    ];

    const winOfficeMat = new THREE.MeshBasicMaterial({ color: 0xffefb8 });
    winOfficeMat.toneMapped = false;

    for (let t = 0; t < towerPositions.length; t += 1) {
      const def = towerPositions[t];
      const col = towerColors[t % towerColors.length];
      const bMat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.42,
        metalness: 0.25,
      });

      const tower = new THREE.Mesh(
        new THREE.BoxGeometry(def.w, def.h, def.d),
        bMat
      );
      tower.position.set(def.x, def.h / 2, def.z);
      skylineGroup.add(tower);

      const winGrid = new THREE.Mesh(
        new THREE.PlaneGeometry(def.w * 0.75, def.h * 0.45),
        winOfficeMat
      );
      winGrid.position.set(def.x, def.h * 0.65, def.z + def.d / 2 + 0.1);
      skylineGroup.add(winGrid);
    }

    const mountainMat = new THREE.MeshStandardMaterial({
      color: 0x8a99a8,
      roughness: 0.98,
      flatShading: true,
    });
    const mountainPeaks = [
      { x: -180, z: -90, r: 85, h: 95 },
      { x: -70, z: -110, r: 105, h: 115 },
      { x: 50, z: -95, r: 95, h: 105 },
      { x: 160, z: -115, r: 110, h: 120 },
    ];
    for (const m of mountainPeaks) {
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(m.r, m.h, 7),
        mountainMat
      );
      peak.position.set(m.x, m.h / 2 - 15, m.z);
      skylineGroup.add(peak);
    }

    this.scene.add(skylineGroup);
  }

  /**
   * 노들섬 한강공원 잔디밭 & 깅엄 체크 피크닉 돗자리 & 실시간 수온 전광판 (15.4°C) & 강변 데크
   */
  private buildNodeulParkLawnAndPicnicBlankets(): void {
    const parkGroup = new THREE.Group();

    // 1. 강변 잔디밭 (Z: -12.0 ~ 16.0)
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0xaec28c,
      roughness: 0.96,
    });
    const lawnGeo = new THREE.PlaneGeometry(74, 28);
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(0, -0.04, 2.0);
    lawn.receiveShadow = true;
    parkGroup.add(lawn);
    this.walkableMeshes.push(lawn);

    // 2. 강변 화강암 계단식 제방 (Z: -12.0)
    const stoneQuayMat = new THREE.MeshStandardMaterial({
      color: 0x767472,
      roughness: 0.88,
    });
    const quayStep1 = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.75, 1.8),
      stoneQuayMat
    );
    quayStep1.position.set(0, -0.38, -12.4);
    quayStep1.receiveShadow = true;
    parkGroup.add(quayStep1);

    const quayStep2 = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.75, 1.8),
      stoneQuayMat
    );
    quayStep2.position.set(0, -1.12, -13.8);
    quayStep2.receiveShadow = true;
    parkGroup.add(quayStep2);

    const quayStep3 = new THREE.Mesh(
      new THREE.BoxGeometry(64, 0.75, 1.8),
      stoneQuayMat
    );
    quayStep3.position.set(0, -1.86, -15.2);
    quayStep3.receiveShadow = true;
    parkGroup.add(quayStep3);

    // 3. 강변 안전 볼라드 & 로프 난간
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0x4a4d52,
      roughness: 0.7,
    });
    for (let bx = -28; bx <= 28; bx += 4.5) {
      const bollard = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 0.78, 10),
        bollardMat
      );
      bollard.position.set(bx, 0.38, -11.8);
      bollard.castShadow = true;
      parkGroup.add(bollard);

      const capLight = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xfff4cf })
      );
      capLight.position.set(bx, 0.78, -11.8);
      parkGroup.add(capLight);
    }

    // 4. 깅엄 체크 피크닉 돗자리 3곳 (Red / Navy / Yellow)
    const redGinghamTex = makeGinghamTexture('#d9534f', '#a92b27');
    const navyGinghamTex = makeGinghamTexture('#4169e1', '#213a85');
    const yellowGinghamTex = makeGinghamTexture('#f0ad4e', '#c87a1e');

    const blanketsData = [
      { x: -7.5, z: -8.5, rot: 0.12, tex: redGinghamTex },
      { x: 12.0, z: -6.5, rot: -0.18, tex: navyGinghamTex },
      { x: -11.0, z: -3.5, rot: 0.28, tex: yellowGinghamTex },
    ];

    for (const b of blanketsData) {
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
      bMesh.position.set(b.x, -0.015, b.z);
      bMesh.receiveShadow = true;
      parkGroup.add(bMesh);

      const basket = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.28, 0.32),
        new THREE.MeshStandardMaterial({ color: 0xb5824e, roughness: 0.85 })
      );
      basket.position.set(b.x + 0.65, 0.14, b.z - 0.55);
      basket.castShadow = true;
      parkGroup.add(basket);

      const thermos = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.06, 0.24, 12),
        new THREE.MeshStandardMaterial({ color: 0xdd4b39, roughness: 0.4 })
      );
      thermos.position.set(b.x - 0.5, 0.12, b.z + 0.4);
      parkGroup.add(thermos);
    }

    // 5. 한강 수온 실시간 LED 전광판 (Iconic Billboard: 15.4°C)
    const billboardGroup = new THREE.Group();
    billboardGroup.position.set(-6.8, 0, -10.8);

    const postMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.6,
    });
    for (const px of [-1.1, 1.1]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 2.4, 10),
        postMat
      );
      post.position.set(px, 1.2, 0);
      post.castShadow = true;
      billboardGroup.add(post);
    }

    const ledTex = makeLedBillboardTexture('15.4°C', '노들섬 한강공원 · 수온');
    const ledMat = new THREE.MeshBasicMaterial({
      map: ledTex,
    });
    ledMat.toneMapped = false;

    const ledScreen = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 1.5, 0.16),
      [
        postMat, postMat, postMat, postMat,
        ledMat,
        postMat,
      ]
    );
    ledScreen.position.set(0, 2.15, 0);
    ledScreen.castShadow = true;
    billboardGroup.add(ledScreen);

    parkGroup.add(billboardGroup);

    // 6. 모던 원목 퍼골라 그늘 쉼터 (동쪽 x = 14.5, z = -2.5)
    const pergolaGroup = new THREE.Group();
    pergolaGroup.position.set(14.5, 0, -2.5);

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

    this.scene.add(parkGroup);
  }

  /**
   * 한강 노들섬 유자 노천탕 월드 구축
   */
  private buildTexturedOnsenWorld(): void {
    // 1. 드넓은 한강 노들섬 파노라마 스카이 돔 & 복셀 구름 & 스카이라인
    this.buildVoxelSkyDome();
    this.buildVoxelClouds();
    this.buildSeoulSkyscrapersAnd63Building();
    this.buildHangangRiverAndWaterGlints();
    this.buildHangangRailwayBridgeAndTrain();
    this.buildHangangCruiseBoat();
    this.buildNodeulParkLawnAndPicnicBlankets();

    // 2. 외곽 숲/녹지 바닥 (Z: -12.0 ~ +60.0 — 북쪽 한강 수면과 겹치지 않도록 제한)
    const forestShape = new THREE.Shape();
    forestShape.moveTo(-75, -55);
    forestShape.lineTo(75, -55);
    forestShape.lineTo(75, 12);
    forestShape.lineTo(-75, 12);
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
    outerForestFloor.position.y = -0.02;
    outerForestFloor.receiveShadow = true;
    this.scene.add(outerForestFloor);

    // 3. 노천탕 메인 자연석 판석 마당 (_n() in saunagoyo: 중앙 대노천탕 구멍 타공!)
    const courtyardShape = new THREE.Shape();
    courtyardShape.moveTo(-15.5, -10.5);
    courtyardShape.lineTo(15.5, -10.5);
    courtyardShape.lineTo(15.5, 9.5);
    courtyardShape.lineTo(-15.5, 9.5);
    courtyardShape.lineTo(-15.5, -10.5);

    // 중앙 대노천탕 타원형 홀 타공 (cx = 0, cz = 0.5, rx = 5.7, rz = 4.4)
    const mainBathHole = new THREE.Path();
    mainBathHole.absellipse(0, -0.5, 5.7, 4.4, 0, Math.PI * 2, true, 0);
    courtyardShape.holes.push(mainBathHole);

    // 동쪽 편백탕 사각형 홀 타공 (x = 8.4..12.6, z = -2.9..0.9)
    const hinokiHole = new THREE.Path();
    hinokiHole.moveTo(8.4, 2.9);
    hinokiHole.lineTo(8.4, -0.9);
    hinokiHole.lineTo(12.6, -0.9);
    hinokiHole.lineTo(12.6, 2.9);
    hinokiHole.lineTo(8.4, 2.9);
    courtyardShape.holes.push(hinokiHole);

    const courtyardGeo = new THREE.ShapeGeometry(courtyardShape, 48);
    // ShapeGeometry UV 스케일 보정
    const posAttr = courtyardGeo.attributes.position;
    const uvAttr = courtyardGeo.attributes.uv;
    for (let i = 0; i < posAttr.count; i += 1) {
      uvAttr.setXY(i, posAttr.getX(i) * 0.22, posAttr.getY(i) * 0.22);
    }

    const courtyardMesh = new THREE.Mesh(
      courtyardGeo,
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_STONE_PAVING, 1, 1),
        roughness: 0.92,
      })
    );
    courtyardMesh.rotation.x = -Math.PI / 2;
    courtyardMesh.receiveShadow = true;
    this.scene.add(courtyardMesh);
    this.walkableMeshes.push(courtyardMesh);

    // 4. 중앙 유자 대노천탕 수조 & 물결 (yn() & bn() in saunagoyo)
    this.buildMainRotenburoPool();

    // 5. 동쪽 히노끼 편백 노천탕 & 정자 (vn() in saunagoyo)
    this.buildEastHinokiBath();

    // 6. 북쪽 전통 목조 온천 본관 툇마루 & 고요 매점 카운터 (Ci() in saunagoyo)
    this.buildNorthPavilionAndCafe();

    // 7. 서남쪽 숲속 외기욕 리클라이너 & 모닥불 족욕탕 (Ii() in saunagoyo)
    this.buildWestForestRestAndCampfire();

    // 8. 대나무 울타리(TEX_BAMBOO_FENCE), 석등(tōrō), 소나무 숲 둘러싸기
    this.buildBambooFencesLanternsAndPines();
  }

  /**
   * 1) 중앙 유자 대노천탕 (깊이 있는 수조 + 윤슬 스크롤 수면 + 자연석 테두리 + 중앙 석등 바위섬)
   */
  private buildMainRotenburoPool(): void {
    const rx = 5.75;
    const rz = 4.45;
    const depth = 0.72;

    // 수조 내벽 (자연 암석 텍스처)
    const poolWallMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_ROCK_SURFACE, 8, 1),
      color: 0xd8d0c5,
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const poolWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, depth, 48, 1, true),
      poolWallMat
    );
    poolWall.scale.set(rx, 1, rz);
    poolWall.position.set(0, -depth / 2, 0.5);
    this.scene.add(poolWall);

    // 수조 바닥 (청록 온천 타일)
    const poolBottom = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_BATH_TILE_TEAL, 5, 5),
        roughness: 0.6,
      })
    );
    poolBottom.rotation.x = -Math.PI / 2;
    poolBottom.scale.set(rx, rz, 1);
    poolBottom.position.set(0, -depth, 0.5);
    this.scene.add(poolBottom);

    // 물결 윤슬이 흐르는 반투명 수면 (Ct() in saunagoyo)
    const waterTex = tileTexture(TEX_WATER_RIPPLES, 4, 3);
    this.scrolledTextures.push({ tex: waterTex, vx: 0.014, vy: 0.009 });

    const mainWater = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshStandardMaterial({
        color: 0x68c4c0,
        map: waterTex,
        transparent: true,
        opacity: 0.68,
        roughness: 0.08,
        metalness: 0.15,
        depthWrite: false,
      })
    );
    mainWater.rotation.x = -Math.PI / 2;
    mainWater.scale.set(rx, rz, 1);
    mainWater.position.set(0, -0.05, 0.5);
    this.scene.add(mainWater);
    this.walkableMeshes.push(mainWater);

    // 노천탕 테두리 자연석 바위 44개 (bn() in saunagoyo)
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
      this.scene.add(rock);
    }

    // 중앙 바위섬 + 전통 석등 + 대나무 온천수 낙수대 (시시오도시)
    const islandGroup = new THREE.Group();
    islandGroup.position.set(0, 0, 0.5);

    const islandBase = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.75, 0.55, 16),
      rockMat
    );
    islandBase.position.y = -0.05;
    islandGroup.add(islandBase);

    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2;
      const subRock = new THREE.Mesh(
        new THREE.DodecahedronGeometry(0.38, 0),
        rockMat
      );
      subRock.scale.set(1.2, 0.65, 1.1);
      subRock.position.set(Math.cos(ang) * 1.35, 0.12, Math.sin(ang) * 1.15);
      islandGroup.add(subRock);
    }

    // 바위섬 위 전통 석등 (tōrō)
    this.buildStoneLantern(islandGroup, 0, 0.22, 0);

    // 대나무 온천수 수구 + 떨어지는 물줄기 (TEX_WATERFALL_STREAM)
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

    this.bambooSpoutGroup.position.set(0.75, 0.78, 0.65);
    const spoutPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.65, 10),
      bambooMat
    );
    spoutPipe.rotation.x = Math.PI / 2.6;
    this.bambooSpoutGroup.add(spoutPipe);
    islandGroup.add(this.bambooSpoutGroup);

    const streamTex = tileTexture(TEX_WATERFALL_STREAM, 1, 1);
    this.scrolledTextures.push({ tex: streamTex, vx: 0, vy: 1.5 });
    const waterStream = new THREE.Mesh(
      new THREE.PlaneGeometry(0.14, 0.72),
      new THREE.MeshBasicMaterial({
        map: streamTex,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    waterStream.position.set(0.75, 0.36, 0.92);
    islandGroup.add(waterStream);

    // 탕 속에 동동 떠 있는 작은 장식 유자 14개
    const yuzuMat = new THREE.MeshStandardMaterial({
      color: 0xffa600,
      roughness: 0.45,
    });
    for (let i = 0; i < 14; i += 1) {
      const ang = (i / 14) * Math.PI * 2 + 0.2;
      const dist = 2.6 + (i % 3) * 0.85;
      const yuzu = new THREE.Mesh(
        new THREE.SphereGeometry(0.085, 12, 10),
        yuzuMat
      );
      yuzu.scale.set(1.1, 0.85, 1.1);
      yuzu.position.set(
        Math.cos(ang) * dist,
        -0.02,
        0.5 + Math.sin(ang) * (dist * 0.76)
      );
      this.scene.add(yuzu);
    }

    this.scene.add(islandGroup);
  }

  /**
   * 2) 동쪽 히노끼 편백 노천탕 (x = 10.5, z = -1.0)
   */
  private buildEastHinokiBath(): void {
    const cx = 10.5;
    const cz = -1.0;
    const w = 4.2;
    const d = 3.8;
    const depth = 0.65;

    const hinokiFrameMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_HINOKI_BENCH, 2, 1),
      roughness: 0.72,
    });
    const hinokiWallMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_VERTICAL_WOOD, 3, 1),
      roughness: 0.8,
    });

    // 수조 바닥 & 내벽
    const bottom = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_BATH_TILE_SLATE, 3, 3),
        roughness: 0.55,
      })
    );
    bottom.rotation.x = -Math.PI / 2;
    bottom.position.set(cx, -depth, cz);
    this.scene.add(bottom);

    // 편백나무 욕조 턱 (4면)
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
      this.scene.add(mesh);
    }

    // 히노끼탕 수면
    const hinokiWaterTex = tileTexture(TEX_WATER_RIPPLES, 2.5, 2.5);
    this.scrolledTextures.push({
      tex: hinokiWaterTex,
      vx: -0.011,
      vy: 0.008,
    });
    const hinokiWater = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({
        color: 0x62b6cb,
        map: hinokiWaterTex,
        transparent: true,
        opacity: 0.66,
        roughness: 0.08,
        depthWrite: false,
      })
    );
    hinokiWater.rotation.x = -Math.PI / 2;
    hinokiWater.position.set(cx, -0.05, cz);
    this.scene.add(hinokiWater);
    this.walkableMeshes.push(hinokiWater);

    // 편백 정자 기둥 4개 & 지붕 & 현판
    const pillarOffsets = [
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
      this.scene.add(pillar);
    }

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(3.6, 1.15, 4),
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_DARK_DECK, 3, 2),
        roughness: 0.85,
      })
    );
    roof.position.set(cx, 3.25, cz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    this.scene.add(roof);

    // 나무 현판 ("편백 히노끼탕 · 40.5°C")
    const signMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.48),
      new THREE.MeshStandardMaterial({
        map: makeWoodenSignTexture('편백 히노끼탕', '40.5°C 솔향기 노천욕'),
        roughness: 0.7,
      })
    );
    signMesh.position.set(cx - 2.12, 2.38, cz);
    signMesh.rotation.y = -Math.PI / 2;
    this.scene.add(signMesh);

    // 편백 나무통(오케) 소품 3개 쌓기
    for (let i = 0; i < 3; i += 1) {
      const bucket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.14, 0.22, 16),
        hinokiFrameMat
      );
      bucket.position.set(cx + 1.8, 0.3 + i * 0.21, cz - 1.7);
      this.scene.add(bucket);
    }
  }

  /**
   * 3) 북쪽 전통 온천 본관 툇마루 & 고요 매점 카운터 (z = -7.5 .. -10.2)
   */
  private buildNorthPavilionAndCafe(): void {
    const g = new THREE.Group();
    g.position.set(0, 0, -9.2);

    const deckMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_WOOD_FLOOR, 5, 2),
      roughness: 0.85,
    });
    const pillarMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_VERTICAL_WOOD, 1, 2),
      roughness: 0.8,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0x2b303a,
      roughness: 0.75,
    });

    // 툇마루 목조 데크 (x = -6.5..6.5, z = -9.8..-6.6)
    const verandaDeck = new THREE.Mesh(
      new THREE.BoxGeometry(13.2, 0.38, 3.2),
      deckMat
    );
    verandaDeck.position.set(0, 0.19, 1.1);
    verandaDeck.receiveShadow = true;
    g.add(verandaDeck);

    // 탁 트인 한강 전망 파노라마 난간 (높이 0.75m — 강변 풍경이 시원하게 보이도록 개방)
    const balustrade = new THREE.Mesh(
      new THREE.BoxGeometry(12.6, 0.75, 0.16),
      pillarMat
    );
    balustrade.position.set(0, 0.56, -0.3);
    balustrade.castShadow = true;
    balustrade.receiveShadow = true;
    g.add(balustrade);

    // 원목 누각 기둥 (시야를 가리지 않는 슬림 기둥)
    for (const px of [-5.8, -3.5, -1.2, 1.2, 3.5, 5.8]) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.13, 3.4, 12),
        pillarMat
      );
      col.position.set(px, 1.9, 0.9);
      col.castShadow = true;
      g.add(col);

      const colBack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.13, 3.4, 12),
        pillarMat
      );
      colBack.position.set(px, 1.9, -0.3);
      colBack.castShadow = true;
      g.add(colBack);
    }

    // 1층 처마 지붕 (전망 누각 스타일)
    const roof1 = new THREE.Mesh(
      new THREE.BoxGeometry(14.4, 0.36, 4.4),
      roofMat
    );
    roof1.position.set(0, 3.75, 0.3);
    roof1.rotation.x = 0.05;
    roof1.castShadow = true;
    g.add(roof1);

    // 본관 정면 중앙 대현판 ("유자 노천탕 · 41.2°C")
    const mainSign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.82),
      new THREE.MeshStandardMaterial({
        map: makeWoodenSignTexture("유자 노천탕", "수온 41.2°C · 한강 힐링 쉼터"),
        roughness: 0.65,
      })
    );
    mainSign.position.set(0, 3.95, 2.52);
    g.add(mainSign);

    // 본관 툇마루 동쪽 끝에 아기자기한 온천 매점 가판대 (saunagoyo Ci() 스타일)
    const cafeGroup = new THREE.Group();
    cafeGroup.position.set(2.3, 0.38, 1.45);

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

    // 줄무늬 어닝 차양막
    const awningMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_AWNING_STRIPE, 5, 1),
      roughness: 0.9,
      side: THREE.DoubleSide,
    });
    const awning = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 0.9),
      awningMat
    );
    awning.position.set(0, 1.95, 0.15);
    awning.rotation.x = -Math.PI / 2.8;
    cafeGroup.add(awning);

    // 카운터 위 유자 바구니 & 식혜/보리차 디스펜서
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

    g.add(cafeGroup);

    // 툇마루 위에서 낮잠 자는 귀여운 치즈 고양이 (클릭하면 쓰다듬기 반응!)
    this.onsenCat = this.buildOnsenCat();
    this.onsenCat.root.position.set(-2.3, 0.38, -7.2);
    this.onsenCat.root.rotation.y = 0.35;
    this.scene.add(this.onsenCat.root);

    this.scene.add(g);
  }

  /**
   * 사우나 고요(saunagoyo.com) ei() 스타일 치즈태비 온천 고양이
   */
  private buildOnsenCat(): OnsenCatRig {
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

    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 12),
      furMat
    );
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

    const leftEye = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 10, 8),
      eyeMat
    );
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
      const ear = new THREE.Mesh(
        new THREE.ConeGeometry(0.052, 0.095, 4),
        furMat
      );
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
   * 4) 서남쪽 외기욕 리클라이너 & 모닥불 족욕탕 (x = -10.2, z = 3.2)
   */
  private buildWestForestRestAndCampfire(): void {
    const cx = -10.2;
    const cz = 3.2;

    const deckMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_DARK_DECK, 3, 3),
      roughness: 0.88,
    });
    const benchMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_HINOKI_BENCH, 2, 1),
      roughness: 0.75,
    });

    // 목재 데크 바닥
    const deck = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.18, 5.2), deckMat);
    deck.position.set(cx, 0.08, cz);
    deck.receiveShadow = true;
    this.scene.add(deck);

    // 모닥불 화로 & 장작 & 불꽃
    const fireRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.55, 0.14, 10, 20),
      new THREE.MeshStandardMaterial({
        map: tileTexture(TEX_ROCK_SURFACE, 2, 1),
        roughness: 0.95,
      })
    );
    fireRing.rotation.x = Math.PI / 2;
    fireRing.position.set(cx, 0.22, cz);
    this.scene.add(fireRing);

    const logMat = new THREE.MeshStandardMaterial({
      color: 0x4a2e1b,
      roughness: 0.95,
    });
    for (let i = 0; i < 4; i += 1) {
      const log = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.09, 0.85, 8),
        logMat
      );
      log.position.set(cx, 0.26, cz);
      log.rotation.z = Math.PI / 2.3;
      log.rotation.y = (i / 4) * Math.PI;
      this.scene.add(log);
    }

    const flameColors = [0xff5400, 0xff9e00, 0xffd166];
    for (let i = 0; i < 3; i += 1) {
      const flameMat = new THREE.MeshBasicMaterial({
        color: flameColors[i],
      });
      flameMat.toneMapped = false;
      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.24 - i * 0.05, 0.65 + i * 0.12, 10),
        flameMat
      );
      flame.position.set(
        cx + (i - 1) * 0.06,
        0.52 + i * 0.06,
        cz + (i % 2 === 0 ? 0.04 : -0.04)
      );
      this.campfireFlames.push(flame);
      this.scene.add(flame);
    }

    // 사우나 고요 Ii() 스타일 원목 리클라이너 선베드 4개 배치
    const reclinerCoords: ReadonlyArray<[number, number, number]> = [
      [cx - 1.5, cz - 1.3, Math.PI / 4],
      [cx + 1.5, cz - 1.3, -Math.PI / 4],
      [cx + 1.5, cz + 1.3, (-3 * Math.PI) / 4],
      [cx - 1.5, cz + 1.3, (3 * Math.PI) / 4],
    ];
    const cushionMat = new THREE.MeshStandardMaterial({
      color: 0xe9dfd0,
      roughness: 0.95,
    });
    for (const [rx, rz, ry] of reclinerCoords) {
      const chairGroup = new THREE.Group();
      chairGroup.position.set(rx, 0.17, rz);
      chairGroup.rotation.y = ry;

      const bed = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.08, 1.45),
        benchMat
      );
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

      this.scene.add(chairGroup);
    }

    // 외기욕 나무 현판
    const restSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.46),
      new THREE.MeshStandardMaterial({
        map: makeWoodenSignTexture('외기욕 · 모닥불', '숲속 리클라이너 쉼터'),
        roughness: 0.7,
      })
    );
    restSign.position.set(cx, 1.85, cz - 2.55);
    this.scene.add(restSign);
  }

  /**
   * 5) 대나무 울타리(TEX_BAMBOO_FENCE), 전통 석등, 소나무 숲 배치
   */
  private buildBambooFencesLanternsAndPines(): void {
    const bambooFenceMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_BAMBOO_FENCE, 7, 1),
      roughness: 0.9,
      side: THREE.DoubleSide,
    });

    // 동·서·남 외곽 대나무 울타리
    const leftFence = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 2.2),
      bambooFenceMat
    );
    leftFence.position.set(-15.2, 1.1, 2.0);
    leftFence.rotation.y = Math.PI / 2;
    this.scene.add(leftFence);

    const rightFence = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 2.2),
      bambooFenceMat
    );
    rightFence.position.set(15.2, 1.1, 2.0);
    rightFence.rotation.y = -Math.PI / 2;
    this.scene.add(rightFence);

    // 석등 6기 배치
    const lanternPositions: ReadonlyArray<[number, number]> = [
      [-6.2, -4.6],
      [6.2, -4.6],
      [-6.8, 4.2],
      [6.8, 4.2],
      [8.2, -3.4],
      [-7.8, -1.2],
    ];
    for (const [lx, lz] of lanternPositions) {
      this.buildStoneLantern(this.scene, lx, 0, lz);
    }

    // 외곽 소나무 & 정원수 48그루 (Cn() in saunagoyo)
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x4a3525,
      roughness: 0.98,
    });
    for (let i = 0; i < 48; i += 1) {
      const ang = (i / 48) * Math.PI * 2 + rand(-0.04, 0.04);
      const radius = 16.2 + (i % 3) * 3.8;
      const tx = Math.cos(ang) * radius;
      const tz = Math.sin(ang) * (radius * 0.82);

      // 북쪽 강변 파노라마 및 남쪽 카메라 시야 통로 개방
      if (tz < -5.5 && Math.abs(tx) < 24) continue;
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
        color: 0x2f5e3d,
        roughness: 0.92,
      });
      for (let tier = 0; tier < 3; tier += 1) {
        const coneH = scale * (1.45 - tier * 0.32);
        const coneR = scale * (0.95 - tier * 0.22);
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(coneR, coneH, 8),
          foliageMat
        );
        cone.position.y =
          scale * 1.1 + tier * scale * 0.8 + coneH / 2;
        cone.castShadow = true;
        this.treeFoliageMeshes.push(cone);
        treeGroup.add(cone);
      }

      this.scene.add(treeGroup);
    }
  }

  private buildStoneLantern(
    parent: THREE.Object3D,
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
    g.add(post);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.3, 0.38),
      rockMat
    );
    box.position.y = 0.98;
    g.add(box);

    const lightCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.22, 0.4),
      glowMat
    );
    lightCore.position.y = 0.98;
    g.add(lightCore);

    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.44, 0.24, 6),
      rockMat
    );
    cap.position.y = 1.24;
    g.add(cap);

    const ptLight = new THREE.PointLight(0xffae42, 0.9, 5.5, 2);
    ptLight.position.set(0, 1.0, 0);
    g.add(ptLight);
    this.lanternLights.push(ptLight);

    parent.add(g);
  }

  /**
   * 42석 온천 좌석 히트 메쉬 & 미니 트레이 배치
   */
  private buildBathSpotsAndFloatingTrays(): void {
    const cushionMat = new THREE.MeshStandardMaterial({
      color: 0xd9a05b,
      roughness: 0.85,
    });
    const trayWoodMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_HINOKI_BENCH, 1, 1),
      roughness: 0.72,
    });

    for (const slot of STUDY_CHAIR_SLOTS) {
      // 본관 툇마루 좌석에는 방석 배치
      if (slot.zone === 'pavilion') {
        const cushion = new THREE.Mesh(
          new THREE.BoxGeometry(0.52, 0.07, 0.48),
          cushionMat
        );
        cushion.position.set(slot.seatX, 0.41, slot.seatZ);
        this.scene.add(cushion);
      }

      const hitMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.45, 0.5, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.set(slot.seatX, 0.2, slot.seatZ);
      hitMesh.userData = { chairIndex: slot.index };
      this.scene.add(hitMesh);
      this.spotHitMeshes.push(hitMesh);

      // 집중 모드일 때만 물 위에 뜨는 귀여운 히노끼 미니 트레이 (기본 숨김으로 시야 깔끔하게 유지)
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

      // 트레이 위 미니 유자 1개
      const miniYuzu = new THREE.Mesh(
        new THREE.SphereGeometry(0.055, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xffa200, roughness: 0.45 })
      );
      miniYuzu.position.set(-0.08, 0.055, 0);
      floatingTrayGroup.add(miniYuzu);

      this.scene.add(floatingTrayGroup);

      this.bathSpots.push({
        slot,
        spotHitMesh: hitMesh,
        floatingTrayGroup,
      });
    }
  }

  /**
   * 사우나 고요(saunagoyo.com) Ar/Mr 방식의 부드러운 방사형 수증기 스프라이트
   */
  private buildSoftSteamSprites(): void {
    for (let i = 0; i < 36; i += 1) {
      const isHinoki = i >= 28;
      const ang = rand(0, Math.PI * 2);
      const r = isHinoki ? rand(0.3, 1.6) : rand(1.6, 5.1);
      const bx = isHinoki ? 10.5 + Math.cos(ang) * r : Math.cos(ang) * r;
      const bz = isHinoki
        ? -1.0 + Math.sin(ang) * r
        : 0.5 + Math.sin(ang) * (r * 0.76);

      const mat = new THREE.SpriteMaterial({
        map: TEX_STEAM_PUFF,
        color: 0xfffdf8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.set(bx, 0.05, bz);
      this.scene.add(sprite);

      this.steamSprites.push({
        sprite,
        age: rand(0, 4.2),
        life: rand(3.8, 5.2),
        vel: new THREE.Vector3(rand(-0.04, 0.08), rand(0.18, 0.3), rand(-0.04, 0.04)),
        s0: 0.45,
        s1: rand(1.4, 2.1),
        maxOp: rand(0.1, 0.16),
        baseX: bx,
        baseZ: bz,
      });
    }
  }

  private buildSeasonalParticles(): THREE.Points {
    const count = 420;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 34;
      positions[i * 3 + 1] = Math.random() * 14 + 0.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.14,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    return points;
  }

  /**
   * 1) 툇마루 앞 야외 힐링 피아노 & 촛불 램프 & 벤치 구축
   */
  private buildOutdoorPianoProp(): void {
    const group = new THREE.Group();
    // 위치: 강변 데크 동쪽 앞 전망 명당 (x: 6.8, z: -7.2)
    group.position.set(6.8, 0.0, -7.2);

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

    // 피아노 메인 바디
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.68, 1.15, 0.62),
      darkWoodMat
    );
    body.position.y = 0.68;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // 상판 덮개 (Lid)
    const lid = new THREE.Mesh(
      new THREE.BoxGeometry(1.72, 0.04, 0.66),
      darkWoodMat
    );
    lid.position.y = 1.27;
    group.add(lid);

    // 건반 받침대 (Keybed)
    const keybed = new THREE.Mesh(
      new THREE.BoxGeometry(1.58, 0.1, 0.28),
      darkWoodMat
    );
    keybed.position.set(0, 0.62, 0.42);
    group.add(keybed);

    // 피아노 다리 2개
    for (const lx of [-0.72, 0.72]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.035, 0.6, 12),
        darkWoodMat
      );
      leg.position.set(lx, 0.3, 0.46);
      group.add(leg);
    }

    // 흰 건반 21개 & 검은 건반 15개 디테일
    const whiteKeysCount = 21;
    const wKeyW = 1.48 / whiteKeysCount;
    for (let i = 0; i < whiteKeysCount; i += 1) {
      const kx = -0.74 + i * wKeyW + wKeyW / 2;
      const key = new THREE.Mesh(
        new THREE.BoxGeometry(wKeyW * 0.92, 0.024, 0.22),
        keyWhiteMat
      );
      key.position.set(kx, 0.675, 0.44);
      group.add(key);

      const noteInOctave = i % 7;
      if (noteInOctave !== 2 && noteInOctave !== 6 && i < whiteKeysCount - 1) {
        const bKey = new THREE.Mesh(
          new THREE.BoxGeometry(wKeyW * 0.58, 0.032, 0.14),
          keyBlackMat
        );
        bKey.position.set(kx + wKeyW / 2, 0.695, 0.39);
        group.add(bKey);
      }
    }

    // 악보대 (Music Rest) & 악보
    const musicRest = new THREE.Mesh(
      new THREE.BoxGeometry(0.78, 0.24, 0.025),
      darkWoodMat
    );
    musicRest.position.set(0, 0.92, 0.32);
    musicRest.rotation.x = -0.15;
    group.add(musicRest);

    const sheetMusic = new THREE.Mesh(
      new THREE.PlaneGeometry(0.48, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xf5f0e6, side: THREE.DoubleSide })
    );
    sheetMusic.position.set(0, 0.93, 0.335);
    sheetMusic.rotation.x = -0.15;
    group.add(sheetMusic);

    // 피아노 위 촛불 램프
    const candleLamp = new THREE.Group();
    candleLamp.position.set(0.62, 1.29, 0.1);

    const baseCup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.03, 16),
      brassMat
    );
    candleLamp.add(baseCup);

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

    this.pianoCandleLight = new THREE.PointLight(0xffaa33, 1.4, 4.5, 2);
    this.pianoCandleLight.position.set(0, 0.1, 0);
    candleLamp.add(this.pianoCandleLight);
    group.add(candleLamp);

    // 피아노 원목 의자 (Bench)
    const benchMat = new THREE.MeshStandardMaterial({
      map: tileTexture(TEX_HINOKI_BENCH, 1, 1),
      roughness: 0.75,
    });
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.85, 0.06, 0.36),
      benchMat
    );
    bench.position.set(0, 0.38, 0.78);
    group.add(bench);

    for (const bx of [-0.34, 0.34]) {
      const bLeg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.03, 0.025, 0.38, 8),
        darkWoodMat
      );
      bLeg.position.set(bx, 0.19, 0.78);
      group.add(bLeg);
    }

    // 클릭 상호작용 히트 영역
    const hitGeo = new THREE.BoxGeometry(2.1, 1.8, 1.8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.pianoHitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.pianoHitMesh.position.set(0, 0.8, 0.4);
    this.pianoHitMesh.userData = { type: 'piano' };
    group.add(this.pianoHitMesh);

    this.scene.add(group);
  }

  /**
   * 2) 북쪽 먼 설산 사이를 오르내리는 산악 케이블카
   */
  private buildMountainCableCar(): void {
    const wireMat = new THREE.MeshBasicMaterial({ color: 0x4a4d52 });
    const wire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 96, 6),
      wireMat
    );
    wire.rotation.z = Math.PI / 2 + 0.04;
    wire.position.set(0, 24, -48);
    this.scene.add(wire);

    const carGroup = new THREE.Group();
    carGroup.position.set(-20, 23.2, -48);

    const cabinMat = new THREE.MeshStandardMaterial({
      color: 0xc84b31, // 따뜻한 버밀리온 레드
      roughness: 0.65,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: 0xf4eedb, // 크림 아이보리 지붕
      roughness: 0.7,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.4,
      roughness: 0.1,
    });

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.15, 1.05), cabinMat);
    cabin.position.y = 0;
    carGroup.add(cabin);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 1.12), roofMat);
    roof.position.y = 0.62;
    carGroup.add(roof);

    const windowMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.48, 1.08),
      glassMat
    );
    windowMesh.position.y = 0.15;
    carGroup.add(windowMesh);

    const hanger = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8),
      wireMat
    );
    hanger.position.set(0, 1.1, 0);
    carGroup.add(hanger);

    const insideLight = new THREE.PointLight(0xffdf80, 1.2, 9, 2);
    insideLight.position.set(0, 0.1, 0);
    carGroup.add(insideLight);

    this.cableCarGroup = carGroup;
    this.scene.add(carGroup);
  }

  /**
   * 3) 온천 상공을 유유히 선회하는 산새 무리
   */
  private buildMountainBirds(): void {
    const group = new THREE.Group();
    const birdMat = new THREE.MeshBasicMaterial({ color: 0x2b2b2b });

    for (let i = 0; i < 6; i += 1) {
      const bird = new THREE.Group();
      bird.userData = {
        offset: i * ((Math.PI * 2) / 6),
        speed: 0.28 + i * 0.02,
        rX: 26 + i * 1.5,
        rZ: 18 + i * 1.2,
        baseY: 19 + i * 0.8,
      };

      const bBody = new THREE.Mesh(
        new THREE.ConeGeometry(0.08, 0.32, 4),
        birdMat
      );
      bBody.rotation.x = Math.PI / 2;
      bird.add(bBody);

      const wingGeo = new THREE.PlaneGeometry(0.28, 0.12);
      const wingL = new THREE.Mesh(wingGeo, birdMat);
      wingL.position.set(-0.16, 0.02, 0);
      wingL.name = 'wingL';
      bird.add(wingL);

      const wingR = new THREE.Mesh(wingGeo, birdMat);
      wingR.position.set(0.16, 0.02, 0);
      wingR.name = 'wingR';
      bird.add(wingR);

      group.add(bird);
    }

    this.mountainBirdsGroup = group;
    this.scene.add(group);
  }

  /**
   * 4) 대나무 울타리 & 수변 주변에서 춤추는 반딧불이
   */
  private buildFireflies(): void {
    const count = 48;
    const geo = new THREE.SphereGeometry(0.042, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xebff70,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    mat.toneMapped = false;

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const dummy = new THREE.Object3D();
    const fireflyData: Array<{
      baseX: number;
      baseY: number;
      baseZ: number;
      phase: number;
      speed: number;
    }> = [];

    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const dist = 6 + Math.random() * 8;
      const bx = Math.cos(angle) * dist + (Math.random() - 0.5) * 3;
      const bz = Math.sin(angle) * dist * 0.75 + (Math.random() - 0.5) * 3;
      const by = 0.35 + Math.random() * 1.8;

      dummy.position.set(bx, by, bz);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      fireflyData.push({
        baseX: bx,
        baseY: by,
        baseZ: bz,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 0.8,
      });
    }

    mesh.userData = { fireflyData, dummy };
    this.firefliesMesh = mesh;
    this.scene.add(mesh);
  }

  /**
   * 5) 처마 밑에서 살랑이는 고요 풍경 (Wind Chime)
   */
  private buildWindChimes(): void {
    const group = new THREE.Group();
    group.position.set(0, 3.25, -6.4);

    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x9e8054,
      roughness: 0.45,
      metalness: 0.7,
    });

    const bell = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.11, 12, 1, true),
      metalMat
    );
    bell.rotation.x = Math.PI;
    group.add(bell);

    const stringMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 0.45, 4),
      new THREE.MeshBasicMaterial({ color: 0x333333 })
    );
    stringMesh.position.y = -0.22;
    group.add(stringMesh);

    const paperMat = new THREE.MeshBasicMaterial({
      color: 0xfff0dd,
      side: THREE.DoubleSide,
    });
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(0.075, 0.28),
      paperMat
    );
    paper.position.set(0, -0.42, 0);
    group.add(paper);
    this.windChimePaper = paper;

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = -0.25;
    hit.userData = { type: 'wind_chime' };
    group.add(hit);
    this.windChimeHitMesh = hit;

    this.scene.add(group);
  }

  /**
   * 6) 노을/황혼 시 수면에 뻗는 황금빛 윤슬 길
   */
  private buildSunsetGlitter(): void {
    const glitterGeo = new THREE.PlaneGeometry(3.6, 7.8);
    const glitterMat = new THREE.MeshBasicMaterial({
      map: tileTexture(TEX_WATER_RIPPLES, 2, 4),
      color: 0xffcc66,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    glitterMat.toneMapped = false;

    const glitter = new THREE.Mesh(glitterGeo, glitterMat);
    glitter.rotation.x = -Math.PI / 2;
    glitter.rotation.z = -0.32;
    glitter.position.set(0.4, -0.046, 0.5);
    this.sunsetGlitterMesh = glitter;
    this.scene.add(glitter);
  }

  /**
   * 7) 밤하늘을 가로지르는 유성우 (별똥별) 시스템
   */
  private buildShootingStarsSystem(): void {
    const count = 32;
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    mat.toneMapped = false;

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.visible = false;
    this.shootingStarMesh = mesh;
    this.scene.add(mesh);
  }

  /**
   * 8) 밤하늘 소원 풍등 무리 & 온천 축제 불꽃놀이
   */
  private buildNightSkyLanternsAndFireworks(): void {
    // 소원 풍등 무리
    const lanternsGroup = new THREE.Group();
    const lanternMat = new THREE.MeshBasicMaterial({
      color: 0xff9f1c,
      transparent: true,
      opacity: 0.85,
    });
    lanternMat.toneMapped = false;

    for (let i = 0; i < 14; i += 1) {
      const lantern = new THREE.Group();
      lantern.userData = {
        baseX: (Math.random() - 0.5) * 36,
        baseZ: -26 - Math.random() * 28,
        baseY: 4 + Math.random() * 24,
        speed: 0.45 + Math.random() * 0.45,
        rotSpeed: 0.2 + Math.random() * 0.3,
      };

      const lampMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.18, 0.42, 6),
        lanternMat
      );
      lantern.add(lampMesh);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.08, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      core.position.y = -0.05;
      lantern.add(core);

      lantern.position.set(
        lantern.userData.baseX,
        lantern.userData.baseY,
        lantern.userData.baseZ
      );
      lanternsGroup.add(lantern);
    }
    lanternsGroup.visible = false;
    this.skyLanternsGroup = lanternsGroup;
    this.scene.add(lanternsGroup);

    // 불꽃놀이 파티클 그룹 & 조명 플래시
    const fireworksGroup = new THREE.Group();
    fireworksGroup.visible = false;
    this.fireworksGroup = fireworksGroup;
    this.scene.add(fireworksGroup);

    this.fireworksFlashLight = new THREE.PointLight(0xffa07a, 0, 85, 2);
    this.fireworksFlashLight.position.set(0, 24, -40);
    this.scene.add(this.fireworksFlashLight);

    this.fireworksReflectLight = new THREE.PointLight(0xffb3c6, 0, 20, 2);
    this.fireworksReflectLight.position.set(0, 0.4, 0.5);
    this.scene.add(this.fireworksReflectLight);
  }

  private bindInputEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.isPointerDragging = true;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.lastPointerPos = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('pointermove', (e: PointerEvent) => {
      if (!this.isPointerDragging) return;
      const dx = e.clientX - this.lastPointerPos.x;
      const dy = e.clientY - this.lastPointerPos.y;
      this.lastPointerPos = { x: e.clientX, y: e.clientY };

      this.cameraAzimuth -= dx * 0.006;
      this.cameraElevation = Math.max(
        0.1,
        Math.min(1.15, this.cameraElevation + dy * 0.0045)
      );
    });

    window.addEventListener('pointerup', (e: PointerEvent) => {
      if (!this.isPointerDragging) return;
      this.isPointerDragging = false;

      const moveDist = Math.hypot(
        e.clientX - this.pointerDownPos.x,
        e.clientY - this.pointerDownPos.y
      );
      if (moveDist < 6) {
        this.handleSceneClick(e.clientX, e.clientY);
      }
    });

    dom.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        e.preventDefault();
        this.targetCameraDistance = Math.max(
          2.0,
          Math.min(15.0, this.targetCameraDistance * (1 + e.deltaY * 0.0012))
        );
      },
      { passive: false }
    );

    window.addEventListener('keydown', (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;
      this.keysPressed.add(e.code);
    });

    window.addEventListener('keyup', (e: KeyboardEvent) => {
      this.keysPressed.delete(e.code);
    });

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.fov = this.camera.aspect < 0.8 ? 52 : 42;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
      this.composer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  private handleSceneClick(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 0. 야외 피아노 클릭 시 피아노로 이동 & 연주 트레이 오픈!
    if (this.pianoHitMesh) {
      const pianoHits = this.raycaster.intersectObject(this.pianoHitMesh, false);
      if (pianoHits.length > 0) {
        this.customLookTarget = null;
        this.walkTarget = {
          x: 6.8,
          z: -6.4,
          sitChairIndex: -1,
        };
        this.selfYaw = Math.PI;
        this.selfPose = 'piano';
        this.broadcastSelfState(true);
        this.callbacks.onPianoOpenRequested?.();
        this.callbacks.onToastMessage?.(
          '야외 피아노에 앉았어요. 건반을 눌러 맑은 피아노 멜로디를 연주해보세요 🎹'
        );
        return;
      }
    }

    // 0-1. 처마 밑 풍경 클릭 시 청아한 소리와 흔들림
    if (this.windChimeHitMesh) {
      const chimeHits = this.raycaster.intersectObject(this.windChimeHitMesh, false);
      if (chimeHits.length > 0) {
        this.callbacks.onWindChimeRung?.();
        this.callbacks.onToastMessage?.('산바람에 풍경이 짤랑 흔들렸어요 🎐');
        return;
      }
    }

    // 1. 온천 고양이 클릭 시 쓰다듬기 반응!
    if (this.onsenCat) {
      const catHits = this.raycaster.intersectObject(
        this.onsenCat.hitMesh,
        false
      );
      if (catHits.length > 0) {
        this.onsenCat.petTimer = 0;
        const selfMesh = this.avatarMeshes.get(this.selfSeat);
        if (selfMesh) {
          selfMesh.triggerBow();
        }
        this.callbacks.onToastMessage?.(
          '온천 고양이를 쓰다듬었어요. 골골송을 부르며 눈을 감아요 🐱'
        );
        return;
      }
    }

    // 2. 물 위 소원 유자 클릭 검사
    const wishHits = this.raycaster.intersectObjects(this.wishHitMeshes, false);
    if (wishHits.length > 0) {
      const wishId = wishHits[0].object.userData.wishId as string | undefined;
      if (wishId) {
        const entry = this.wishEntries.get(wishId);
        if (entry) {
          this.callbacks.onWishCandleSelected(entry.wish);
          return;
        }
      }
    }

    // 3. 온천 명당 좌석 클릭 검사
    const chairHits = this.raycaster.intersectObjects(
      this.spotHitMeshes,
      false
    );
    if (chairHits.length > 0) {
      const chairIndex = chairHits[0].object.userData.chairIndex as
        | number
        | undefined;
      if (chairIndex !== undefined) {
        const slot = STUDY_CHAIR_SLOTS[chairIndex];
        if (slot) {
          this.customLookTarget = null;
          this.walkTarget = {
            x: slot.seatX,
            z: slot.seatZ,
            sitChairIndex: slot.index,
          };
          return;
        }
      }
    }

    // 4. 바닥/수면 클릭 시 해당 지점으로 걸어가기
    const floorHits = this.raycaster.intersectObjects(
      this.walkableMeshes,
      false
    );
    if (floorHits.length > 0) {
      const pt = floorHits[0].point;
      this.customLookTarget = null;
      this.walkTarget = {
        x: Math.max(-13.8, Math.min(13.8, pt.x)),
        z: Math.max(-8.2, Math.min(8.2, pt.z)),
        sitChairIndex: -1,
      };
    }
  }

  private updateSelfMovement(dt: number): void {
    // 카메라 바라보는 방향 기준 WASD 이동 (saunagoyo ja() 방식)
    let forwardInput = 0;
    let rightInput = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp'))
      forwardInput += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown'))
      forwardInput -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight'))
      rightInput += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft'))
      rightInput -= 1;

    const speed = 2.4;

    if (forwardInput !== 0 || rightInput !== 0) {
      this.walkTarget = null;
      this.customLookTarget = null;
      this.cameraPreset = 'follow';

      const fx = -Math.sin(this.cameraAzimuth);
      const fz = -Math.cos(this.cameraAzimuth);
      const rx = Math.cos(this.cameraAzimuth);
      const rz = -Math.sin(this.cameraAzimuth);

      let moveX = fx * forwardInput + rx * rightInput;
      let moveZ = fz * forwardInput + rz * rightInput;
      const len = Math.hypot(moveX, moveZ) || 1;
      moveX /= len;
      moveZ /= len;

      this.selfX = Math.max(
        -13.8,
        Math.min(13.8, this.selfX + moveX * speed * dt)
      );
      this.selfZ = Math.max(
        -8.2,
        Math.min(8.2, this.selfZ + moveZ * speed * dt)
      );
      this.selfYaw = Math.atan2(moveX, moveZ);
      this.selfPose = 'walking';
      this.selfChairIndex = -1;
      this.broadcastSelfState(false);
      return;
    }

    if (this.walkTarget) {
      const dx = this.walkTarget.x - this.selfX;
      const dz = this.walkTarget.z - this.selfZ;
      const dist = Math.hypot(dx, dz);

      if (dist < 0.12) {
        this.selfX = this.walkTarget.x;
        this.selfZ = this.walkTarget.z;
        if (this.walkTarget.sitChairIndex >= 0) {
          const slot = STUDY_CHAIR_SLOTS[this.walkTarget.sitChairIndex];
          this.selfChairIndex = slot.index;
          this.selfYaw = slot.facingYaw;
          this.selfPose = 'sitting';
          this.callbacks.onSeatChanged(slot.index, slot.zoneName);
        } else {
          this.selfPose = 'standing';
          this.selfChairIndex = -1;
        }
        this.walkTarget = null;
        this.broadcastSelfState(true);
      } else {
        const step = Math.min(dist, speed * dt);
        this.selfX += (dx / dist) * step;
        this.selfZ += (dz / dist) * step;
        this.selfYaw = Math.atan2(dx, dz);
        this.selfPose = 'walking';
        this.selfChairIndex = -1;
        this.broadcastSelfState(false);
      }
      return;
    }

    if (this.selfPose === 'walking') {
      this.selfPose = 'standing';
      this.broadcastSelfState(true);
    }
  }

  private broadcastSelfState(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastStateBroadcastTime < 90) return;
    this.lastStateBroadcastTime = now;

    this.callbacks.onSelfStateChanged({
      pose: this.selfPose,
      chairIndex: this.selfChairIndex,
      x: Number(this.selfX.toFixed(2)),
      z: Number(this.selfZ.toFixed(2)),
      yaw: Number(this.selfYaw.toFixed(2)),
      lumosAt: this.selfLumosAt,
      bowAt: this.selfBowAt,
      focusUntil: this.selfFocusUntil,
    });
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    const elapsed = now * 0.001;
    const wallNow = Date.now();

    this.updateSelfMovement(dt);

    // 1. 물결 윤슬 및 폭포 텍스처 스크롤 애니메이션
    for (const item of this.scrolledTextures) {
      item.tex.offset.x = (item.tex.offset.x + item.vx * dt) % 1;
      item.tex.offset.y = (item.tex.offset.y + item.vy * dt) % 1;
    }

    // 2. 대나무 시시오도시(낙수대) 까딱거림
    this.bambooSpoutGroup.rotation.x = Math.sin(elapsed * 1.4) * 0.08;

    // 3. 모닥불 불꽃 일렁임
    this.campfireFlames.forEach((flame, idx) => {
      const s = 0.92 + Math.sin(elapsed * 8.5 + idx * 2.1) * 0.14;
      flame.scale.set(s, 0.9 + Math.cos(elapsed * 10 + idx) * 0.16, s);
    });
    this.campfireLight.intensity = 2.0 + Math.sin(elapsed * 9) * 0.35;

    // 4. 온천 고양이 쓰다듬기 애니메이션 (ai() in saunagoyo)
    if (this.onsenCat && this.onsenCat.petTimer >= 0) {
      this.onsenCat.petTimer += dt;
      const t = this.onsenCat.petTimer;
      if (t >= 2.6) {
        this.onsenCat.eyes.forEach((e) => (e.scale.y = 1.2));
        this.onsenCat.head.rotation.set(0, 0, 0);
        this.onsenCat.tail.rotation.set(0, 0, 0);
        this.onsenCat.petTimer = -1;
      } else {
        const squint = Math.sin(Math.min(1, t / 2.6) * Math.PI);
        this.onsenCat.eyes.forEach(
          (e) => (e.scale.y = Math.max(0.15, 1.2 - squint * 1.05))
        );
        this.onsenCat.head.rotation.z = 0.16 * squint;
        this.onsenCat.tail.rotation.y = Math.sin(t * 7) * 0.28 * squint;
      }
    }

    // 5. 아바타 업데이트 (실제 프로필과 모자·좌석 상태를 유지하며 프레임 보간)
    for (const [seat, mesh] of this.avatarMeshes.entries()) {
      const stored = this.latestVisitors.get(seat);
      if (!stored) continue;

      if (seat === this.selfSeat) {
        stored.pose = this.selfPose;
        stored.chairIndex = this.selfChairIndex;
        stored.x = this.selfX;
        stored.z = this.selfZ;
        stored.yaw = this.selfYaw;
        stored.lumosAt = this.selfLumosAt;
        stored.bowAt = this.selfBowAt;
        stored.focusUntil = this.selfFocusUntil;
        mesh.syncAppearance(stored, true, wallNow);
      }
      mesh.updateFrame(dt, elapsed, stored);

      // 카메라 뒤에 위치한 아바타의 이름표 스프라이트 반전 투영 방지 (뒤쪽 컬링)
      this.camera.getWorldDirection(this.tempCamDir);
      const toMeshX = mesh.group.position.x - this.camera.position.x;
      const toMeshZ = mesh.group.position.z - this.camera.position.z;
      const dot = toMeshX * this.tempCamDir.x + toMeshZ * this.tempCamDir.z;
      mesh.setLabelVisible(dot > 0.15);
    }

    // 집중 중인 좌석에만 히노끼 미니 트레이 표시
    for (const spot of this.bathSpots) {
      const isSelfSeatedHere =
        this.selfPose === 'sitting' && this.selfChairIndex === spot.slot.index;
      spot.floatingTrayGroup.visible = isSelfSeatedHere;
      if (isSelfSeatedHere && spot.slot.isWater) {
        spot.floatingTrayGroup.position.y =
          -0.02 + Math.sin(elapsed * 2.2 + spot.slot.index) * 0.015;
      }
    }

    // 6. 부드러운 방사형 수증기 스프라이트 상승 (Mr() in saunagoyo)
    for (const p of this.steamSprites) {
      p.age += dt;
      const progress = p.age / p.life;
      if (progress >= 1) {
        p.age = 0;
        p.sprite.position.set(
          p.baseX + rand(-0.25, 0.25),
          0.02,
          p.baseZ + rand(-0.25, 0.25)
        );
        p.sprite.material.opacity = 0;
        continue;
      }
      p.sprite.position.addScaledVector(p.vel, dt);
      const scale = p.s0 + (p.s1 - p.s0) * progress;
      p.sprite.scale.set(scale, scale, 1);
      p.sprite.material.opacity = p.maxOp * Math.sin(Math.PI * progress);
    }

    // 7. 물 위 소원 유자 둥실둥실 애니메이션
    for (const entry of this.wishEntries.values()) {
      entry.group.position.y =
        -0.02 + Math.sin(elapsed * 2.3 + entry.phase) * 0.022;
      entry.group.rotation.y += dt * 0.35;
    }

    // 8. 눈송이/꽃잎 파티클 낙하
    const posAttr = this.weatherParticles.geometry.getAttribute(
      'position'
    ) as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i += 1) {
      let y = posAttr.getY(i) - dt * 0.85;
      let x = posAttr.getX(i) + Math.sin(elapsed + i) * dt * 0.22;
      if (y < 0.1) {
        y = 14.0;
        x = (Math.random() - 0.5) * 34;
      }
      posAttr.setXY(i, x, y);
    }
    posAttr.needsUpdate = true;

    // 9. 죽통 물소리 파동 효과
    if (this.bellResonanceFlash > 0) {
      this.bellResonanceFlash = Math.max(
        0,
        this.bellResonanceFlash - dt * 0.45
      );
    }

    // 9-1. 살아 숨쉬는 원경 생태계 & 피아노 촛불 & 밤하늘 연출 프레임 갱신
    this.updateDynamicWorld(dt, elapsed, now);

    // 10. 카메라 부드러운 추적 (saunagoyo Jr() 방식: 캐릭터가 화면 중앙에 큼직하고 선명하게!)
    let desiredTargetX = this.selfX;
    let desiredTargetY = 0.85;
    let desiredTargetZ = this.selfZ;

    if (this.customLookTarget) {
      desiredTargetX = this.customLookTarget.x;
      desiredTargetY = this.customLookTarget.y;
      desiredTargetZ = this.customLookTarget.z;
    } else if (this.cameraPreset === 'overview') {
      desiredTargetX = 0;
      desiredTargetY = 1.1;
      desiredTargetZ = -0.8;
    } else if (this.cameraPreset === 'main_bath') {
      desiredTargetX = 0;
      desiredTargetY = 0.65;
      desiredTargetZ = 0.5;
    } else if (this.cameraPreset === 'pavilion') {
      desiredTargetX = 0;
      desiredTargetY = 1.35;
      desiredTargetZ = -7.6;
    } else if (this.cameraPreset === 'hinoki_bath') {
      desiredTargetX = 10.5;
      desiredTargetY = 0.75;
      desiredTargetZ = -1.0;
    } else if (this.cameraPreset === 'footbath') {
      desiredTargetX = -10.2;
      desiredTargetY = 0.75;
      desiredTargetZ = 3.2;
    }

    const camLerp = Math.min(1, dt * 7);
    this.cameraTarget.x += (desiredTargetX - this.cameraTarget.x) * camLerp;
    this.cameraTarget.y += (desiredTargetY - this.cameraTarget.y) * camLerp;
    this.cameraTarget.z += (desiredTargetZ - this.cameraTarget.z) * camLerp;
    this.cameraDistance +=
      (this.targetCameraDistance - this.cameraDistance) * camLerp;

    const horizDist = this.cameraDistance * Math.cos(this.cameraElevation);
    const camX =
      this.cameraTarget.x + Math.sin(this.cameraAzimuth) * horizDist;
    const camY = Math.max(
      0.45,
      this.cameraTarget.y + Math.sin(this.cameraElevation) * this.cameraDistance
    );
    const camZ =
      this.cameraTarget.z + Math.cos(this.cameraAzimuth) * horizDist;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.cameraTarget);

    this.composer.render();
  };

  /**
   * 살아 숨쉬는 생태계 (케이블카, 새, 반딧불이, 풍경, 유성우, 풍등, 불꽃) 프레임 갱신
   */
  private updateDynamicWorld(dt: number, elapsed: number, now: number): void {
    // 0. 한강 통근 전철 & 유람선 & 복셀 구름 & 윤슬 실시간 주행/항해
    if (this.commuterTrain) {
      this.commuterTrain.position.x = ((elapsed * 18) % 340) - 170;
    }

    if (this.hangangCruiseBoat) {
      this.hangangCruiseBoat.position.x = Math.sin(elapsed * 0.065) * 88;
      this.hangangCruiseBoat.rotation.z = Math.sin(elapsed * 1.2) * 0.02;
      this.hangangCruiseBoat.position.y = -2.15 + Math.sin(elapsed * 1.6) * 0.035;
    }

    for (const vc of this.voxelClouds) {
      vc.cloud.position.x = ((vc.baseX + elapsed * vc.speed + 250) % 500) - 250;
      vc.cloud.position.y += Math.sin(elapsed * 0.4 + vc.phase) * 0.004;
    }

    if (this.contrailAirliner) {
      this.contrailAirliner.position.x = ((elapsed * 4.5) % 360) - 180;
    }

    if (this.riverDucksGroup) {
      this.riverDucksGroup.position.y = -2.12 + Math.sin(elapsed * 1.8) * 0.025;
      this.riverDucksGroup.position.x = -16 + Math.sin(elapsed * 0.2) * 1.2;
    }

    if (this.goldenWaterGlints) {
      const gMat = this.goldenWaterGlints.material as THREE.MeshBasicMaterial;
      gMat.opacity = 0.65 + Math.sin(elapsed * 4.0) * 0.25;
    }

    // 1. 산악 케이블카 오르내림
    if (this.cableCarGroup) {
      const cx = Math.sin(elapsed * 0.08) * 35;
      this.cableCarGroup.position.x = cx;
      this.cableCarGroup.position.y = 23.5 - cx * 0.04;
      this.cableCarGroup.rotation.z = Math.sin(elapsed * 0.4) * 0.015;
    }

    // 2. 산새 무리 비행 & 날갯짓
    if (this.mountainBirdsGroup) {
      const birds = this.mountainBirdsGroup.children;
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
        b.position.z = -14 + Math.sin(angle) * u.rZ;
        b.position.y = u.baseY + Math.sin(elapsed * 0.8 + i) * 0.8;
        b.rotation.y = -angle + Math.PI / 2;

        const flap = Math.sin(elapsed * 7.2 + i * 1.5) * 0.45;
        const wL = b.getObjectByName('wingL');
        const wR = b.getObjectByName('wingR');
        if (wL) wL.rotation.z = flap;
        if (wR) wR.rotation.z = -flap;
      }
    }

    // 3. 반딧불이 유영 & 깜빡임
    if (this.firefliesMesh) {
      const { fireflyData, dummy } = this.firefliesMesh.userData as {
        fireflyData: Array<{
          baseX: number;
          baseY: number;
          baseZ: number;
          phase: number;
          speed: number;
        }>;
        dummy: THREE.Object3D;
      };
      for (let i = 0; i < fireflyData.length; i += 1) {
        const fd = fireflyData[i];
        const t = elapsed * fd.speed + fd.phase;
        const x = fd.baseX + Math.sin(t * 0.9) * 0.65;
        const y = fd.baseY + Math.sin(t * 1.4) * 0.35;
        const z = fd.baseZ + Math.cos(t * 0.8) * 0.65;
        const scale = Math.max(0.2, 0.85 + Math.sin(t * 4.5) * 0.45);

        dummy.position.set(x, y, z);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        this.firefliesMesh.setMatrixAt(i, dummy.matrix);
      }
      this.firefliesMesh.instanceMatrix.needsUpdate = true;
    }

    // 4. 풍경 단작(Tanzaku) 살랑거림
    if (this.windChimePaper) {
      this.windChimePaper.rotation.z =
        Math.sin(elapsed * 3.5) * 0.18 + Math.cos(elapsed * 1.8) * 0.08;
      this.windChimePaper.rotation.x = Math.sin(elapsed * 2.2) * 0.12;
    }

    // 5. 피아노 촛불 램프 미세 플리커
    if (this.pianoCandleLight) {
      this.pianoCandleLight.intensity =
        1.25 +
        Math.sin(elapsed * 11) * 0.28 +
        Math.cos(elapsed * 17) * 0.14;
    }

    // 6. 석양 윤슬 스크롤
    if (this.sunsetGlitterMesh && this.sunsetGlitterMesh.visible) {
      const gMat = this.sunsetGlitterMesh.material as THREE.MeshBasicMaterial;
      if (gMat.map) {
        gMat.map.offset.y = (gMat.map.offset.y + dt * 0.04) % 1;
        gMat.map.offset.x = (gMat.map.offset.x + dt * 0.015) % 1;
      }
    }

    // 7. 밤하늘 별똥별 유성우
    if (this.shootingStarMesh) {
      const isNight =
        this.currentRealtimeMood === 'aurora' ||
        this.currentRealtimeMood === 'rainstorm';
      if (isNight) {
        if (!this.shootingStarState.active && now > this.nextShootingStarTime) {
          this.shootingStarState.active = true;
          this.shootingStarState.startTime = now;
          const startAngle = Math.random() * Math.PI * 2;
          const startR = 65;
          this.shootingStarState.from.set(
            Math.cos(startAngle) * startR,
            28 + Math.random() * 12,
            -30 + Math.sin(startAngle) * 35
          );
          this.shootingStarState.to.copy(this.shootingStarState.from).add(
            new THREE.Vector3(
              -24 - Math.random() * 18,
              -14 - Math.random() * 8,
              8 + Math.random() * 12
            )
          );
          this.shootingStarMesh.visible = true;
        }

        if (this.shootingStarState.active) {
          const progress = (now - this.shootingStarState.startTime) / 1200;
          if (progress >= 1.0) {
            this.shootingStarState.active = false;
            this.shootingStarMesh.visible = false;
            this.nextShootingStarTime = now + 18000 + Math.random() * 20000;
          } else {
            const dummy = new THREE.Object3D();
            const count = 32;
            for (let i = 0; i < count; i += 1) {
              const t = Math.max(0, Math.min(1, progress - i * 0.012));
              dummy.position
                .copy(this.shootingStarState.from)
                .lerp(this.shootingStarState.to, t);
              const s = (1 - i / count) * 0.9;
              dummy.scale.set(s, s, s * 2.5);
              dummy.lookAt(this.shootingStarState.to);
              dummy.updateMatrix();
              this.shootingStarMesh.setMatrixAt(i, dummy.matrix);
            }
            this.shootingStarMesh.instanceMatrix.needsUpdate = true;
          }
        }
      } else {
        this.shootingStarMesh.visible = false;
      }
    }

    // 8. 밤의 소원 풍등 상승 & 먼산 온천 축제 불꽃놀이
    if (this.skyLanternsGroup && this.skyLanternsGroup.visible) {
      for (const l of this.skyLanternsGroup.children) {
        const u = l.userData as {
          baseX: number;
          baseY: number;
          baseZ: number;
          speed: number;
          rotSpeed: number;
        };
        l.position.y += u.speed * dt;
        l.rotation.y += u.rotSpeed * dt;
        l.position.x = u.baseX + Math.sin(elapsed * 0.6 + u.baseY) * 0.8;
        if (l.position.y > 32) {
          l.position.y = 4.0;
          u.baseX = (Math.random() - 0.5) * 36;
          l.position.x = u.baseX;
        }
      }
    }

    if (this.currentRealtimeMood === 'aurora') {
      this.fireworksTimer += dt;
      if (this.fireworksTimer > 8.5) {
        this.fireworksTimer = 0;
        const colors = [0xff7b90, 0xffd166, 0x06d6a0, 0x118ab2, 0xa594f9];
        const col = colors[Math.floor(Math.random() * colors.length)];
        this.fireworksActiveBurst = {
          color: col,
          pos: new THREE.Vector3(
            (Math.random() - 0.5) * 36,
            22 + Math.random() * 8,
            -45 - Math.random() * 15
          ),
          age: 0,
          maxLife: 2.2,
        };
      }

      if (this.fireworksActiveBurst) {
        this.fireworksActiveBurst.age += dt;
        const p =
          this.fireworksActiveBurst.age / this.fireworksActiveBurst.maxLife;
        if (p >= 1) {
          this.fireworksActiveBurst = null;
          if (this.fireworksFlashLight) this.fireworksFlashLight.intensity = 0;
          if (this.fireworksReflectLight)
            this.fireworksReflectLight.intensity = 0;
        } else {
          const flash = Math.sin(p * Math.PI) * 1.8;
          if (this.fireworksFlashLight) {
            this.fireworksFlashLight.color.setHex(
              this.fireworksActiveBurst.color
            );
            this.fireworksFlashLight.position.copy(
              this.fireworksActiveBurst.pos
            );
            this.fireworksFlashLight.intensity = flash * 1.5;
          }
          if (this.fireworksReflectLight) {
            this.fireworksReflectLight.color.setHex(
              this.fireworksActiveBurst.color
            );
            this.fireworksReflectLight.intensity = flash * 0.75;
          }
        }
      }
    }

    // 9. 실제 서울 실시간 하늘 주기적 갱신
    if (this.isRealTimeSkySync && Math.floor(elapsed) % 30 === 0) {
      this.setWeatherMood('realtime');
    }
  }

  public playLocalPianoNote(_note: number): void {
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      selfMesh.triggerMusicNote();
    }
  }

  public playRemotePianoNote(seat: number, _note: number): void {
    const mesh = this.avatarMeshes.get(seat);
    if (mesh) {
      mesh.triggerMusicNote();
    }
  }

  public toggleLieDown(): boolean {
    if (this.selfPose === 'lying') {
      this.selfPose = 'sitting';
      this.broadcastSelfState(true);
      return false;
    }
    this.selfPose = 'lying';
    this.broadcastSelfState(true);
    return true;
  }

  public setPianoPose(playing: boolean): void {
    if (playing) {
      this.selfPose = 'piano';
      this.selfX = 5.6;
      this.selfZ = -5.0;
      this.selfYaw = Math.PI;
    } else if (this.selfPose === 'piano') {
      this.selfPose = 'sitting';
    }
    this.broadcastSelfState(true);
  }

  public ringWindChime(): void {
    if (this.windChimePaper) {
      this.windChimePaper.rotation.z = 0.55;
    }
    this.callbacks.onWindChimeRung?.();
  }
}
