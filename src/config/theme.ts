import type { Theme, ThemeName } from '@/types';

/**
 * Visual themes. A level picks one with `"theme": "streets"`.
 *
 * Every Decodify theme is a neon night palette for one layer of Neo-Dhaka.
 * The starter names (`meadow`, `cave`, `dusk`) still work and map to the
 * closest neon look, so old levels keep loading.
 */
const streets: Theme = {
  sky: 0x0d0b26,
  skyLow: 0x3a1450,
  hillFar: 0x1a1640,
  hillNear: 0x241d55,
  cloud: 0x6a3a8a,
  accent: 0x2ef2ff,
  lights: [0x2ef2ff, 0xff2fd6, 0xffe14d],
  rain: 0.25,
  scenery: 'dawn',
};

const rooftops: Theme = {
  sky: 0x120a2a,
  skyLow: 0x6a1d4a,
  hillFar: 0x22163f,
  hillNear: 0x30204f,
  cloud: 0x9a4a7a,
  accent: 0xff2fd6,
  lights: [0xff2fd6, 0xffe14d, 0xff8a3d],
  rain: 0.2,
  scenery: 'sunset',
};

const mines: Theme = {
  sky: 0x04120e,
  skyLow: 0x0b2f25,
  hillFar: 0x0c241e,
  hillNear: 0x12332a,
  cloud: 0x1f5a48,
  accent: 0x5dff9b,
  lights: [0x5dff9b, 0x2ef2ff],
  rain: 0.7,
  scenery: 'forest',
};

const core: Theme = {
  sky: 0x14040c,
  skyLow: 0x3d0b1f,
  hillFar: 0x2a0b1a,
  hillNear: 0x3a1024,
  cloud: 0x7a1f3a,
  accent: 0xff3b5c,
  lights: [0xff3b5c, 0x3d7bff],
  rain: 0.45,
  scenery: 'storm',
};

const voidTheme: Theme = {
  sky: 0x000000,
  skyLow: 0x1a0024,
  hillFar: 0x12001a,
  hillNear: 0x1d0029,
  cloud: 0x4a0a5a,
  accent: 0xff2fd6,
  lights: [0xff2fd6, 0xff3b5c],
  rain: 1,
  scenery: 'night',
};

export const THEMES: Record<ThemeName, Theme> = {
  streets,
  rooftops,
  mines,
  core,
  void: voidTheme,
  // Starter names, kept for compatibility.
  meadow: streets,
  dusk: rooftops,
  cave: mines,
};

export function resolveTheme(name?: string): Theme {
  if (name && name in THEMES) return THEMES[name as ThemeName];
  return THEMES.streets;
}
