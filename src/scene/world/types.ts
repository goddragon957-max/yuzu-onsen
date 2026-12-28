import * as THREE from 'three';
import type { StudyChairSlot } from '@/scene/hallLayout';

export type ResolvedMoodId = 'starlight' | 'dawn' | 'rainstorm' | 'aurora';

export interface ScrolledTextureItem {
  tex: THREE.Texture;
  vx: number;
  vy: number;
}

export interface BathSpotProps {
  slot: StudyChairSlot;
  spotHitMesh: THREE.Mesh;
  floatingTrayGroup: THREE.Group;
}

export interface OnsenCatRig {
  root: THREE.Group;
  head: THREE.Group;
  eyes: [THREE.Mesh, THREE.Mesh];
  tail: THREE.Group;
  hitMesh: THREE.Mesh;
  petTimer: number;
}

export interface FireworkLightState {
  active: boolean;
  pos: THREE.Vector3;
  color: THREE.Color;
  intensity: number;
}

export interface MoodPalette {
  id: ResolvedMoodId;
  nightFactor: number;
  sunsetFactor: number;
  backgroundHex: number;
  fogHex: number;
  fogNear: number;
  fogFar: number;
  skyTopHex: number;
  skyHorizonHex: number;
  skyBottomHex: number;
  sunDirection: [number, number, number];
  sunGlow: number;
  sunColorHex: number;
  sunLightHex: number;
  sunLightIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  ambientHex: number;
  ambientIntensity: number;
  bloomStrength: number;
  bloomThreshold: number;
  riverDeepHex: number;
  riverShallowHex: number;
  riverFoamHex: number;
  onsenDeepHex: number;
  onsenShallowHex: number;
  steamColorHex: number;
  steamOpacityScale: number;
  cloudTintHex: number;
  particleColorHex: number;
  particleSize: number;
  particleOpacity: number;
  foliageHex: number;
  lanternIntensity: number;
}

export const MOOD_PALETTES: Record<ResolvedMoodId, MoodPalette> = {
  starlight: {
    id: 'starlight',
    nightFactor: 0.0,
    sunsetFactor: 0.0,
    backgroundHex: 0xd0e2ea,
    fogHex: 0xd4e4ec,
    fogNear: 175,
    fogFar: 920,
    skyTopHex: 0x6289b5,
    skyHorizonHex: 0xd9e9f0,
    skyBottomHex: 0xb7cdd6,
    sunDirection: [32, 46, -24],
    sunGlow: 0.95,
    sunColorHex: 0xfff5da,
    sunLightHex: 0xffe4b8,
    sunLightIntensity: 2.35,
    hemiSkyHex: 0xdde8f5,
    hemiGroundHex: 0x73795e,
    hemiIntensity: 0.68,
    ambientHex: 0xfff0dc,
    ambientIntensity: 0.22,
    bloomStrength: 0.22,
    bloomThreshold: 0.9,
    riverDeepHex: 0x456e85,
    riverShallowHex: 0x729cb0,
    riverFoamHex: 0xeef6fa,
    onsenDeepHex: 0x3b8f94,
    onsenShallowHex: 0x7ad4cc,
    steamColorHex: 0xfffdf8,
    steamOpacityScale: 0.9,
    cloudTintHex: 0xffffff,
    particleColorHex: 0xffffff,
    particleSize: 0.12,
    particleOpacity: 0.65,
    foliageHex: 0x376944,
    lanternIntensity: 0.65,
  },
  dawn: {
    id: 'dawn',
    nightFactor: 0.14,
    sunsetFactor: 0.55,
    backgroundHex: 0xebd1d6,
    fogHex: 0xecd4d8,
    fogNear: 160,
    fogFar: 860,
    skyTopHex: 0x6f7fa8,
    skyHorizonHex: 0xf7c5cc,
    skyBottomHex: 0xdfb2ba,
    sunDirection: [42, 22, -32],
    sunGlow: 1.25,
    sunColorHex: 0xffd7c8,
    sunLightHex: 0xffd2d9,
    sunLightIntensity: 2.15,
    hemiSkyHex: 0xffe6ee,
    hemiGroundHex: 0x6a5552,
    hemiIntensity: 0.66,
    ambientHex: 0xffdfea,
    ambientIntensity: 0.22,
    bloomStrength: 0.28,
    bloomThreshold: 0.86,
    riverDeepHex: 0x5c6f8a,
    riverShallowHex: 0x9fa0b8,
    riverFoamHex: 0xfff0f3,
    onsenDeepHex: 0x4e969c,
    onsenShallowHex: 0x92dcd6,
    steamColorHex: 0xfff2f5,
    steamOpacityScale: 1.0,
    cloudTintHex: 0xffe6ec,
    particleColorHex: 0xffadc4,
    particleSize: 0.17,
    particleOpacity: 0.85,
    foliageHex: 0xe79bb2,
    lanternIntensity: 1.05,
  },
  rainstorm: {
    id: 'rainstorm',
    nightFactor: 0.32,
    sunsetFactor: 1.0,
    backgroundHex: 0xe4a785,
    fogHex: 0xe2a888,
    fogNear: 145,
    fogFar: 820,
    skyTopHex: 0x3d3f69,
    skyHorizonHex: 0xf49a60,
    skyBottomHex: 0xd96e4c,
    sunDirection: [-28, 12, -52],
    sunGlow: 1.75,
    sunColorHex: 0xffb35c,
    sunLightHex: 0xff9b52,
    sunLightIntensity: 2.55,
    hemiSkyHex: 0xffcfb3,
    hemiGroundHex: 0x5e4134,
    hemiIntensity: 0.62,
    ambientHex: 0xffc69e,
    ambientIntensity: 0.2,
    bloomStrength: 0.34,
    bloomThreshold: 0.82,
    riverDeepHex: 0x3b4863,
    riverShallowHex: 0x8e6b6b,
    riverFoamHex: 0xffe1c2,
    onsenDeepHex: 0x3e7e82,
    onsenShallowHex: 0x88c7b8,
    steamColorHex: 0xffe3c8,
    steamOpacityScale: 1.1,
    cloudTintHex: 0xffc49c,
    particleColorHex: 0xf5923e,
    particleSize: 0.15,
    particleOpacity: 0.78,
    foliageHex: 0xb8522d,
    lanternIntensity: 1.55,
  },
  aurora: {
    id: 'aurora',
    nightFactor: 1.0,
    sunsetFactor: 0.0,
    backgroundHex: 0x0b1224,
    fogHex: 0x101930,
    fogNear: 140,
    fogFar: 760,
    skyTopHex: 0x050918,
    skyHorizonHex: 0x1a2748,
    skyBottomHex: 0x0d152a,
    sunDirection: [34, 34, -46],
    sunGlow: 0.35,
    sunColorHex: 0xd6e4ff,
    sunLightHex: 0x7b98cf,
    sunLightIntensity: 0.72,
    hemiSkyHex: 0x304570,
    hemiGroundHex: 0x171d29,
    hemiIntensity: 0.45,
    ambientHex: 0x293957,
    ambientIntensity: 0.24,
    bloomStrength: 0.44,
    bloomThreshold: 0.74,
    riverDeepHex: 0x0c172b,
    riverShallowHex: 0x1a304d,
    riverFoamHex: 0x7f9ab8,
    onsenDeepHex: 0x1f525c,
    onsenShallowHex: 0x458e96,
    steamColorHex: 0xd4e2f5,
    steamOpacityScale: 1.18,
    cloudTintHex: 0x2c3b5c,
    particleColorHex: 0xffe885,
    particleSize: 0.11,
    particleOpacity: 0.52,
    foliageHex: 0x1d3b29,
    lanternIntensity: 2.35,
  },
};

export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}
