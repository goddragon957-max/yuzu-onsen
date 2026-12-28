import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { STUDY_CHAIR_SLOTS } from '@/scene/hallLayout';
import { TEX_HINOKI_BENCH, tileTexture } from '@/scene/proceduralTextures';
import {
  ScholarAvatarMesh,
  type SnackItemId,
} from '@/scene/ScholarAvatarMesh';
import {
  createBridgesAndBoatsModule,
  type BridgesAndBoatsModule,
} from '@/scene/world/bridgesAndBoats';
import {
  createHangangRiverModule,
  type HangangRiverModule,
} from '@/scene/world/hangangRiver';
import {
  createNodeulParkModule,
  type NodeulParkModule,
} from '@/scene/world/nodeulPark';
import {
  createOnsenPoolsModule,
  type OnsenPoolsModule,
} from '@/scene/world/onsenPools';
import {
  createSeoulSkylineModule,
  type SeoulSkylineModule,
} from '@/scene/world/seoulSkyline';
import {
  createSkyDomeModule,
  type SkyDomeModule,
} from '@/scene/world/skyDome';
import {
  MOOD_PALETTES,
  type ResolvedMoodId,
  type ScrolledTextureItem,
} from '@/scene/world/types';
import {
  createWildlifeAndEffectsModule,
  type WildlifeAndEffectsModule,
} from '@/scene/world/wildlifeAndEffects';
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

interface WishYuzuEntry {
  wish: WishCandle;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  phase: number;
}

export interface HallSceneCallbacks {
  onSelfStateChanged: (state: Omit<ScholarDynamicState, 'seat'>) => void;
  onWishCandleSelected: (wish: WishCandle) => void;
  onSeatChanged: (chairIndex: number, zoneName: string) => void;
  onToastMessage?: (msg: string) => void;
  onPianoOpenRequested?: () => void;
  onWindChimeRung?: () => void;
  onTrainProximity?: (proximity: number) => void;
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
  private readonly scrolledTextures: ScrolledTextureItem[] = [];
  private readonly wishEntries = new Map<string, WishYuzuEntry>();
  private readonly wishHitMeshes: THREE.Mesh[] = [];
  private readonly avatarMeshes = new Map<number, ScholarAvatarMesh>();
  private readonly latestVisitors = new Map<number, ScholarVisitor>();
  private readonly treeFoliageMeshes: THREE.Mesh[] = [];
  private readonly campfireFlames: THREE.Mesh[] = [];
  private readonly lanternLights: THREE.PointLight[] = [];

  // 모듈화된 7개 3D 월드 서브시스템
  private readonly skyDome: SkyDomeModule;
  private readonly hangangRiver: HangangRiverModule;
  private readonly bridgesAndBoats: BridgesAndBoatsModule;
  private readonly seoulSkyline: SeoulSkylineModule;
  private readonly onsenPools: OnsenPoolsModule;
  private readonly nodeulPark: NodeulParkModule;
  private readonly wildlifeAndEffects: WildlifeAndEffectsModule;

  private readonly ambientLight: THREE.AmbientLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly sunDirLight: THREE.DirectionalLight;
  private readonly campfireLight: THREE.PointLight;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;

  private isRealTimeSkySync = false;
  private lastRealtimeSyncSecond = -1;
  private lastTrainAudioTime = 0;

  // 42° 시네마틱 카메라 (노들섬 파크 원근 압축비)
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

    const initialPalette = MOOD_PALETTES.starlight;
    this.scene.background = new THREE.Color(initialPalette.backgroundHex);
    this.scene.fog = new THREE.Fog(
      initialPalette.fogHex,
      initialPalette.fogNear,
      initialPalette.fogFar
    );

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
    this.renderer.toneMappingExposure = 0.94;
    this.container.appendChild(this.renderer.domElement);

    // EffectComposer + UnrealBloomPass 후처리 파이프라인
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      initialPalette.bloomStrength,
      0.45,
      initialPalette.bloomThreshold
    );
    this.composer.addPass(this.bloomPass);

    // 자연스러운 3점 라이팅 + PCF 소프트 섀도우
    this.hemiLight = new THREE.HemisphereLight(
      initialPalette.hemiSkyHex,
      initialPalette.hemiGroundHex,
      initialPalette.hemiIntensity
    );
    this.hemiLight.position.set(0, 35, 0);
    this.scene.add(this.hemiLight);

    this.ambientLight = new THREE.AmbientLight(
      initialPalette.ambientHex,
      initialPalette.ambientIntensity
    );
    this.scene.add(this.ambientLight);

    this.sunDirLight = new THREE.DirectionalLight(
      initialPalette.sunLightHex,
      initialPalette.sunLightIntensity
    );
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

    const softFill = new THREE.DirectionalLight(0xc3d2ea, 0.24);
    softFill.position.set(-18, 12, 20);
    this.scene.add(softFill);

    this.campfireLight = new THREE.PointLight(0xff8c2b, 2.2, 9, 2);
    this.campfireLight.position.set(-10.2, 0.85, 3.2);
    this.scene.add(this.campfireLight);

    // 7개 월드 서브시스템 조립
    this.skyDome = createSkyDomeModule(this.scene);
    this.hangangRiver = createHangangRiverModule(this.scene);
    this.bridgesAndBoats = createBridgesAndBoatsModule(this.scene);
    this.seoulSkyline = createSeoulSkylineModule(this.scene);
    this.onsenPools = createOnsenPoolsModule(
      this.scene,
      this.walkableMeshes,
      this.scrolledTextures,
      this.lanternLights
    );
    this.nodeulPark = createNodeulParkModule(
      this.scene,
      this.walkableMeshes,
      this.lanternLights,
      this.treeFoliageMeshes,
      this.campfireFlames
    );
    this.wildlifeAndEffects = createWildlifeAndEffectsModule(this.scene);

    // 초기 분위기 동기화
    this.setWeatherMood('starlight');
    this.cameraTarget.set(this.selfX, 0.85, this.selfZ);

    this.bindInputEvents();
    this.animate();
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    this.customLookTarget = null;
    if (preset === 'overview') {
      this.targetCameraDistance = 23.0;
      this.cameraElevation = 0.34;
      this.cameraAzimuth = 0.04;
    } else if (preset === 'main_bath') {
      this.targetCameraDistance = 9.8;
      this.cameraElevation = 0.2;
      this.cameraAzimuth = 0.02;
    } else if (preset === 'pavilion') {
      this.targetCameraDistance = 8.4;
      this.cameraElevation = 0.16;
      this.cameraAzimuth = -0.14;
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
   * 5가지 시간대·계절 분위기 전환 (낮 / 봄 벚꽃 여명 / 황금 노을 / 별밤 불꽃놀이 / 실제 서울 하늘)
   */
  public setWeatherMood(mood: WeatherMood): void {
    let resolved: ResolvedMoodId;
    if (mood === 'realtime') {
      this.isRealTimeSkySync = true;
      const solar = this.getSeoulSolarState();
      if (solar.phase === 'day') resolved = 'starlight';
      else if (solar.phase === 'sunset' || solar.phase === 'dusk')
        resolved = 'rainstorm';
      else if (solar.phase === 'night') resolved = 'aurora';
      else resolved = 'dawn';
    } else {
      this.isRealTimeSkySync = false;
      resolved = mood;
    }

    const palette = MOOD_PALETTES[resolved];
    this.scene.background = new THREE.Color(palette.backgroundHex);
    this.scene.fog = new THREE.Fog(
      palette.fogHex,
      palette.fogNear,
      palette.fogFar
    );

    this.hemiLight.color.setHex(palette.hemiSkyHex);
    this.hemiLight.groundColor.setHex(palette.hemiGroundHex);
    this.hemiLight.intensity = palette.hemiIntensity;

    this.ambientLight.color.setHex(palette.ambientHex);
    this.ambientLight.intensity = palette.ambientIntensity;

    this.sunDirLight.color.setHex(palette.sunLightHex);
    this.sunDirLight.intensity = palette.sunLightIntensity;

    this.bloomPass.strength = palette.bloomStrength;
    this.bloomPass.threshold = palette.bloomThreshold;

    this.updateTreeFoliageColor(palette.foliageHex);
    this.setLanternIntensity(palette.lanternIntensity);

    this.skyDome.applyMood(palette);
    this.hangangRiver.applyMood(palette);
    this.bridgesAndBoats.applyMood(palette);
    this.seoulSkyline.applyMood(palette);
    this.onsenPools.applyMood(palette);
    this.nodeulPark.applyMood(palette);
    this.wildlifeAndEffects.applyMood(palette);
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
      desc = '실제 서울 맑은 노들섬 낮';
    } else if (altitude > -1 && hourAngle >= 0) {
      phase = 'sunset';
      desc = '실제 서울 황금빛 노을 & 윤슬';
    } else if (altitude > -7 && hourAngle >= 0) {
      phase = 'dusk';
      desc = '실제 서울 매직아워 황혼';
    } else if (altitude <= -7) {
      phase = 'night';
      desc = '실제 서울 별빛 밤하늘 & 불꽃놀이';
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
    this.onsenPools.triggerSplashRipple(this.selfX, this.selfZ);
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

  public setSelfSnack(itemId: SnackItemId): void {
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      selfMesh.setHeldSnack(itemId);
    }
  }

  public triggerSelfUseSnack(): boolean {
    const selfMesh = this.avatarMeshes.get(this.selfSeat);
    if (selfMesh) {
      return selfMesh.triggerUseSnack();
    }
    return false;
  }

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
    this.targetCameraDistance = 9.8;
    this.callbacks.onSeatChanged(chosen.index, chosen.zoneName);
    this.broadcastSelfState(true);
  }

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
    this.onsenPools.triggerSplashRipple(0.75, 1.42);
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
          Math.min(26.0, this.targetCameraDistance * (1 + e.deltaY * 0.0012))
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

    // 0. 야외 피아노 클릭 시 피아노로 이동 & 연주 트레이 오픈
    const pianoHits = this.raycaster.intersectObject(
      this.nodeulPark.pianoHitMesh,
      false
    );
    if (pianoHits.length > 0) {
      this.customLookTarget = null;
      this.walkTarget = { x: 7.4, z: -6.0, sitChairIndex: -1 };
      this.selfYaw = Math.PI;
      this.selfPose = 'piano';
      this.broadcastSelfState(true);
      this.callbacks.onPianoOpenRequested?.();
      this.callbacks.onToastMessage?.(
        '야외 피아노에 앉았어요. 건반을 눌러 맑은 피아노 멜로디를 연주해보세요 🎹'
      );
      return;
    }

    // 0-1. 처마 밑 풍경 클릭 시 청아한 소리와 흔들림
    const chimeHits = this.raycaster.intersectObject(
      this.wildlifeAndEffects.windChimeHitMesh,
      false
    );
    if (chimeHits.length > 0) {
      this.ringWindChime();
      this.callbacks.onToastMessage?.('강바람에 풍경이 짤랑 흔들렸어요 🎐');
      return;
    }

    // 1. 온천 고양이 클릭 시 쓰다듬기 반응
    const catHits = this.raycaster.intersectObject(
      this.nodeulPark.onsenCat.hitMesh,
      false
    );
    if (catHits.length > 0) {
      this.nodeulPark.onsenCat.petTimer = 0;
      const selfMesh = this.avatarMeshes.get(this.selfSeat);
      if (selfMesh) {
        selfMesh.triggerBow();
      }
      this.callbacks.onToastMessage?.(
        '온천 고양이를 쓰다듬었어요. 골골송을 부르며 눈을 감아요 🐱'
      );
      return;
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
      this.onsenPools.spotHitMeshes,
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
        z: Math.max(-9.4, Math.min(8.2, pt.z)),
        sitChairIndex: -1,
      };
    }
  }

  private updateSelfMovement(dt: number): void {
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
        -9.4,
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

    // 1. 폭포 텍스처 스크롤 애니메이션
    for (const item of this.scrolledTextures) {
      item.tex.offset.x = (item.tex.offset.x + item.vx * dt) % 1;
      item.tex.offset.y = (item.tex.offset.y + item.vy * dt) % 1;
    }

    // 2. 모닥불 불꽃 일렁임
    this.campfireFlames.forEach((flame, idx) => {
      const s = 0.92 + Math.sin(elapsed * 8.5 + idx * 2.1) * 0.14;
      flame.scale.set(s, 0.9 + Math.cos(elapsed * 10 + idx) * 0.16, s);
    });
    this.campfireLight.intensity = 2.0 + Math.sin(elapsed * 9) * 0.35;

    // 3. 온천 고양이 쓰다듬기 애니메이션
    const cat = this.nodeulPark.onsenCat;
    if (cat.petTimer >= 0) {
      cat.petTimer += dt;
      const t = cat.petTimer;
      if (t >= 2.6) {
        cat.eyes.forEach((e) => (e.scale.y = 1.2));
        cat.head.rotation.set(0, 0, 0);
        cat.tail.rotation.set(0, 0, 0);
        cat.petTimer = -1;
      } else {
        const squint = Math.sin(Math.min(1, t / 2.6) * Math.PI);
        cat.eyes.forEach(
          (e) => (e.scale.y = Math.max(0.15, 1.2 - squint * 1.05))
        );
        cat.head.rotation.z = 0.16 * squint;
        cat.tail.rotation.y = Math.sin(t * 7) * 0.28 * squint;
      }
    }

    // 4. 아바타 업데이트 & 후면 이름표 컬링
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

      this.camera.getWorldDirection(this.tempCamDir);
      const toMeshX = mesh.group.position.x - this.camera.position.x;
      const toMeshZ = mesh.group.position.z - this.camera.position.z;
      const dot = toMeshX * this.tempCamDir.x + toMeshZ * this.tempCamDir.z;
      mesh.setLabelVisible(dot > 0.15);
    }

    // 좌석 미니 트레이 표시
    for (const spot of this.onsenPools.bathSpots) {
      const isSelfSeatedHere =
        this.selfPose === 'sitting' && this.selfChairIndex === spot.slot.index;
      spot.floatingTrayGroup.visible = isSelfSeatedHere;
      if (isSelfSeatedHere && spot.slot.isWater) {
        spot.floatingTrayGroup.position.y =
          -0.02 + Math.sin(elapsed * 2.2 + spot.slot.index) * 0.015;
      }
    }

    // 5. 물 위 소원 유자 둥실둥실 애니메이션
    for (const entry of this.wishEntries.values()) {
      entry.group.position.y =
        -0.02 + Math.sin(elapsed * 2.3 + entry.phase) * 0.022;
      entry.group.rotation.y += dt * 0.35;
    }

    // 6. 죽통 파동 감쇠
    if (this.bellResonanceFlash > 0) {
      this.bellResonanceFlash = Math.max(
        0,
        this.bellResonanceFlash - dt * 0.45
      );
    }

    // 7. 7개 월드 서브시스템 프레임 갱신 & 전철 수면반사/오디오/불꽃 연동
    this.bridgesAndBoats.update(dt, elapsed);
    this.seoulSkyline.update(dt, elapsed);
    this.onsenPools.update(dt, elapsed);
    this.nodeulPark.update(dt, elapsed);
    this.wildlifeAndEffects.update(dt, elapsed, now);

    const fwState = this.wildlifeAndEffects.getFireworkLightState();
    this.skyDome.setFlash(fwState.intensity, fwState.color);
    this.skyDome.update(dt, elapsed);
    this.hangangRiver.update(
      dt,
      elapsed,
      this.bridgesAndBoats.getTrainX(),
      fwState
    );

    if (now - this.lastTrainAudioTime > 200) {
      this.lastTrainAudioTime = now;
      this.callbacks.onTrainProximity?.(
        this.bridgesAndBoats.getTrainProximity()
      );
    }

    if (this.isRealTimeSkySync) {
      const sec = Math.floor(elapsed);
      if (sec % 30 === 0 && sec !== this.lastRealtimeSyncSecond) {
        this.lastRealtimeSyncSecond = sec;
        this.setWeatherMood('realtime');
      }
    }

    // 8. 시네마틱 카메라 추적 보간
    let desiredTargetX = this.selfX;
    let desiredTargetY = 0.85;
    let desiredTargetZ = this.selfZ;

    if (this.customLookTarget) {
      desiredTargetX = this.customLookTarget.x;
      desiredTargetY = this.customLookTarget.y;
      desiredTargetZ = this.customLookTarget.z;
    } else if (this.cameraPreset === 'overview') {
      desiredTargetX = 0;
      desiredTargetY = 1.25;
      desiredTargetZ = -1.8;
    } else if (this.cameraPreset === 'main_bath') {
      desiredTargetX = 0;
      desiredTargetY = 0.72;
      desiredTargetZ = 0.5;
    } else if (this.cameraPreset === 'pavilion') {
      desiredTargetX = 4.6;
      desiredTargetY = 1.2;
      desiredTargetZ = -6.8;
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
      this.selfX = 7.4;
      this.selfZ = -6.0;
      this.selfYaw = Math.PI;
    } else if (this.selfPose === 'piano') {
      this.selfPose = 'sitting';
    }
    this.broadcastSelfState(true);
  }

  public ringWindChime(): void {
    this.wildlifeAndEffects.ringWindChime();
    this.callbacks.onWindChimeRung?.();
  }
}
