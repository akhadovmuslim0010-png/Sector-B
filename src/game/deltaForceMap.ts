import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { getMilitaryStencilTexture } from './models';
import { batchStaticGroupMeshes } from './meshBatching';
import { getTerrainHeight, getTerrainNormal, isOnRoad } from './rules';
import {
  buildRoomCullingGraph,
  assignPointToRoom,
  type RoomCullingGraph,
  type RoomNode,
  type RoomPropData,
} from './roomCulling';
import type { GameTextureSet } from './textures';
import { ARENA_COLLIDERS, type RectCollider, type SectorId, type SectorOwner, type WalkableSurface } from './types';
import { applyBoxWorldUVs } from './utils';

let _mapAnisotropyCap = 8;

export function setMapAnisotropyCap(cap: number) {
  _mapAnisotropyCap = Math.max(1, Math.min(8, Math.floor(cap)));
}

/**
 * ============================================================================
 * VERIFIED PUBLIC CC0 3D ASSET MANIFEST (.glb)
 * Every URL below is HTTP 200 OK with `access-control-allow-origin: *` via jsDelivr.
 * If you want to swap in your own downloaded `.glb`, replace any URL right here.
 * Primary CDN failures automatically retry once against `raw.githubusercontent.com`.
 * ============================================================================
 */
export const ASSET_MANIFEST: Record<string, string> = {
  // Military Vehicles & Armor
  tankMain:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-tank/quaternius-tank.glb',
  tankHeavy:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/tank_pack/Tank2.glb',
  tankScout:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/tank_pack/Tank3.glb',
  truckUtility:
    'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/CesiumMilkTruck/glTF-Binary/CesiumMilkTruck.glb',

  // Military Fortifications, Sandbags & Towers
  sandbags:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-bags/quaternius-bags.glb',
  sandbagTrench:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-sack-trench/quaternius-sack-trench.glb',
  guardTower:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-guard-tower/quaternius-guard-tower.glb',
  fortifiedFence:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/kenney-fence-fortified/kenney-fence-fortified.glb',
  metalFence:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Fence.glb',
  commandTent:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/survival_pack/Tent.glb',

  // Shipping Containers, Crates, Barrels & Industrial Refinery
  container:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/modular_sci_fi/Props_ContainerFull.glb',
  crate:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-cube-crate/quaternius-cube-crate.glb',
  crateLong:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/modular_sci_fi/Props_CrateLong.glb',
  crateStack:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/real_time_strategy_pack/Crate_Big_Stack2.glb',
  weaponLootbox:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Lootbox.glb',
  barrel:
    'https://cdn.jsdelivr.net/gh/dhb118/opentop@main/public/assets/vendor/poly-pizza/quaternius-barrel/quaternius-barrel.glb',
  propaneTank:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/survival_pack/PropaneTank.glb',
  fuelSilo:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Tank.glb',
  pipeStraight:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Pipe_1.glb',
  pipeThick:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Pipe_2.glb',

  // Military Turrets, Industrial HVAC, Tactical Consoles & Blast Fixtures (verified HTTP 200 OK)
  turretCannon:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Turret_Cannon.glb',
  turretDouble:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Turret_GunDouble.glb',
  hvacUnit:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/AC_Stacked.glb',
  tacticalConsole:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Computer_Large.glb',
  hazardSign:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Sign_Corner_Hazard.glb',
  blastDoor:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Door.glb',
  steelSupport:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Support_Long.glb',
  steelRail:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Rail_Long.glb',
  radarAntenna1:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Antenna_1.glb',
  radarAntenna2:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/cyberpunk_pack/Antenna_2.glb',
  streetlight:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/street_pack/Streetlight_Single.glb',

  // Operations Interior Props (desks, shelves, cabinets, chairs, pillars)
  shelfTall:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/modular_sci_fi/Props_Shelf_Tall.glb',
  shelfLarge:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Shelf_Large.glb',
  bookshelf:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Bookshelf.glb',
  tableLarge:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Table_RoundLarge.glb',
  chair:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Chair_1.glb',
  cabinet:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Kitchen_Cabinet1.glb',
  pillar:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/house_interior_pack/Column_SquareBig.glb',

  // Valley Environment Scatter (real GLB tree & bush models — zero primitive cone trees!)
  pineTree:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/PineTree_1.glb',
  pineTree2:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/PineTree_2.glb',
  pineTree3:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/PineTree_3.glb',
  commonTree1:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/CommonTree_1.glb',
  commonTree2:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/CommonTree_2.glb',
  commonTree3:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/CommonTree_3.glb',
  bush1:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/Bush_1.glb',
  bush2:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/Bush_2.glb',
  rock:
    'https://cdn.jsdelivr.net/gh/trebeljahr/quaternius-showcase@main/public/glb/nature_pack/Rock_1.glb',
};

export interface WarfareSectorDef {
  id: SectorId;
  name: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  initialOwner: SectorOwner;
}

/**
 * 6 Contested Warfare Sectors spanning the full 500m x 500m valley:
 * A (South HQ) <-> F (West Bridgehead) <-> C (Central Bazaar) <-> E (East Comms Ridge)
 *                  D (Refinery & Silos) <-> B (North Container Yard & Hangars)
 */
export const WARFARE_SECTORS: WarfareSectorDef[] = [
  { id: 'A', name: 'ALPHA', label: 'Forward HQ & Staging Base', x: 0, z: 145, radius: 18, initialOwner: 'blu' },
  { id: 'B', name: 'BRAVO', label: 'Container Yard & Hangars', x: 0, z: -96, radius: 18, initialOwner: 'red' },
  { id: 'C', name: 'CHARLIE', label: 'Central Urban Bazaar', x: 0, z: -8, radius: 14, initialOwner: 'neutral' },
  { id: 'D', name: 'DELTA', label: 'Refinery & Fuel Silos', x: -116, z: -86, radius: 18, initialOwner: 'red' },
  { id: 'E', name: 'ECHO', label: 'Comms Ridge & Radar Outpost', x: 112, z: -24, radius: 16, initialOwner: 'neutral' },
  { id: 'F', name: 'FOXTROT', label: 'Checkpoint & Bridgehead', x: -102, z: 20, radius: 17, initialOwner: 'blu' },
];

export interface InteriorWallSpec {
  ox: number; // wall center relative to building center X
  oz: number; // wall center relative to building center Z
  axis: 'x' | 'z'; // 'x' runs East-West, 'z' runs North-South
  length: number;
  doorOffset?: number; // doorway offset along axis (omit for solid divider)
  doorWidth?: number; // default 3.1m
  hasWindow?: boolean;
}

export interface InteriorRoomSpec {
  id: string;
  name: string;
  ox: number;
  oz: number;
  w: number;
  d: number;
}

export interface SecondFloorPropSpec {
  asset: keyof typeof ASSET_MANIFEST;
  ox: number;
  oz: number;
  scale: number;
  rotY?: number;
  solid?: boolean;
  colW?: number;
  colD?: number;
  colH?: number;
}

export interface SecondFloorSpec {
  w: number;
  d: number;
  height: number;
  wallColor?: number;
  westDoor?: { offset: number; width: number };
  eastDoor?: { offset: number; width: number };
  interiorWalls: InteriorWallSpec[];
  rooms: InteriorRoomSpec[];
  interiorProps: SecondFloorPropSpec[];
}

export interface EnterableBuildingSpec {
  id: string;
  sector: SectorId;
  name: string;
  x: number;
  z: number;
  w: number; // exterior width X
  d: number; // exterior depth Z
  floorHeight: number; // height to rooftop / 2nd floor deck
  hasRooftop: boolean;
  hasStairs: boolean;
  stairSide: 'west' | 'east' | 'north' | 'south';
  doorWidth?: number;
  wallColor: number;
  trimColor: number;
  openings: {
    northDoor: boolean;
    southDoor: boolean;
    eastDoor: boolean;
    westDoor: boolean;
    windows: boolean;
  };
  extraDoors?: Array<{
    wall: 'north' | 'south';
    offset: number;
    width: number;
    labelTitle?: string;
    labelSub?: string;
    accent?: string;
  }>;
  interiorStair?: {
    minX: number; // world space
    maxX: number;
    minZ: number;
    maxZ: number;
    climbDir: '-z' | '+z';
  };
  interiorWalls?: InteriorWallSpec[];
  rooms?: InteriorRoomSpec[];
  interiorProps: SecondFloorPropSpec[];
  secondFloor?: SecondFloorSpec;
}

/**
 * 7 Major Operations-Style FULLY ENTERABLE Tactical Complexes:
 * Headlined by the central 30m x 44m multi-room `op-central-complex` right in front of spawn,
 * complete with interior partitions, flanking doorways, interior stairwell, rooftop command deck,
 * tactical lighting, and `.glb` Operations furnishings!
 */
export const ENTERABLE_BUILDINGS: EnterableBuildingSpec[] = [
  // Centerpiece Operations Complex (Sector C — Unified 56m x 44m Raid HQ + Integrated West DEPOT & East HANGAR!)
  {
    id: 'op-central-complex',
    sector: 'C',
    name: 'Mərkəzi Operasion Kompleksi',
    x: 0,
    z: -12,
    w: 56,
    d: 44,
    floorHeight: 4.8,
    hasRooftop: true,
    hasStairs: false,
    stairSide: 'north',
    doorWidth: 4.4,
    wallColor: 0x626b62,
    trimColor: 0x3a434a,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: true, windows: true },
    extraDoors: [
      {
        wall: 'south',
        offset: -21.5,
        width: 5.4,
        labelTitle: 'DEPOT 01',
        labelSub: 'MUNITIONS & LOGISTICS',
        accent: '#d65f3e',
      },
      {
        wall: 'south',
        offset: 21.5,
        width: 5.4,
        labelTitle: 'HANGAR 03',
        labelSub: 'ARMORED VEHICLE BAY',
        accent: '#e6a82e',
      },
      { wall: 'north', offset: -21.5, width: 4.8 },
      { wall: 'north', offset: 21.5, width: 4.8 },
    ],
    interiorStair: {
      minX: 2.3,
      maxX: 5.1,
      minZ: -25.0,
      maxZ: -15.0,
      climbDir: '-z',
    },
    interiorWalls: [
      // West Wing Longitudinal Divider (South Atrium <-> West Armory & Munitions)
      { ox: -6.0, oz: 15.5, axis: 'z', length: 13.0, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
      { ox: -6.0, oz: 3.5, axis: 'z', length: 11.0, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
      { ox: -10.5, oz: 9.0, axis: 'x', length: 9.0, doorOffset: -1.5, doorWidth: 3.2 },
      // East Wing Longitudinal Divider (South Atrium <-> East Tactical Command)
      { ox: 6.0, oz: 15.5, axis: 'z', length: 13.0, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
      { ox: 6.0, oz: 3.5, axis: 'z', length: 11.0, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
      { ox: 10.5, oz: 9.0, axis: 'x', length: 9.0, doorOffset: 1.5, doorWidth: 3.2 },
      // Mid-Complex Transverse Security Wall (3 Breach Lanes into North Server/Vault Wing!)
      { ox: -10.5, oz: -2.0, axis: 'x', length: 9.0, doorOffset: 0, doorWidth: 3.2 },
      { ox: 0.0, oz: -2.0, axis: 'x', length: 12.0, doorOffset: 0, doorWidth: 4.4, hasWindow: true },
      { ox: 10.5, oz: -2.0, axis: 'x', length: 9.0, doorOffset: 0, doorWidth: 3.2 },
      // North Wing Server & Vault Partition Walls
      { ox: -5.5, oz: -12.0, axis: 'z', length: 20.0, doorOffset: 0, doorWidth: 3.4, hasWindow: true },
      { ox: 5.5, oz: -12.0, axis: 'z', length: 20.0, doorOffset: 0, doorWidth: 3.4, hasWindow: true },
      // Integrated West DEPOT 01 Spine & Interior Bay Portal
      { ox: -15.0, oz: 12.0, axis: 'z', length: 20.0, doorOffset: 3.0, doorWidth: 3.6, hasWindow: true },
      { ox: -15.0, oz: -10.0, axis: 'z', length: 24.0, doorOffset: -2.0, doorWidth: 3.6, hasWindow: true },
      { ox: -21.5, oz: -2.0, axis: 'x', length: 13.0, doorOffset: 0, doorWidth: 4.2 },
      // Integrated East HANGAR 03 Spine & Interior Bay Portal
      { ox: 15.0, oz: 12.0, axis: 'z', length: 20.0, doorOffset: 3.0, doorWidth: 3.8, hasWindow: true },
      { ox: 15.0, oz: -10.0, axis: 'z', length: 24.0, doorOffset: -2.0, doorWidth: 3.8, hasWindow: true },
      { ox: 21.5, oz: -2.0, axis: 'x', length: 13.0, doorOffset: 0, doorWidth: 4.6 },
    ],
    rooms: [
      { id: 'atrium-south', name: 'Cənub Giriş Zalı', ox: 0, oz: 15.0, w: 11, d: 12 },
      { id: 'central-hub', name: 'Mərkəzi Dəhliz', ox: 0, oz: 4.5, w: 11, d: 10 },
      { id: 'west-armory', name: 'Qərb Silah Anbarı', ox: -10.5, oz: 15.0, w: 8, d: 11 },
      { id: 'west-munitions', name: 'Qərb Sursat Bölməsi', ox: -10.5, oz: 3.5, w: 8, d: 10 },
      { id: 'east-briefing', name: 'Şərq Brifinq Otağı', ox: 10.5, oz: 15.0, w: 8, d: 11 },
      { id: 'east-command', name: 'Şərq Komanda Mərkəzi', ox: 10.5, oz: 3.5, w: 8, d: 10 },
      { id: 'nw-server', name: 'Şimal-Qərb Server Otağı', ox: -10.2, oz: -12.0, w: 8.5, d: 18 },
      { id: 'north-stairwell', name: 'Şimal Pilləkən Zalı', ox: -1.8, oz: -12.0, w: 5.5, d: 18 },
      { id: 'ne-vault', name: 'Şimal-Şərq Xəzinə Otağı', ox: 10.2, oz: -12.0, w: 8.5, d: 18 },
      { id: 'west-depot-s', name: 'Qərb Depo (Sursat)', ox: -21.5, oz: 9.5, w: 12, d: 21 },
      { id: 'west-depot-n', name: 'Qərb Logistika Depo', ox: -21.5, oz: -12.5, w: 12, d: 19 },
      { id: 'east-hangar-s', name: 'Şərq Anqar (Zirehli)', ox: 21.5, oz: 9.5, w: 12, d: 21 },
      { id: 'east-hangar-n', name: 'Şərq Texniki Anqar', ox: 21.5, oz: -12.5, w: 12, d: 19 },
    ],
    interiorProps: [
      // South Atrium & Central Corridor structural columns + cover crates
      { asset: 'pillar', ox: -3.8, oz: 14.2, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.6 },
      { asset: 'pillar', ox: 3.8, oz: 14.2, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.6 },
      { asset: 'sandbags', ox: -3.6, oz: 9.2, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.05 },
      { asset: 'crateLong', ox: -3.5, oz: 2.8, scale: 1.1, rotY: Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.3, colH: 1.15 },
      // West Wing Armory & Munitions
      { asset: 'shelfTall', ox: -13.6, oz: 17.5, scale: 1.3, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.6, colH: 2.3 },
      { asset: 'weaponLootbox', ox: -12.4, oz: 12.2, scale: 1.25, rotY: 0.25, solid: true, colW: 1.4, colD: 1.0, colH: 0.95 },
      { asset: 'crateStack', ox: -13.2, oz: 5.5, scale: 1.05, solid: true, colW: 1.7, colD: 1.7, colH: 1.6 },
      { asset: 'barrel', ox: -8.6, oz: 1.8, scale: 1.1, solid: true, colW: 0.8, colD: 0.8, colH: 1.05 },
      { asset: 'sandbags', ox: -10.8, oz: 17.8, scale: 1.1, rotY: 0, solid: true, colW: 2.1, colD: 0.85, colH: 1.0 },
      // East Wing Briefing & Tactical Command
      { asset: 'tableLarge', ox: 10.6, oz: 15.2, scale: 1.4, solid: true, colW: 2.0, colD: 2.0, colH: 0.9 },
      { asset: 'chair', ox: 8.8, oz: 15.4, scale: 1.1, rotY: 1.4 },
      { asset: 'chair', ox: 12.4, oz: 15.0, scale: 1.1, rotY: -1.6 },
      { asset: 'tacticalConsole', ox: 13.4, oz: 4.0, scale: 1.1, rotY: -Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
      { asset: 'cabinet', ox: 8.4, oz: 2.2, scale: 1.2, solid: true, colW: 1.9, colD: 0.95, colH: 1.1 },
      { asset: 'weaponLootbox', ox: 12.8, oz: 1.5, scale: 1.2, solid: true, colW: 1.4, colD: 1.0, colH: 0.9 },
      // NW Server & Comms Bay
      { asset: 'shelfTall', ox: -13.4, oz: -8.5, scale: 1.35, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.6, colH: 2.4 },
      { asset: 'shelfTall', ox: -13.4, oz: -15.5, scale: 1.35, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.6, colH: 2.4 },
      { asset: 'tacticalConsole', ox: -9.8, oz: -19.8, scale: 1.1, rotY: 0, solid: true, colW: 2.1, colD: 1.1, colH: 1.8 },
      { asset: 'crate', ox: -8.2, oz: -12.5, scale: 1.2, solid: true, colW: 1.25, colD: 1.25, colH: 1.2 },
      // NE Operations Vault
      { asset: 'pillar', ox: 10.2, oz: -12.0, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.6 },
      { asset: 'weaponLootbox', ox: 13.0, oz: -18.2, scale: 1.3, rotY: -Math.PI * 0.5, solid: true, colW: 1.1, colD: 1.5, colH: 0.95 },
      { asset: 'crateStack', ox: 12.8, oz: -8.4, scale: 1.1, solid: true, colW: 1.7, colD: 1.7, colH: 1.65 },
      { asset: 'sandbags', ox: 8.8, oz: -15.6, scale: 1.15, rotY: 0.2, solid: true, colW: 2.1, colD: 0.85, colH: 1.05 },
      { asset: 'barrel', ox: 13.4, oz: -14.2, scale: 1.15, solid: true, colW: 0.8, colD: 0.8, colH: 1.05 },
      // North Hallway Breach Cover
      { asset: 'crateLong', ox: -2.6, oz: -12.8, scale: 1.1, rotY: 0.1, solid: true, colW: 2.2, colD: 1.1, colH: 1.15 },
      // Integrated West DEPOT 01 Wing (Munitions Racks, Logistics Crates, Fuel Tanks & Sandbags)
      { asset: 'shelfTall', ox: -26.2, oz: 12.0, scale: 1.35, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.7, colH: 2.4 },
      { asset: 'shelfTall', ox: -26.2, oz: 4.5, scale: 1.35, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.7, colH: 2.4 },
      { asset: 'crateStack', ox: -18.5, oz: 10.5, scale: 1.1, solid: true, colW: 1.75, colD: 1.75, colH: 1.65 },
      { asset: 'weaponLootbox', ox: -22.2, oz: 14.2, scale: 1.25, rotY: 0.15, solid: true, colW: 1.5, colD: 1.0, colH: 0.95 },
      { asset: 'sandbags', ox: -21.2, oz: 5.5, scale: 1.15, rotY: 0.1, solid: true, colW: 2.1, colD: 0.9, colH: 1.05 },
      { asset: 'propaneTank', ox: -25.8, oz: -9.5, scale: 1.15, solid: true, colW: 1.1, colD: 1.1, colH: 1.8 },
      { asset: 'crateLong', ox: -18.8, oz: -12.5, scale: 1.15, rotY: Math.PI * 0.5, solid: true, colW: 1.2, colD: 2.4, colH: 1.15 },
      { asset: 'tacticalConsole', ox: -25.6, oz: -17.5, scale: 1.1, rotY: Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
      // Integrated East HANGAR 03 Wing (Armored Scout Vehicle Bay, Gantry Pillars, Crates & Sandbags)
      { asset: 'tankScout', ox: 22.0, oz: 9.2, scale: 0.92, rotY: -0.18, solid: true, colW: 2.8, colD: 4.6, colH: 2.1 },
      { asset: 'pillar', ox: 17.6, oz: 12.0, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.6 },
      { asset: 'pillar', ox: 25.8, oz: 12.0, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.6 },
      { asset: 'crateStack', ox: 25.6, oz: 3.4, scale: 1.1, solid: true, colW: 1.75, colD: 1.75, colH: 1.65 },
      { asset: 'sandbags', ox: 18.4, oz: 4.0, scale: 1.15, rotY: -0.15, solid: true, colW: 2.1, colD: 0.9, colH: 1.05 },
      { asset: 'barrel', ox: 26.2, oz: 16.5, scale: 1.15, solid: true, colW: 0.8, colD: 0.8, colH: 1.05 },
      { asset: 'crateLong', ox: 18.5, oz: -11.5, scale: 1.15, rotY: 0.1, solid: true, colW: 2.3, colD: 1.1, colH: 1.15 },
      { asset: 'weaponLootbox', ox: 25.4, oz: -14.2, scale: 1.3, rotY: -Math.PI * 0.5, solid: true, colW: 1.1, colD: 1.5, colH: 0.95 },
      { asset: 'tacticalConsole', ox: 25.6, oz: -8.0, scale: 1.1, rotY: -Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
    ],
    secondFloor: {
      w: 30,
      d: 44,
      height: 4.4,
      wallColor: 0x5d675f,
      westDoor: { offset: 2.0, width: 3.8 },
      eastDoor: { offset: 2.0, width: 3.8 },
      interiorWalls: [
        // South Overwatch Hall Divider (dual breach doorways + CQB windows)
        { ox: -7.5, oz: 9.0, axis: 'x', length: 15.0, doorOffset: 1.5, doorWidth: 3.4, hasWindow: true },
        { ox: 7.5, oz: 9.0, axis: 'x', length: 15.0, doorOffset: -1.5, doorWidth: 3.4, hasWindow: true },
        // Mid-floor longitudinal spine separating West Comms & East Ops (keeps stairwell [2.3..5.1] unobstructed!)
        { ox: -1.0, oz: 2.5, axis: 'z', length: 13.0, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
        // North Sniper Hall transverse divider split cleanly around stairwell opening
        { ox: -6.3, oz: -4.0, axis: 'x', length: 16.4, doorOffset: -1.8, doorWidth: 3.4, hasWindow: true },
        { ox: 10.2, oz: -4.0, axis: 'x', length: 9.2, doorOffset: 0, doorWidth: 3.2, hasWindow: true },
      ],
      rooms: [
        { id: '2f-south-overwatch', name: '2-ci Mərtəbə Ön Müşahidə Zalı', ox: 0, oz: 15.0, w: 28, d: 12 },
        { id: '2f-west-comms', name: '2-ci Mərtəbə Qərb Rabitə', ox: -7.8, oz: 2.5, w: 13, d: 12 },
        { id: '2f-east-ops', name: '2-ci Mərtəbə Şərq Qərargah', ox: 8.0, oz: 2.5, w: 13, d: 12 },
        { id: '2f-north-sniper', name: '2-ci Mərtəbə Şimal Snayper Zalı', ox: -0.5, oz: -13.5, w: 28, d: 13 },
      ],
      interiorProps: [
        // South Overwatch Firing Bays (sandbags & low cover looking down onto Courtyard; pillars aligned with bay piers!)
        { asset: 'sandbags', ox: -3.8, oz: 20.1, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.12 },
        { asset: 'sandbags', ox: 3.8, oz: 20.1, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.12 },
        { asset: 'pillar', ox: -7.5, oz: 13.4, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.3 },
        { asset: 'pillar', ox: 7.5, oz: 13.4, scale: 1.25, solid: true, colW: 0.85, colD: 0.85, colH: 4.3 },
        { asset: 'crateLong', ox: 0.0, oz: 15.6, scale: 1.1, rotY: 0, solid: true, colW: 2.2, colD: 1.1, colH: 1.15 },
        { asset: 'weaponLootbox', ox: -11.4, oz: 14.5, scale: 1.2, rotY: 0.3, solid: true, colW: 1.4, colD: 1.0, colH: 0.95 },
        { asset: 'crateStack', ox: 11.4, oz: 14.8, scale: 1.05, solid: true, colW: 1.7, colD: 1.7, colH: 1.6 },
        // West Comms Wing (2F)
        { asset: 'tacticalConsole', ox: -12.4, oz: -0.4, scale: 1.1, rotY: Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
        { asset: 'shelfTall', ox: -12.4, oz: 5.8, scale: 1.3, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.6, colH: 2.3 },
        { asset: 'sandbags', ox: -6.2, oz: 0.4, scale: 1.15, rotY: 0.15, solid: true, colW: 2.1, colD: 0.9, colH: 1.12 },
        { asset: 'weaponLootbox', ox: -4.6, oz: 6.2, scale: 1.2, solid: true, colW: 1.4, colD: 1.0, colH: 0.95 },
        // East Command Briefing Wing (2F)
        { asset: 'tableLarge', ox: 9.4, oz: 2.4, scale: 1.35, solid: true, colW: 1.9, colD: 1.9, colH: 0.9 },
        { asset: 'chair', ox: 7.7, oz: 2.4, scale: 1.1, rotY: 1.5 },
        { asset: 'chair', ox: 11.1, oz: 2.4, scale: 1.1, rotY: -1.5 },
        { asset: 'tacticalConsole', ox: 12.6, oz: -1.6, scale: 1.1, rotY: -Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
        { asset: 'crateStack', ox: 12.4, oz: 6.4, scale: 1.05, solid: true, colW: 1.7, colD: 1.7, colH: 1.6 },
        // North Sniper Hall (2F)
        { asset: 'sandbags', ox: -4.8, oz: -19.6, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.12 },
        { asset: 'sandbags', ox: 8.6, oz: -19.6, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.12 },
        { asset: 'crateLong', ox: -9.5, oz: -15.4, scale: 1.1, rotY: Math.PI * 0.45, solid: true, colW: 1.1, colD: 2.2, colH: 1.15 },
        { asset: 'weaponLootbox', ox: -0.6, oz: -16.8, scale: 1.25, solid: true, colW: 1.4, colD: 1.0, colH: 0.95 },
        { asset: 'tacticalConsole', ox: -12.4, oz: -16.0, scale: 1.1, rotY: Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.1, colH: 1.8 },
      ],
    },
  },
  // Sector A — Forward HQ Command Center
  {
    id: 'op-hq-alpha',
    sector: 'A',
    name: 'Alpha Command Center',
    x: -24,
    z: 146,
    w: 16,
    d: 14,
    floorHeight: 4.4,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'north',
    wallColor: 0x5c6452,
    trimColor: 0x2c322e,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: false, windows: true },
    interiorWalls: [
      { ox: -2.0, oz: 0, axis: 'z', length: 14.0, doorOffset: 2.0, doorWidth: 3.0, hasWindow: true },
    ],
    rooms: [
      { id: 'alpha-cmd', name: 'Alfa Komanda Otağı', ox: 3.0, oz: 0, w: 9, d: 12 },
      { id: 'alpha-comms', name: 'Alfa Rabitə Otağı', ox: -5.0, oz: 0, w: 5.5, d: 12 },
    ],
    interiorProps: [
      { asset: 'tableLarge', ox: 1.8, oz: 0, scale: 1.5, solid: true, colW: 2.2, colD: 2.2, colH: 0.9 },
      { asset: 'chair', ox: 0.2, oz: 0.4, scale: 1.1, rotY: 1.4 },
      { asset: 'chair', ox: 3.6, oz: -0.4, scale: 1.1, rotY: -1.7 },
      { asset: 'shelfTall', ox: -6.0, oz: -4.2, scale: 1.3, rotY: Math.PI * 0.5, solid: true, colW: 1.1, colD: 2.8, colH: 2.4 },
      { asset: 'cabinet', ox: -6.1, oz: 3.4, scale: 1.25, rotY: Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.0, colH: 1.1 },
      { asset: 'weaponLootbox', ox: 4.6, oz: -4.4, scale: 1.2, solid: true, colW: 1.4, colD: 1.0, colH: 0.9 },
      { asset: 'crate', ox: 4.8, oz: 4.2, scale: 1.15, solid: true, colW: 1.2, colD: 1.2, colH: 1.15 },
    ],
  },
  // Sector B — Open-Bay Tactical Hangar (Enterable CQB raid)
  {
    id: 'op-hangar-bravo',
    sector: 'B',
    name: 'Bravo Open-Bay Hangar',
    x: -24,
    z: -74,
    w: 18,
    d: 14,
    floorHeight: 5.2,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'west',
    wallColor: 0x555e61,
    trimColor: 0x272e31,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: true, windows: true },
    interiorWalls: [
      { ox: 3.5, oz: 0, axis: 'z', length: 14.0, doorOffset: -2.2, doorWidth: 3.2 },
    ],
    rooms: [
      { id: 'bravo-bay', name: 'Bravo Əsas Anqar', ox: -2.5, oz: 0, w: 11, d: 12 },
      { id: 'bravo-armory', name: 'Bravo Sursat Bölməsi', ox: 6.2, oz: 0, w: 4.8, d: 12 },
    ],
    interiorProps: [
      { asset: 'pillar', ox: -4.2, oz: 0, scale: 1.3, solid: true, colW: 0.8, colD: 0.8, colH: 5.0 },
      { asset: 'pillar', ox: 0.6, oz: 0, scale: 1.3, solid: true, colW: 0.8, colD: 0.8, colH: 5.0 },
      { asset: 'crateLong', ox: -1.6, oz: -3.2, scale: 1.15, rotY: 0.1, solid: true, colW: 2.4, colD: 1.2, colH: 1.15 },
      { asset: 'crateStack', ox: 6.0, oz: -4.2, scale: 1.1, solid: true, colW: 1.8, colD: 1.8, colH: 1.7 },
      { asset: 'barrel', ox: -6.4, oz: 4.2, scale: 1.15, solid: true, colW: 0.8, colD: 0.8, colH: 1.05 },
      { asset: 'barrel', ox: -5.5, oz: 4.5, scale: 1.1 },
      { asset: 'shelfTall', ox: 6.4, oz: 4.0, scale: 1.3, rotY: Math.PI, solid: true, colW: 2.6, colD: 1.0, colH: 2.3 },
      { asset: 'weaponLootbox', ox: -0.8, oz: 3.4, scale: 1.25, solid: true, colW: 1.5, colD: 1.0, colH: 0.9 },
    ],
  },
  // Sector C — Central Urban Bazaar Enterable Cornerhouse (West Flank)
  {
    id: 'op-bazaar-charlie-w',
    sector: 'C',
    name: 'Charlie West Bazaar',
    x: -36,
    z: 36,
    w: 15,
    d: 14,
    floorHeight: 4.2,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'west',
    wallColor: 0x61635a,
    trimColor: 0x2b2f2d,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: false, windows: true },
    interiorWalls: [
      { ox: 0, oz: 1.5, axis: 'x', length: 15.0, doorOffset: 3.2, doorWidth: 3.0 },
    ],
    rooms: [
      { id: 'cw-north', name: 'Qərb Qarnizon Şimal', ox: 0, oz: -2.8, w: 12, d: 6.5 },
      { id: 'cw-south', name: 'Qərb Qarnizon Cənub', ox: 0, oz: 4.2, w: 12, d: 4.8 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: 4.4, oz: -2.8, scale: 1.15, rotY: Math.PI * 0.5, solid: true, colW: 0.9, colD: 2.2, colH: 1.05 },
      { asset: 'bookshelf', ox: -5.4, oz: -3.2, scale: 1.25, rotY: Math.PI * 0.5, solid: true, colW: 0.8, colD: 2.0, colH: 2.1 },
      { asset: 'shelfLarge', ox: -5.4, oz: 4.2, scale: 1.2, rotY: Math.PI * 0.5, solid: true, colW: 0.8, colD: 2.0, colH: 2.0 },
      { asset: 'tableLarge', ox: 0.4, oz: -2.2, scale: 1.35, solid: true, colW: 1.9, colD: 1.9, colH: 0.85 },
      { asset: 'chair', ox: 2.0, oz: -1.4, scale: 1.1, rotY: -2.2 },
      { asset: 'crate', ox: -1.4, oz: 4.4, scale: 1.1, solid: true, colW: 1.2, colD: 1.2, colH: 1.1 },
      { asset: 'weaponLootbox', ox: 3.8, oz: 4.2, scale: 1.2 },
    ],
  },
  // Sector C — Central Urban Bazaar Enterable Cornerhouse (East Flank)
  {
    id: 'op-bazaar-charlie-e',
    sector: 'C',
    name: 'Charlie East Depot',
    x: 36,
    z: -48,
    w: 15,
    d: 14,
    floorHeight: 4.2,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'east',
    wallColor: 0x585e5a,
    trimColor: 0x292d2f,
    openings: { northDoor: true, southDoor: true, eastDoor: false, westDoor: true, windows: true },
    interiorWalls: [
      { ox: 0, oz: -1.5, axis: 'x', length: 15.0, doorOffset: -3.2, doorWidth: 3.0 },
    ],
    rooms: [
      { id: 'ce-north', name: 'Şərq Depo Şimal', ox: 0, oz: -4.2, w: 12, d: 4.8 },
      { id: 'ce-south', name: 'Şərq Depo Cənub', ox: 0, oz: 2.8, w: 12, d: 6.5 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: -4.4, oz: 2.5, scale: 1.15, rotY: Math.PI * 0.5, solid: true, colW: 0.9, colD: 2.2, colH: 1.05 },
      { asset: 'shelfTall', ox: 4.8, oz: -4.2, scale: 1.25, rotY: -Math.PI * 0.5, solid: true, colW: 1.0, colD: 2.4, colH: 2.2 },
      { asset: 'crateStack', ox: -1.2, oz: -4.2, scale: 1.05, solid: true, colW: 1.7, colD: 1.7, colH: 1.65 },
      { asset: 'tableLarge', ox: 0.8, oz: 2.2, scale: 1.35, solid: true, colW: 1.8, colD: 1.8, colH: 0.85 },
      { asset: 'chair', ox: -0.9, oz: 2.7, scale: 1.1, rotY: 1.2 },
      { asset: 'weaponLootbox', ox: 4.4, oz: 4.2, scale: 1.2 },
    ],
  },
  // Sector D — Refinery Control House
  {
    id: 'op-refinery-delta',
    sector: 'D',
    name: 'Delta Refinery Control',
    x: -116,
    z: -86,
    w: 15,
    d: 13,
    floorHeight: 4.4,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'south',
    wallColor: 0x52565a,
    trimColor: 0x25282c,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: true, windows: true },
    interiorWalls: [
      { ox: -1.5, oz: 0, axis: 'z', length: 13.0, doorOffset: 2.2, doorWidth: 3.0 },
    ],
    rooms: [
      { id: 'delta-ctrl', name: 'Delta İdarəetmə', ox: 2.6, oz: 0, w: 7.5, d: 11 },
      { id: 'delta-pump', name: 'Delta Nasos Otağı', ox: -4.5, oz: 0, w: 5.5, d: 11 },
    ],
    interiorProps: [
      { asset: 'cabinet', ox: -4.8, oz: -4.2, scale: 1.3, solid: true, colW: 2.2, colD: 1.0, colH: 1.1 },
      { asset: 'shelfTall', ox: 4.5, oz: -4.0, scale: 1.25, solid: true, colW: 2.4, colD: 1.0, colH: 2.2 },
      { asset: 'barrel', ox: -4.8, oz: 3.4, scale: 1.15, solid: true, colW: 0.8, colD: 0.8, colH: 1.05 },
      { asset: 'propaneTank', ox: -3.6, oz: 3.6, scale: 1.25 },
      { asset: 'tableLarge', ox: 2.2, oz: 0.0, scale: 1.4, solid: true, colW: 2.0, colD: 2.0, colH: 0.85 },
      { asset: 'weaponLootbox', ox: 4.6, oz: 3.4, scale: 1.2 },
    ],
  },
  // Sector E — Hilltop Concrete Radar Bunker
  {
    id: 'op-bunker-echo',
    sector: 'E',
    name: 'Echo Radar Bunker',
    x: 112,
    z: -48,
    w: 14,
    d: 12,
    floorHeight: 3.8,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'east',
    wallColor: 0x585e50,
    trimColor: 0x272b28,
    openings: { northDoor: true, southDoor: true, eastDoor: false, westDoor: true, windows: true },
    interiorWalls: [
      { ox: 1.2, oz: 0, axis: 'z', length: 12.0, doorOffset: -2.0, doorWidth: 2.9 },
    ],
    rooms: [
      { id: 'echo-radar', name: 'Ekho Radar Otağı', ox: -2.5, oz: 0, w: 6.5, d: 10 },
      { id: 'echo-armory', name: 'Ekho Bunker', ox: 4.0, oz: 0, w: 4.8, d: 10 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: -4.4, oz: 0, scale: 1.15, rotY: Math.PI * 0.5, solid: true, colW: 0.9, colD: 2.2, colH: 1.05 },
      { asset: 'shelfTall', ox: 4.2, oz: -3.4, scale: 1.2, solid: true, colW: 2.2, colD: 1.0, colH: 2.2 },
      { asset: 'crate', ox: 3.8, oz: 3.0, scale: 1.15, solid: true, colW: 1.2, colD: 1.2, colH: 1.15 },
      { asset: 'weaponLootbox', ox: -2.0, oz: -3.5, scale: 1.25 },
      { asset: 'tableLarge', ox: -1.8, oz: 1.2, scale: 1.25 },
    ],
  },
  // Sector F — Checkpoint & Bridgehead Enterable Garrison
  {
    id: 'op-checkpoint-foxtrot',
    sector: 'F',
    name: 'Foxtrot Checkpoint Garrison',
    x: -102,
    z: 29,
    w: 14,
    d: 12,
    floorHeight: 4.2,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'south',
    wallColor: 0x5d6157,
    trimColor: 0x2b2f2c,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: true, windows: true },
    interiorWalls: [
      { ox: -1.2, oz: 0, axis: 'z', length: 12.0, doorOffset: 2.0, doorWidth: 3.0, hasWindow: true },
    ],
    rooms: [
      { id: 'foxtrot-post', name: 'Foxtrot Nəzarət Otağı', ox: 2.6, oz: 0, w: 7.0, d: 10 },
      { id: 'foxtrot-armory', name: 'Foxtrot Sursat Otağı', ox: -4.2, oz: 0, w: 4.8, d: 10 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: 4.2, oz: -3.2, scale: 1.15, rotY: 0, solid: true, colW: 2.2, colD: 0.9, colH: 1.05 },
      { asset: 'shelfTall', ox: -4.6, oz: -3.4, scale: 1.2, solid: true, colW: 2.2, colD: 1.0, colH: 2.2 },
      { asset: 'tableLarge', ox: 2.2, oz: 1.2, scale: 1.3, solid: true, colW: 1.8, colD: 1.8, colH: 0.85 },
      { asset: 'crate', ox: -4.2, oz: 3.0, scale: 1.15, solid: true, colW: 1.2, colD: 1.2, colH: 1.15 },
      { asset: 'weaponLootbox', ox: 4.2, oz: 3.2, scale: 1.2 },
    ],
  },
  // Roadside Outpost — South Highway (between Sector A and C)
  {
    id: 'op-road-post-south',
    sector: 'A',
    name: 'Cənub Yol Məntəqəsi',
    x: 16,
    z: 82,
    w: 10,
    d: 10,
    floorHeight: 3.8,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'east',
    wallColor: 0x5c5b52,
    trimColor: 0x2c2e2c,
    openings: { northDoor: true, southDoor: true, eastDoor: false, westDoor: true, windows: true },
    interiorWalls: [
      { ox: 0, oz: 0.8, axis: 'x', length: 10.0, doorOffset: -1.8, doorWidth: 2.8 },
    ],
    rooms: [
      { id: 'rps-north', name: 'Cənub Post Şimal', ox: 0, oz: -2.0, w: 8.0, d: 4.2 },
      { id: 'rps-south', name: 'Cənub Post Cənub', ox: 0, oz: 2.8, w: 8.0, d: 3.6 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: -2.8, oz: -2.4, scale: 1.05, rotY: Math.PI * 0.5, solid: true, colW: 0.9, colD: 2.0, colH: 1.05 },
      { asset: 'crate', ox: 2.6, oz: -2.4, scale: 1.05, solid: true, colW: 1.1, colD: 1.1, colH: 1.1 },
      { asset: 'weaponLootbox', ox: 2.6, oz: 2.8, scale: 1.15 },
    ],
  },
  // Roadside Outpost — North Highway (between Sector C and B)
  {
    id: 'op-road-post-north',
    sector: 'B',
    name: 'Şimal Yol Məntəqəsi',
    x: -17,
    z: -56,
    w: 10,
    d: 10,
    floorHeight: 3.8,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'west',
    wallColor: 0x565c5d,
    trimColor: 0x272c2e,
    openings: { northDoor: true, southDoor: true, eastDoor: true, westDoor: false, windows: true },
    interiorWalls: [
      { ox: 0, oz: -0.8, axis: 'x', length: 10.0, doorOffset: 1.8, doorWidth: 2.8 },
    ],
    rooms: [
      { id: 'rpn-north', name: 'Şimal Post Şimal', ox: 0, oz: -2.8, w: 8.0, d: 3.6 },
      { id: 'rpn-south', name: 'Şimal Post Cənub', ox: 0, oz: 2.0, w: 8.0, d: 4.2 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: 2.8, oz: 2.4, scale: 1.05, rotY: Math.PI * 0.5, solid: true, colW: 0.9, colD: 2.0, colH: 1.05 },
      { asset: 'crate', ox: -2.6, oz: -2.8, scale: 1.05, solid: true, colW: 1.1, colD: 1.1, colH: 1.1 },
      { asset: 'weaponLootbox', ox: -2.6, oz: 2.6, scale: 1.15 },
    ],
  },
  // Roadside Outpost — West Corridor (between Sector C and F/D)
  {
    id: 'op-road-post-west',
    sector: 'F',
    name: 'Qərb Yol Məntəqəsi',
    x: -64,
    z: -18,
    w: 10,
    d: 10,
    floorHeight: 3.8,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'south',
    wallColor: 0x5b5d55,
    trimColor: 0x2b2d29,
    openings: { northDoor: true, southDoor: false, eastDoor: true, westDoor: true, windows: true },
    interiorWalls: [
      { ox: -0.8, oz: 0, axis: 'z', length: 10.0, doorOffset: 1.6, doorWidth: 2.8 },
    ],
    rooms: [
      { id: 'rpw-east', name: 'Qərb Post Şərq', ox: 2.0, oz: 0, w: 4.2, d: 8.0 },
      { id: 'rpw-west', name: 'Qərb Post Qərb', ox: -2.8, oz: 0, w: 3.6, d: 8.0 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: 2.4, oz: -2.4, scale: 1.05, rotY: 0, solid: true, colW: 2.0, colD: 0.9, colH: 1.05 },
      { asset: 'crate', ox: -2.6, oz: -2.6, scale: 1.05, solid: true, colW: 1.1, colD: 1.1, colH: 1.1 },
      { asset: 'weaponLootbox', ox: 2.4, oz: 2.6, scale: 1.15 },
    ],
  },
  // Roadside Outpost — East Corridor (between Sector C and E)
  {
    id: 'op-road-post-east',
    sector: 'E',
    name: 'Şərq Yol Məntəqəsi',
    x: 68,
    z: -24,
    w: 10,
    d: 10,
    floorHeight: 3.8,
    hasRooftop: true,
    hasStairs: true,
    stairSide: 'south',
    wallColor: 0x585c51,
    trimColor: 0x292b27,
    openings: { northDoor: true, southDoor: false, eastDoor: true, westDoor: true, windows: true },
    interiorWalls: [
      { ox: 0.8, oz: 0, axis: 'z', length: 10.0, doorOffset: -1.6, doorWidth: 2.8 },
    ],
    rooms: [
      { id: 'rpe-west', name: 'Şərq Post Qərb', ox: -2.0, oz: 0, w: 4.2, d: 8.0 },
      { id: 'rpe-east', name: 'Şərq Post Şərq', ox: 2.8, oz: 0, w: 3.6, d: 8.0 },
    ],
    interiorProps: [
      { asset: 'sandbags', ox: -2.4, oz: 2.4, scale: 1.05, rotY: 0, solid: true, colW: 2.0, colD: 0.9, colH: 1.05 },
      { asset: 'crate', ox: 2.6, oz: 2.6, scale: 1.05, solid: true, colW: 1.1, colD: 1.1, colH: 1.1 },
      { asset: 'weaponLootbox', ox: -2.4, oz: -2.6, scale: 1.15 },
    ],
  },
];

export interface OperationRoomWaypoint {
  x: number;
  z: number;
  y: number;
  buildingId: string;
  roomName: string;
}

/**
 * Deterministic indoor Operations patrol & breach room waypoints across all enterable complexes.
 */
export function getOperationRoomWaypoints(): OperationRoomWaypoint[] {
  const out: OperationRoomWaypoint[] = [];
  for (const b of ENTERABLE_BUILDINGS) {
    const baseY = getTerrainHeight(b.x, b.z) + 0.14;
    if (b.rooms && b.rooms.length > 0) {
      for (const r of b.rooms) {
        out.push({
          x: b.x + r.ox,
          z: b.z + r.oz,
          y: baseY,
          buildingId: b.id,
          roomName: r.name,
        });
      }
    } else {
      out.push({ x: b.x, z: b.z, y: baseY, buildingId: b.id, roomName: b.name });
    }
    if (b.secondFloor) {
      const f2Y = baseY + b.floorHeight + 0.04;
      for (const r2 of b.secondFloor.rooms) {
        out.push({
          x: b.x + r2.ox,
          z: b.z + r2.oz,
          y: f2Y,
          buildingId: b.id,
          roomName: r2.name,
        });
      }
      out.push(
        { x: b.x - 21.5, z: b.z + 2.0, y: f2Y, buildingId: b.id, roomName: 'Qərb Depo Terrası (2F)' },
        { x: b.x + 21.5, z: b.z + 2.0, y: f2Y, buildingId: b.id, roomName: 'Şərq Anqar Terrası (2F)' }
      );
    } else if (b.id === 'op-central-complex' && b.hasRooftop) {
      out.push({
        x: b.x - 4.0,
        z: b.z - 6.0,
        y: baseY + b.floorHeight + 0.04,
        buildingId: b.id,
        roomName: 'Dam Komanda Nöqtəsi',
      });
    }
  }
  return out;
}

/**
 * Generate hollow wall segment RectColliders (perimeter doors + interior room partitions!)
 * and WalkableSurface slabs/stair ramps (including interior stairwells with rooftop openings).
 */
export function buildEnterableGeometryData(): {
  colliders: RectCollider[];
  surfaces: WalkableSurface[];
} {
  const colliders: RectCollider[] = [];
  const surfaces: WalkableSurface[] = [];
  const wallThick = 0.55;
  const intWallThick = 0.44;
  const cullingGraph = buildRoomCullingGraph(ENTERABLE_BUILDINGS, getTerrainHeight);

  for (const b of ENTERABLE_BUILDINGS) {
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    const baseY = getTerrainHeight(b.x, b.z);
    const h = b.floorHeight;
    const doorWidth = b.doorWidth ?? 3.2;

    // Ground interior floor surface
    surfaces.push({
      id: `${b.id}-floor0`,
      minX: b.x - hw + 0.2,
      maxX: b.x + hw - 0.2,
      minZ: b.z - hd + 0.2,
      maxZ: b.z + hd - 0.2,
      y0: baseY + 0.14,
      y1: baseY + 0.14,
      rampAxis: 'none',
    });

    // Rooftop sniper deck (split cleanly around interior stairwell cutout if present!)
    if (b.hasRooftop) {
      const roofY = baseY + h + 0.18;
      if (b.interiorStair) {
        const st = b.interiorStair;
        const rMinX = b.x - hw - 0.1;
        const rMaxX = b.x + hw + 0.1;
        const rMinZ = b.z - hd - 0.1;
        const rMaxZ = b.z + hd + 0.1;
        surfaces.push({ id: `${b.id}-roof-n`, minX: rMinX, maxX: rMaxX, minZ: rMinZ, maxZ: st.minZ, y0: roofY, y1: roofY, rampAxis: 'none' });
        surfaces.push({ id: `${b.id}-roof-s`, minX: rMinX, maxX: rMaxX, minZ: st.maxZ, maxZ: rMaxZ, y0: roofY, y1: roofY, rampAxis: 'none' });
        surfaces.push({ id: `${b.id}-roof-w`, minX: rMinX, maxX: st.minX, minZ: st.minZ, maxZ: st.maxZ, y0: roofY, y1: roofY, rampAxis: 'none' });
        surfaces.push({ id: `${b.id}-roof-e`, minX: st.maxX, maxX: rMaxX, minZ: st.minZ, maxZ: st.maxZ, y0: roofY, y1: roofY, rampAxis: 'none' });
        surfaces.push({
          id: `${b.id}-int-stair`,
          minX: st.minX,
          maxX: st.maxX,
          minZ: st.minZ,
          maxZ: st.maxZ,
          y0: st.climbDir === '-z' ? roofY : baseY + 0.14,
          y1: st.climbDir === '-z' ? baseY + 0.14 : roofY,
          rampAxis: 'z',
        });
      } else {
        surfaces.push({
          id: `${b.id}-roof`,
          minX: b.x - hw - 0.1,
          maxX: b.x + hw + 0.1,
          minZ: b.z - hd - 0.1,
          maxZ: b.z + hd + 0.1,
          y0: roofY,
          y1: roofY,
          rampAxis: 'none',
        });
      }
    }

    // Functional exterior stair ramp up to rooftop sniper position
    if (b.hasStairs && b.hasRooftop) {
      const rampW = 2.6;
      const rampLen = Math.max(7.2, h * 1.9);
      const topY = baseY + h + 0.18;
      if (b.stairSide === 'west') {
        surfaces.push({
          id: `${b.id}-ramp`,
          minX: b.x - hw - rampW - 0.15,
          maxX: b.x - hw + 0.1,
          minZ: b.z - rampLen * 0.5,
          maxZ: b.z + rampLen * 0.5,
          y0: baseY,
          y1: topY,
          rampAxis: 'z',
        });
      } else if (b.stairSide === 'east') {
        surfaces.push({
          id: `${b.id}-ramp`,
          minX: b.x + hw - 0.1,
          maxX: b.x + hw + rampW + 0.15,
          minZ: b.z - rampLen * 0.5,
          maxZ: b.z + rampLen * 0.5,
          y0: baseY,
          y1: topY,
          rampAxis: 'z',
        });
      } else if (b.stairSide === 'north') {
        surfaces.push({
          id: `${b.id}-ramp`,
          minX: b.x - rampLen * 0.5,
          maxX: b.x + rampLen * 0.5,
          minZ: b.z - hd - rampW - 0.15,
          maxZ: b.z - hd + 0.1,
          y0: baseY,
          y1: topY,
          rampAxis: 'x',
        });
      } else {
        surfaces.push({
          id: `${b.id}-ramp`,
          minX: b.x - rampLen * 0.5,
          maxX: b.x + rampLen * 0.5,
          minZ: b.z + hd - 0.1,
          maxZ: b.z + hd + rampW + 0.15,
          y0: baseY,
          y1: topY,
          rampAxis: 'x',
        });
      }
    }

    const buildWallXColliders = (wall: 'north' | 'south', wz: number, hasCenterDoor: boolean) => {
      const doors: Array<{ offset: number; width: number }> = [];
      if (hasCenterDoor) doors.push({ offset: 0, width: doorWidth });
      for (const ed of b.extraDoors ?? []) {
        if (ed.wall === wall) doors.push({ offset: ed.offset, width: ed.width });
      }
      if (doors.length === 0) {
        colliders.push({ id: `${b.id}-${wall[0]}`, x: b.x, z: wz, w: b.w, d: wallThick, h, baseY, kind: 'bunker' });
        return;
      }
      doors.sort((a, d) => a.offset - d.offset);
      let cursor = -hw;
      let idx = 0;
      for (const d of doors) {
        const dMin = d.offset - d.width * 0.5;
        const dMax = d.offset + d.width * 0.5;
        if (dMin - cursor > 0.35) {
          const segW = dMin - cursor;
          colliders.push({
            id: `${b.id}-${wall[0]}${idx++}`,
            x: b.x + cursor + segW * 0.5,
            z: wz,
            w: segW,
            d: wallThick,
            h,
            baseY,
            kind: 'bunker',
          });
        }
        cursor = Math.max(cursor, dMax);
      }
      if (hw - cursor > 0.35) {
        const segW = hw - cursor;
        colliders.push({
          id: `${b.id}-${wall[0]}${idx++}`,
          x: b.x + cursor + segW * 0.5,
          z: wz,
          w: segW,
          d: wallThick,
          h,
          baseY,
          kind: 'bunker',
        });
      }
    };

    buildWallXColliders('north', b.z - hd, b.openings.northDoor);
    buildWallXColliders('south', b.z + hd, b.openings.southDoor);

    // West wall
    if (b.openings.westDoor) {
      const segD = (b.d - doorWidth) * 0.5;
      colliders.push(
        { id: `${b.id}-wN`, x: b.x - hw, z: b.z - (doorWidth * 0.5 + segD * 0.5), w: wallThick, d: segD, h, baseY, kind: 'bunker' },
        { id: `${b.id}-wS`, x: b.x - hw, z: b.z + (doorWidth * 0.5 + segD * 0.5), w: wallThick, d: segD, h, baseY, kind: 'bunker' }
      );
    } else {
      colliders.push({ id: `${b.id}-w`, x: b.x - hw, z: b.z, w: wallThick, d: b.d, h, baseY, kind: 'bunker' });
    }

    // East wall
    if (b.openings.eastDoor) {
      const segD = (b.d - doorWidth) * 0.5;
      colliders.push(
        { id: `${b.id}-eN`, x: b.x + hw, z: b.z - (doorWidth * 0.5 + segD * 0.5), w: wallThick, d: segD, h, baseY, kind: 'bunker' },
        { id: `${b.id}-eS`, x: b.x + hw, z: b.z + (doorWidth * 0.5 + segD * 0.5), w: wallThick, d: segD, h, baseY, kind: 'bunker' }
      );
    } else {
      colliders.push({ id: `${b.id}-e`, x: b.x + hw, z: b.z, w: wallThick, d: b.d, h, baseY, kind: 'bunker' });
    }

    // Interior room partition walls (leaving wide CQB breach doorways!)
    if (b.interiorWalls) {
      for (let wi = 0; wi < b.interiorWalls.length; wi++) {
        const iw = b.interiorWalls[wi];
        const halfLen = iw.length * 0.5;
        if (iw.doorOffset !== undefined && Number.isFinite(iw.doorOffset)) {
          const dW = iw.doorWidth ?? 3.1;
          const dStart = iw.doorOffset - dW * 0.5;
          const dEnd = iw.doorOffset + dW * 0.5;
          const seg1Len = dStart - -halfLen;
          const seg2Len = halfLen - dEnd;
          if (seg1Len > 0.35) {
            const cOff = -halfLen + seg1Len * 0.5;
            colliders.push(
              iw.axis === 'x'
                ? { id: `${b.id}-iw${wi}a`, x: b.x + iw.ox + cOff, z: b.z + iw.oz, w: seg1Len, d: intWallThick, h, baseY, kind: 'bunker', buildingId: b.id }
                : { id: `${b.id}-iw${wi}a`, x: b.x + iw.ox, z: b.z + iw.oz + cOff, w: intWallThick, d: seg1Len, h, baseY, kind: 'bunker', buildingId: b.id }
            );
          }
          if (seg2Len > 0.35) {
            const cOff = dEnd + seg2Len * 0.5;
            colliders.push(
              iw.axis === 'x'
                ? { id: `${b.id}-iw${wi}b`, x: b.x + iw.ox + cOff, z: b.z + iw.oz, w: seg2Len, d: intWallThick, h, baseY, kind: 'bunker', buildingId: b.id }
                : { id: `${b.id}-iw${wi}b`, x: b.x + iw.ox, z: b.z + iw.oz + cOff, w: intWallThick, d: seg2Len, h, baseY, kind: 'bunker', buildingId: b.id }
            );
          }
        } else {
          colliders.push(
            iw.axis === 'x'
              ? { id: `${b.id}-iw${wi}`, x: b.x + iw.ox, z: b.z + iw.oz, w: iw.length, d: intWallThick, h, baseY, kind: 'bunker', buildingId: b.id }
              : { id: `${b.id}-iw${wi}`, x: b.x + iw.ox, z: b.z + iw.oz, w: intWallThick, d: iw.length, h, baseY, kind: 'bunker', buildingId: b.id }
          );
        }
      }
    }

    // Solid interior tactical cover props (tagged with buildingId & roomId for sector culling!)
    const f1Rooms: RoomNode[] = cullingGraph.buildingMap.get(b.id)?.rooms.filter((r) => r.floor === 1) ?? [];
    for (let i = 0; i < b.interiorProps.length; i++) {
      const p = b.interiorProps[i];
      if (!p.solid) continue;
      const wx = b.x + p.ox;
      const wz = b.z + p.oz;
      const roomId = f1Rooms.length > 0 ? assignPointToRoom(wx, wz, f1Rooms, f1Rooms[0].id) : undefined;
      colliders.push({
        id: `${b.id}-prop-${i}`,
        x: wx,
        z: wz,
        w: p.colW ?? 1.2,
        d: p.colD ?? 1.2,
        h: p.colH ?? 1.1,
        baseY: baseY + 0.14,
        kind: p.asset === 'sandbags' ? 'sandbag' : 'crate',
        buildingId: b.id,
        roomId,
      });
    }

    // === 2ND FLOOR GEOMETRY, ELEVATION-SCOPED COLLIDERS, TACTICAL WINDOWS & ROOF SLAB ===
    if (b.secondFloor) {
      const sf = b.secondFloor;
      const hw2 = sf.w * 0.5;
      const hd2 = sf.d * 0.5;
      const f2BaseY = baseY + h;
      const f2SurfaceY = f2BaseY + 0.18;
      const f2Height = sf.height;
      const roof2Y = f2BaseY + f2Height + 0.18;

      // Upper Roof 2 walkable surface over 2nd floor block
      surfaces.push({
        id: `${b.id}-2f-roof`,
        minX: b.x - hw2 - 0.15,
        maxX: b.x + hw2 + 0.15,
        minZ: b.z - hd2 - 0.15,
        maxZ: b.z + hd2 + 0.15,
        y0: roof2Y,
        y1: roof2Y,
        rampAxis: 'none',
      });

      // Floor 2 concrete separator slabs around stairwell (blocks vertical Floor 1 <-> Floor 2 rays!)
      if (b.interiorStair) {
        const st = b.interiorStair;
        const sMinX = b.x - hw - 0.1;
        const sMaxX = b.x + hw + 0.1;
        const sMinZ = b.z - hd - 0.1;
        const sMaxZ = b.z + hd + 0.1;
        colliders.push(
          { id: `${b.id}-slab-n`, x: (sMinX + sMaxX) * 0.5, z: (sMinZ + st.minZ) * 0.5, w: sMaxX - sMinX, d: st.minZ - sMinZ, h: 0.24, baseY: f2BaseY, kind: 'bunker' },
          { id: `${b.id}-slab-s`, x: (sMinX + sMaxX) * 0.5, z: (st.maxZ + sMaxZ) * 0.5, w: sMaxX - sMinX, d: sMaxZ - st.maxZ, h: 0.24, baseY: f2BaseY, kind: 'bunker' },
          { id: `${b.id}-slab-w`, x: (sMinX + st.minX) * 0.5, z: (st.minZ + st.maxZ) * 0.5, w: st.minX - sMinX, d: st.maxZ - st.minZ, h: 0.24, baseY: f2BaseY, kind: 'bunker' },
          { id: `${b.id}-slab-e`, x: (st.maxX + sMaxX) * 0.5, z: (st.minZ + st.maxZ) * 0.5, w: sMaxX - st.maxX, d: st.maxZ - st.minZ, h: 0.24, baseY: f2BaseY, kind: 'bunker' }
        );
        // Stairwell pit safety guardrails on Floor 2 (West, East, and South edges — North top exit open!)
        const stairLen = st.maxZ - st.minZ;
        const stairCenterZ = (st.minZ + st.maxZ) * 0.5;
        colliders.push(
          { id: `${b.id}-2f-rail-w`, x: st.minX - 0.12, z: stairCenterZ, w: 0.24, d: stairLen, h: 1.05, baseY: f2BaseY, kind: 'barrier' },
          { id: `${b.id}-2f-rail-e`, x: st.maxX + 0.12, z: stairCenterZ, w: 0.24, d: stairLen, h: 1.05, baseY: f2BaseY, kind: 'barrier' },
          { id: `${b.id}-2f-rail-s`, x: (st.minX + st.maxX) * 0.5, z: st.maxZ + 0.12, w: st.maxX - st.minX, d: 0.24, h: 1.05, baseY: f2BaseY, kind: 'barrier' }
        );
      }

      // North & South Floor 2 Perimeter Walls: 4 panoramic tactical firing window bays!
      // Sill collider h = 0.96 prevents walking out while permitting clean chest/head fire between Floor 2 & Courtyard!
      const bayCount = 4;
      const bayW = sf.w / bayCount;
      const pierW = 1.15;
      const winW = bayW - pierW * 2;
      for (const wallTag of ['n', 's'] as const) {
        const wz = wallTag === 'n' ? b.z - hd2 : b.z + hd2;
        for (let i = 0; i < bayCount; i++) {
          const cx = b.x - hw2 + bayW * (i + 0.5);
          colliders.push(
            { id: `${b.id}-2f-${wallTag}${i}pl`, x: cx - winW * 0.5 - pierW * 0.5, z: wz, w: pierW, d: wallThick, h: f2Height, baseY: f2BaseY, kind: 'bunker' },
            { id: `${b.id}-2f-${wallTag}${i}sill`, x: cx, z: wz, w: winW, d: wallThick, h: 0.96, baseY: f2BaseY, kind: 'barrier' },
            { id: `${b.id}-2f-${wallTag}${i}pr`, x: cx + winW * 0.5 + pierW * 0.5, z: wz, w: pierW, d: wallThick, h: f2Height, baseY: f2BaseY, kind: 'bunker' }
          );
        }
      }

      // West & East Floor 2 Walls with breach doors opening onto West Depot & East Hangar Terraces + side windows!
      const addSideFloor2Wall = (side: 'w' | 'e', wx: number, door?: { offset: number; width: number }) => {
        const segs: Array<{ start: number; end: number }> = door
          ? [
              { start: -hd2, end: door.offset - door.width * 0.5 },
              { start: door.offset + door.width * 0.5, end: hd2 },
            ]
          : [{ start: -hd2, end: hd2 }];
        segs.forEach((seg, si) => {
          const len = seg.end - seg.start;
          if (len <= 0.4) return;
          const cz = b.z + (seg.start + seg.end) * 0.5;
          if (len >= 6.0) {
            const sidePier = 1.6;
            const winLen = len - sidePier * 2;
            colliders.push(
              { id: `${b.id}-2f-${side}${si}pa`, x: wx, z: cz - winLen * 0.5 - sidePier * 0.5, w: wallThick, d: sidePier, h: f2Height, baseY: f2BaseY, kind: 'bunker' },
              { id: `${b.id}-2f-${side}${si}sill`, x: wx, z: cz, w: wallThick, d: winLen, h: 0.96, baseY: f2BaseY, kind: 'barrier' },
              { id: `${b.id}-2f-${side}${si}pb`, x: wx, z: cz + winLen * 0.5 + sidePier * 0.5, w: wallThick, d: sidePier, h: f2Height, baseY: f2BaseY, kind: 'bunker' }
            );
          } else {
            colliders.push({ id: `${b.id}-2f-${side}${si}`, x: wx, z: cz, w: wallThick, d: len, h: f2Height, baseY: f2BaseY, kind: 'bunker' });
          }
        });
      };
      addSideFloor2Wall('w', b.x - hw2, sf.westDoor);
      addSideFloor2Wall('e', b.x + hw2, sf.eastDoor);

      // Floor 2 Interior Partition Walls (tagged with buildingId for interior culling)
      for (let wi = 0; wi < sf.interiorWalls.length; wi++) {
        const iw = sf.interiorWalls[wi];
        const halfLen = iw.length * 0.5;
        if (iw.doorOffset !== undefined && Number.isFinite(iw.doorOffset)) {
          const dW = iw.doorWidth ?? 3.1;
          const dStart = iw.doorOffset - dW * 0.5;
          const dEnd = iw.doorOffset + dW * 0.5;
          const seg1Len = dStart - -halfLen;
          const seg2Len = halfLen - dEnd;
          if (seg1Len > 0.35) {
            const cOff = -halfLen + seg1Len * 0.5;
            colliders.push(
              iw.axis === 'x'
                ? { id: `${b.id}-2f-iw${wi}a`, x: b.x + iw.ox + cOff, z: b.z + iw.oz, w: seg1Len, d: intWallThick, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
                : { id: `${b.id}-2f-iw${wi}a`, x: b.x + iw.ox, z: b.z + iw.oz + cOff, w: intWallThick, d: seg1Len, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
            );
          }
          if (seg2Len > 0.35) {
            const cOff = dEnd + seg2Len * 0.5;
            colliders.push(
              iw.axis === 'x'
                ? { id: `${b.id}-2f-iw${wi}b`, x: b.x + iw.ox + cOff, z: b.z + iw.oz, w: seg2Len, d: intWallThick, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
                : { id: `${b.id}-2f-iw${wi}b`, x: b.x + iw.ox, z: b.z + iw.oz + cOff, w: intWallThick, d: seg2Len, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
            );
          }
        } else {
          colliders.push(
            iw.axis === 'x'
              ? { id: `${b.id}-2f-iw${wi}`, x: b.x + iw.ox, z: b.z + iw.oz, w: iw.length, d: intWallThick, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
              : { id: `${b.id}-2f-iw${wi}`, x: b.x + iw.ox, z: b.z + iw.oz, w: intWallThick, d: iw.length, h: f2Height, baseY: f2BaseY, kind: 'bunker', buildingId: b.id }
          );
        }
      }

      // Solid Floor 2 interior cover props (tagged with buildingId & roomId)
      const f2Rooms: RoomNode[] = cullingGraph.buildingMap.get(b.id)?.rooms.filter((r) => r.floor === 2) ?? [];
      for (let i = 0; i < sf.interiorProps.length; i++) {
        const p = sf.interiorProps[i];
        if (!p.solid) continue;
        const wx = b.x + p.ox;
        const wz = b.z + p.oz;
        const roomId = f2Rooms.length > 0 ? assignPointToRoom(wx, wz, f2Rooms, f2Rooms[0].id) : undefined;
        colliders.push({
          id: `${b.id}-2f-prop-${i}`,
          x: wx,
          z: wz,
          w: p.colW ?? 1.2,
          d: p.colD ?? 1.2,
          h: p.colH ?? 1.1,
          baseY: f2SurfaceY,
          kind: p.asset === 'sandbags' ? 'sandbag' : 'crate',
          buildingId: b.id,
          roomId,
        });
      }
    }
  }

  return { colliders, surfaces };
}

/**
 * Convert a jsDelivr GitHub URL to its raw.githubusercontent.com fallback URL.
 */
function toRawGithubFallback(url: string): string | null {
  const m = url.match(/^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/]+)\/([^@]+)@([^/]+)\/(.+)$/);
  if (!m) return null;
  return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}`;
}

/**
 * Normalize a loaded GLB prototype so its bottom-center sits flush at (0, 0, 0)
 * and scale so largest horizontal or vertical span matches desired targetHeight if provided.
 */
function normalizePrototype(root: THREE.Object3D, isSoftwareGl: boolean): THREE.Group {
  const wrap = new THREE.Group();
  wrap.add(root);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  if (!box.isEmpty()) {
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);
  }
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = !isSoftwareGl;
      mesh.receiveShadow = !isSoftwareGl;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.envMapIntensity = Math.min(std.envMapIntensity ?? 0.6, 0.55);
            const texList = [std.map, std.normalMap, std.roughnessMap, std.bumpMap];
            for (let ti = 0; ti < texList.length; ti++) {
              const t = texList[ti];
              if (!t) continue;
              t.anisotropy = Math.min(_mapAnisotropyCap, Math.max(t.anisotropy ?? 1, _mapAnisotropyCap));
              t.minFilter = THREE.LinearMipmapLinearFilter;
              t.magFilter = THREE.LinearFilter;
              t.needsUpdate = true;
            }
          }
        }
      }
    }
  });
  return wrap;
}

function loadGltfWithTimeout(loader: GLTFLoader, url: string, timeoutMs = 12000): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`Timeout after ${timeoutMs}ms: ${url}`));
    }, timeoutMs);
    loader.load(
      url,
      (gltf) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        resolve(gltf);
      },
      undefined,
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function fetchManifestAsset(
  loader: GLTFLoader,
  key: string,
  primaryUrl: string,
  isSoftwareGl: boolean
): Promise<THREE.Group | null> {
  try {
    const gltf = await loadGltfWithTimeout(loader, primaryUrl);
    return normalizePrototype(gltf.scene, isSoftwareGl);
  } catch {
    const fallbackUrl = toRawGithubFallback(primaryUrl);
    if (fallbackUrl) {
      try {
        const gltf = await loadGltfWithTimeout(loader, fallbackUrl);
        return normalizePrototype(gltf.scene, isSoftwareGl);
      } catch (err) {
        console.warn(`[ASSET_MANIFEST] Failed to load "${key}" (${primaryUrl}). Swap this key URL to customize.`, err);
        return null;
      }
    }
    console.warn(`[ASSET_MANIFEST] Failed to load "${key}" (${primaryUrl}). Swap this key URL to customize.`);
    return null;
  }
}

/**
 * Place a cloned `.glb` model scaled to a target height/width flush on the terrain or specified Y.
 */
function placeModel(
  parent: THREE.Group,
  proto: THREE.Group,
  opts: { x: number; z: number; y?: number; rotY?: number; targetHeight?: number; targetLength?: number; scale?: number }
): THREE.Object3D {
  const clone = SkeletonUtils.clone(proto);
  const box = new THREE.Box3().setFromObject(proto);
  const size = box.getSize(new THREE.Vector3());
  let s = opts.scale ?? 1;
  if (opts.targetHeight && size.y > 1e-3) {
    s = opts.targetHeight / size.y;
  } else if (opts.targetLength && Math.max(size.x, size.z) > 1e-3) {
    s = opts.targetLength / Math.max(size.x, size.z);
  }
  clone.scale.setScalar(s);
  const gy = opts.y ?? getTerrainHeight(opts.x, opts.z);
  clone.position.set(opts.x, gy, opts.z);
  if (opts.rotY) clone.rotation.y = opts.rotY;
  parent.add(clone);
  return clone;
}

/**
 * Create an InstancedMesh batch from the first mesh geometry/material inside a loaded `.glb`
 * for ultra-fast 60 FPS repeated desert-valley scatter (crates, barrels, trees, rocks, sandbags).
 */
function addInstancedFromProto(
  parent: THREE.Group,
  proto: THREE.Group,
  transforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number; tint?: number }>,
  isSoftwareGl: boolean,
  castShadow = !isSoftwareGl
): void {
  if (transforms.length === 0) return;
  const meshes: THREE.Mesh[] = [];
  proto.updateMatrixWorld(true);
  proto.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  if (meshes.length === 0) return;

  const box = new THREE.Box3().setFromObject(proto);
  const minY = box.min.y;
  const dummy = new THREE.Object3D();
  const invRoot = new THREE.Matrix4().copy(proto.matrixWorld).invert();
  const localMat = new THREE.Matrix4();
  const finalMat = new THREE.Matrix4();
  const col = new THREE.Color();

  for (const src of meshes) {
    const mat = Array.isArray(src.material)
      ? src.material.length === 1
        ? src.material[0]
        : src.material
      : src.material;
    const im = new THREE.InstancedMesh(src.geometry, mat, transforms.length);
    im.castShadow = castShadow;
    im.receiveShadow = !isSoftwareGl;
    localMat.multiplyMatrices(invRoot, src.matrixWorld);

    for (let i = 0; i < transforms.length; i++) {
      const t = transforms[i];
      dummy.position.set(t.x, t.y - minY * t.scale, t.z);
      dummy.rotation.set(0, t.rotY, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      finalMat.multiplyMatrices(dummy.matrix, localMat);
      im.setMatrixAt(i, finalMat);
      if (t.tint !== undefined) {
        col.setHex(t.tint);
        im.setColorAt(i, col);
      }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    parent.add(im);
  }
}

function addInstancedModels(
  parent: THREE.Group,
  proto: THREE.Group,
  placements: Array<{
    x: number;
    z: number;
    y?: number;
    rotY?: number;
    targetHeight?: number;
    targetLength?: number;
    scale?: number;
  }>,
  isSoftwareGl: boolean,
  castShadow = !isSoftwareGl
): void {
  if (placements.length === 0) return;
  const box = new THREE.Box3().setFromObject(proto);
  const size = box.getSize(new THREE.Vector3());
  const transforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
  for (const opts of placements) {
    let s = opts.scale ?? 1;
    if (opts.targetHeight && size.y > 1e-3) {
      s = opts.targetHeight / size.y;
    } else if (opts.targetLength && Math.max(size.x, size.z) > 1e-3) {
      s = opts.targetLength / Math.max(size.x, size.z);
    }
    transforms.push({
      x: opts.x,
      y: opts.y ?? getTerrainHeight(opts.x, opts.z),
      z: opts.z,
      rotY: opts.rotY ?? 0,
      scale: s,
    });
  }
  addInstancedFromProto(parent, proto, transforms, isSoftwareGl, castShadow);
}

/**
 * Build hollow architectural enterable shells for all Operations complexes (wide doorways,
 * interior room partitions, sightline windows, rooftop sniper decks with stairwell hatch,
 * interior stairs, illuminated breach signage & ceiling fixtures).
 */
export function buildEnterableBuildingShells(
  textures: GameTextureSet,
  isSoftwareGl: boolean
): {
  group: THREE.Group;
  interiorGroups: Map<string, THREE.Group>;
} {
  const group = new THREE.Group();
  group.name = 'OperationsEnterableBuildings';
  const interiorGroups = new Map<string, THREE.Group>();

  for (const b of ENTERABLE_BUILDINGS) {
    const bg = new THREE.Group();
    bg.name = `BuildingShell_${b.id}`;
    const intG = new THREE.Group();
    intG.name = `BuildingInterior_${b.id}`;
    bg.add(intG);
    interiorGroups.set(b.id, intG);
    const baseY = getTerrainHeight(b.x, b.z);
    const hw = b.w * 0.5;
    const hd = b.d * 0.5;
    const h = b.floorHeight;
    const t = 0.55;
    const doorW = b.doorWidth ?? 3.2;
    const doorH = 2.95;

    const wallMat = new THREE.MeshStandardMaterial({
      color: b.wallColor,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.22,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.35,
    });
    wallMat.userData.__isInteriorShell = true;
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.concreteDarkMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.16,
      roughnessMap: textures.concreteRough,
      roughness: 1.0,
      metalness: 0.04,
    });
    floorMat.userData.__isInteriorShell = true;
    const trimMat = new THREE.MeshStandardMaterial({
      color: b.trimColor,
      map: textures.concreteMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.14,
      roughness: 0.68,
      metalness: 0.34,
    });
    trimMat.userData.__isInteriorShell = true;
    const plinthMat = new THREE.MeshStandardMaterial({
      color: 0x3b3e42,
      map: textures.concreteDarkMap,
      bumpMap: textures.concreteBump,
      bumpScale: 0.24,
      roughness: 0.9,
      metalness: 0.08,
    });
    plinthMat.userData.__isInteriorShell = true;
    const steelBandMat = new THREE.MeshStandardMaterial({
      color: 0x262b2d,
      roughness: 0.54,
      metalness: 0.72,
    });
    const hazardBarMat = new THREE.MeshStandardMaterial({
      color: 0xd49c24,
      roughness: 0.68,
      metalness: 0.25,
    });
    const copingMat = new THREE.MeshStandardMaterial({
      color: 0x4b4f52,
      roughness: 0.72,
      metalness: 0.22,
    });
    const louverMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e22,
      roughness: 0.62,
      metalness: 0.58,
    });
    const bulkheadGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    const isRoadPost = b.id.startsWith('op-road-post-');

    const BUILDING_SIGN_META: Record<string, { title: string; sub: string; accent: string }> = {
      'op-hq-alpha': { title: 'ALPHA-01', sub: 'FORWARD COMMAND POST', accent: '#38bdf8' },
      'op-hangar-bravo': { title: 'BRAVO-02', sub: 'ARMORED HANGAR BAY', accent: '#ef4444' },
      'op-bazaar-charlie-w': { title: 'CHARLIE-W', sub: 'WEST SUPPLY BAZAAR', accent: '#f59e0b' },
      'op-bazaar-charlie-e': { title: 'CHARLIE-E', sub: 'EAST LOGISTICS DEPOT', accent: '#f59e0b' },
      'op-refinery-delta': { title: 'DELTA-04', sub: 'REFINERY CONTROL', accent: '#ef4444' },
      'op-bunker-echo': { title: 'ECHO-05', sub: 'RADAR & COMMS BUNKER', accent: '#cbd5e1' },
      'op-checkpoint-foxtrot': { title: 'FOXTROT-06', sub: 'BRIDGEHEAD GARRISON', accent: '#38bdf8' },
      'op-road-post-south': { title: 'POST-S1', sub: 'SOUTH CHECKPOINT', accent: '#d4a34b' },
      'op-road-post-north': { title: 'POST-N2', sub: 'NORTH ROUTE WATCH', accent: '#d4a34b' },
      'op-road-post-west': { title: 'POST-W3', sub: 'WEST FLANK GUARD', accent: '#d4a34b' },
      'op-road-post-east': { title: 'POST-E4', sub: 'EAST FLANK GUARD', accent: '#d4a34b' },
    };

    const addBox = (
      x: number,
      y: number,
      z: number,
      w: number,
      hh: number,
      d: number,
      mat: THREE.Material,
      parent: THREE.Group = bg
    ) => {
      const boxGeo = new THREE.BoxGeometry(w, hh, d);
      if (mat === wallMat || mat === floorMat || mat === trimMat || mat === plinthMat || mat.userData.__isInteriorShell) {
        applyBoxWorldUVs(boxGeo, mat === trimMat ? 2.8 : 3.8);
      }
      const m = new THREE.Mesh(boxGeo, mat);
      m.position.set(x, y, z);
      m.castShadow = !isSoftwareGl;
      m.receiveShadow = !isSoftwareGl;
      parent.add(m);
      return m;
    };

    // Level concrete interior floor slab (extends slightly into slope so zero floating!)
    addBox(b.x, baseY - 0.85, b.z, b.w + 0.5, 2.0, b.d + 0.5, floorMat);

    // Sculpted recessed window frame (projecting sill, rain hood, steel jambs & tactical mullion cross)
    const addWindowDetailX = (cx: number, wz: number, winW: number, outSign: number) => {
      const sillY = baseY + 1.1;
      const topY = baseY + h - 1.1;
      const midY = (sillY + topY) * 0.5;
      const winH = topY - sillY;
      // Projecting concrete sill & outer drip hood
      addBox(cx, sillY - 0.04, wz, winW + 0.34, 0.16, t + 0.28, copingMat);
      addBox(cx, topY + 0.04, wz + outSign * 0.12, winW + 0.38, 0.18, t + 0.46, steelBandMat);
      // Dark steel frame jambs (left/right)
      addBox(cx - winW * 0.5 + 0.06, midY, wz, 0.12, winH, t + 0.06, steelBandMat);
      addBox(cx + winW * 0.5 - 0.06, midY, wz, 0.12, winH, t + 0.06, steelBandMat);
      // Thin vertical & horizontal tactical mullions
      addBox(cx, midY, wz, 0.09, winH, 0.16, steelBandMat);
      if (winW > 2.6) {
        addBox(cx - winW * 0.26, midY, wz, 0.07, winH, 0.12, steelBandMat);
        addBox(cx + winW * 0.26, midY, wz, 0.07, winH, 0.12, steelBandMat);
      }
      addBox(cx, midY + winH * 0.16, wz, winW, 0.07, 0.14, steelBandMat);
    };

    const addWindowDetailZ = (wx: number, cz: number, winD: number, outSign: number) => {
      const sillY = baseY + 1.1;
      const topY = baseY + h - 1.1;
      const midY = (sillY + topY) * 0.5;
      const winH = topY - sillY;
      addBox(wx, sillY - 0.04, cz, t + 0.28, 0.16, winD + 0.34, copingMat);
      addBox(wx + outSign * 0.12, topY + 0.04, cz, t + 0.46, 0.18, winD + 0.38, steelBandMat);
      addBox(wx, midY, cz - winD * 0.5 + 0.06, t + 0.06, winH, 0.12, steelBandMat);
      addBox(wx, midY, cz + winD * 0.5 - 0.06, t + 0.06, winH, 0.12, steelBandMat);
      addBox(wx, midY, cz, 0.16, winH, 0.09, steelBandMat);
      if (winD > 2.6) {
        addBox(wx, midY, cz - winD * 0.26, 0.12, winH, 0.07, steelBandMat);
        addBox(wx, midY, cz + winD * 0.26, 0.12, winH, 0.07, steelBandMat);
      }
      addBox(wx, midY + winH * 0.16, cz, 0.14, 0.07, winD, steelBandMat);
    };

    // Sculpted doorway steel jambs, rain/blast canopy awning with angled struts & bulkhead lamp
    const addDoorCanopy = (cx: number, cz: number, width: number, axis: 'x' | 'z', outSign: number) => {
      const awningDepth = isRoadPost ? 0.92 : 1.18;
      if (axis === 'x') {
        addBox(cx - width * 0.5 - 0.09, baseY + doorH * 0.5, cz, 0.18, doorH, t + 0.16, steelBandMat);
        addBox(cx + width * 0.5 + 0.09, baseY + doorH * 0.5, cz, 0.18, doorH, t + 0.16, steelBandMat);
        // Projecting angled canopy plate
        const canopy = addBox(
          cx,
          baseY + doorH + 0.16,
          cz + outSign * (t * 0.5 + awningDepth * 0.5 - 0.05),
          width + 0.85,
          0.12,
          awningDepth,
          steelBandMat
        );
        canopy.rotation.x = outSign * 0.14;
        // Support struts
        for (const sx of [-1, 1]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, awningDepth * 0.86), steelBandMat);
          strut.position.set(
            cx + sx * (width * 0.5 + 0.16),
            baseY + doorH - 0.26,
            cz + outSign * (t * 0.5 + awningDepth * 0.36)
          );
          strut.rotation.x = -outSign * 0.62;
          bg.add(strut);
        }
        // Subtle doorway bulkhead light
        const lh = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.14), steelBandMat);
        lh.position.set(cx, baseY + doorH + 0.02, cz + outSign * (t * 0.5 + 0.12));
        bg.add(lh);
        const lg = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.06), bulkheadGlowMat);
        lg.position.set(cx, baseY + doorH - 0.04, cz + outSign * (t * 0.5 + 0.16));
        bg.add(lg);
      } else {
        addBox(cx, baseY + doorH * 0.5, cz - width * 0.5 - 0.09, t + 0.16, doorH, 0.18, steelBandMat);
        addBox(cx, baseY + doorH * 0.5, cz + width * 0.5 + 0.09, t + 0.16, doorH, 0.18, steelBandMat);
        const canopy = addBox(
          cx + outSign * (t * 0.5 + awningDepth * 0.5 - 0.05),
          baseY + doorH + 0.16,
          cz,
          awningDepth,
          0.12,
          width + 0.85,
          steelBandMat
        );
        canopy.rotation.z = -outSign * 0.14;
        for (const sz of [-1, 1]) {
          const strut = new THREE.Mesh(new THREE.BoxGeometry(awningDepth * 0.86, 0.08, 0.08), steelBandMat);
          strut.position.set(
            cx + outSign * (t * 0.5 + awningDepth * 0.36),
            baseY + doorH - 0.26,
            cz + sz * (width * 0.5 + 0.16)
          );
          strut.rotation.z = outSign * 0.62;
          bg.add(strut);
        }
        const lh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.46), steelBandMat);
        lh.position.set(cx + outSign * (t * 0.5 + 0.12), baseY + doorH + 0.02, cz);
        bg.add(lh);
        const lg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.36), bulkheadGlowMat);
        lg.position.set(cx + outSign * (t * 0.5 + 0.16), baseY + doorH - 0.04, cz);
        bg.add(lg);
      }
    };

    const buildWallX = (wall: 'north' | 'south', wz: number, hasDoor: boolean) => {
      const outSign = wall === 'south' ? 1 : -1;
      const doors: Array<{ offset: number; width: number }> = [];
      if (hasDoor) doors.push({ offset: 0, width: doorW });
      for (const ed of b.extraDoors ?? []) {
        if (ed.wall === wall) doors.push({ offset: ed.offset, width: ed.width });
      }
      if (doors.length === 0) {
        addBox(b.x, baseY + h * 0.5, wz, b.w, h, t, wallMat);
        addBox(b.x, baseY + 0.38, wz, b.w + 0.1, 0.76, t + 0.18, plinthMat);
        if (b.w >= 10) {
          addBox(b.x, baseY + h * 0.5, wz + outSign * (t * 0.5 + 0.08), 0.36, h, 0.18, trimMat);
        }
        return;
      }
      doors.sort((a, d) => a.offset - d.offset);
      let cursor = -hw;
      const emitSegment = (segStart: number, segEnd: number) => {
        const segW = segEnd - segStart;
        if (segW <= 0.35) return;
        const sx = b.x + segStart + segW * 0.5;
        // Grounded dark concrete plinth base skirt
        addBox(sx, baseY + 0.38, wz, segW, 0.76, t + 0.18, plinthMat);
        if (b.openings.windows && segW > 3.2) {
          addBox(sx, baseY + 0.55, wz, segW, 1.1, t, wallMat);
          addBox(sx, baseY + h - 0.55, wz, segW, 1.1, t, wallMat);
          const winW = segW * 0.52;
          const pierW = (segW - winW) * 0.5;
          addBox(sx - winW * 0.5 - pierW * 0.5, baseY + 2.25, wz, pierW, 2.3, t, wallMat);
          addBox(sx + winW * 0.5 + pierW * 0.5, baseY + 2.25, wz, pierW, 2.3, t, wallMat);
          addWindowDetailX(sx, wz, winW, outSign);
        } else {
          addBox(sx, baseY + h * 0.5, wz, segW, h, t, wallMat);
          if (segW >= 5.5) {
            addBox(sx, baseY + h * 0.5, wz + outSign * (t * 0.5 + 0.07), 0.32, h, 0.16, trimMat);
          }
        }
      };
      for (const d of doors) {
        const dMin = d.offset - d.width * 0.5;
        const dMax = d.offset + d.width * 0.5;
        emitSegment(cursor, dMin);
        addBox(b.x + d.offset, baseY + doorH + (h - doorH) * 0.5, wz, d.width + 0.2, h - doorH, t + 0.08, trimMat);
        if (b.id !== 'op-central-complex' || wall === 'north') {
          addDoorCanopy(b.x + d.offset, wz, d.width, 'x', outSign);
        }
        cursor = Math.max(cursor, dMax);
      }
      emitSegment(cursor, hw);
    };

    const buildWallZ = (wall: 'west' | 'east', wx: number, hasDoor: boolean) => {
      const outSign = wall === 'east' ? 1 : -1;
      if (hasDoor) {
        const segD = (b.d - doorW) * 0.5;
        for (const s of [-1, 1]) {
          const sz = b.z + s * (doorW * 0.5 + segD * 0.5);
          addBox(wx, baseY + 0.38, sz, t + 0.18, 0.76, segD, plinthMat);
          if (b.openings.windows && segD > 3.2) {
            addBox(wx, baseY + 0.55, sz, t, 1.1, segD, wallMat);
            addBox(wx, baseY + h - 0.55, sz, t, 1.1, segD, wallMat);
            const winD = segD * 0.52;
            const pierD = (segD - winD) * 0.5;
            addBox(wx, baseY + 2.25, sz - winD * 0.5 - pierD * 0.5, t, 2.3, pierD, wallMat);
            addBox(wx, baseY + 2.25, sz + winD * 0.5 + pierD * 0.5, t, 2.3, pierD, wallMat);
            addWindowDetailZ(wx, sz, winD, outSign);
          } else {
            addBox(wx, baseY + h * 0.5, sz, t, h, segD, wallMat);
          }
        }
        addBox(wx, baseY + doorH + (h - doorH) * 0.5, b.z, t + 0.08, h - doorH, doorW + 0.2, trimMat);
        addDoorCanopy(wx, b.z, doorW, 'z', outSign);
      } else {
        addBox(wx, baseY + h * 0.5, b.z, t, h, b.d, wallMat);
        addBox(wx, baseY + 0.38, b.z, t + 0.18, 0.76, b.d + 0.1, plinthMat);
        // Solid exterior side wall mechanical detail: AC condenser unit + steel electrical box
        addBox(wx + outSign * (t * 0.5 + 0.24), baseY + 1.55, b.z + b.d * 0.18, 0.44, 0.76, 1.12, copingMat);
        addBox(wx + outSign * (t * 0.5 + 0.47), baseY + 1.55, b.z + b.d * 0.18, 0.05, 0.56, 0.72, louverMat);
        addBox(wx + outSign * (t * 0.5 + 0.11), baseY + 1.5, b.z - b.d * 0.2, 0.18, 0.68, 0.48, steelBandMat);
        addBox(wx + outSign * (t * 0.5 + 0.06), baseY + 2.6, b.z - b.d * 0.2, 0.06, 2.2, 0.06, steelBandMat);
      }
    };

    buildWallX('north', b.z - hd, b.openings.northDoor);
    buildWallX('south', b.z + hd, b.openings.southDoor);
    buildWallZ('west', b.x - hw, b.openings.westDoor);
    buildWallZ('east', b.x + hw, b.openings.eastDoor);

    // Interior room partition walls with wide doorways, headers & CQB sightline slits!
    const intWallT = 0.44;
    if (b.interiorWalls) {
      for (const iw of b.interiorWalls) {
        const halfLen = iw.length * 0.5;
        const cx = b.x + iw.ox;
        const cz = b.z + iw.oz;
        if (iw.doorOffset !== undefined && Number.isFinite(iw.doorOffset)) {
          const dW = iw.doorWidth ?? 3.1;
          const dStart = iw.doorOffset - dW * 0.5;
          const dEnd = iw.doorOffset + dW * 0.5;
          const segs: Array<[number, number]> = [];
          if (dStart - -halfLen > 0.35) {
            const len = dStart - -halfLen;
            segs.push([-halfLen + len * 0.5, len]);
          }
          if (halfLen - dEnd > 0.35) {
            const len = halfLen - dEnd;
            segs.push([dEnd + len * 0.5, len]);
          }
          for (const [off, len] of segs) {
            if (iw.axis === 'x') {
              if (iw.hasWindow && len > 3.1) {
                addBox(cx + off, baseY + 0.65, cz, len, 1.3, intWallT, wallMat, intG);
                addBox(cx + off, baseY + h - 0.65, cz, len, 1.3, intWallT, wallMat, intG);
                const pier = len * 0.24;
                addBox(cx + off - len * 0.5 + pier * 0.5, baseY + 2.35, cz, pier, 2.2, intWallT, wallMat, intG);
                addBox(cx + off + len * 0.5 - pier * 0.5, baseY + 2.35, cz, pier, 2.2, intWallT, wallMat, intG);
              } else {
                addBox(cx + off, baseY + h * 0.5, cz, len, h, intWallT, wallMat, intG);
              }
            } else {
              if (iw.hasWindow && len > 3.1) {
                addBox(cx, baseY + 0.65, cz + off, intWallT, 1.3, len, wallMat, intG);
                addBox(cx, baseY + h - 0.65, cz + off, intWallT, 1.3, len, wallMat, intG);
                const pier = len * 0.24;
                addBox(cx, baseY + 2.35, cz + off - len * 0.5 + pier * 0.5, intWallT, 2.2, pier, wallMat, intG);
                addBox(cx, baseY + 2.35, cz + off + len * 0.5 - pier * 0.5, intWallT, 2.2, pier, wallMat, intG);
              } else {
                addBox(cx, baseY + h * 0.5, cz + off, intWallT, h, len, wallMat, intG);
              }
            }
          }
          if (iw.axis === 'x') {
            addBox(cx + iw.doorOffset, baseY + doorH + (h - doorH) * 0.5, cz, dW + 0.12, h - doorH, intWallT + 0.06, trimMat, intG);
          } else {
            addBox(cx, baseY + doorH + (h - doorH) * 0.5, cz + iw.doorOffset, intWallT + 0.06, h - doorH, dW + 0.12, trimMat, intG);
          }
        } else {
          addBox(
            cx,
            baseY + h * 0.5,
            cz,
            iw.axis === 'x' ? iw.length : intWallT,
            h,
            iw.axis === 'x' ? intWallT : iw.length,
            wallMat,
            intG
          );
        }
      }
    }

    // Rooftop sniper deck + tactical waist-high parapet walls (leaving stairwell cutout if interiorStair exists!)
    if (b.hasRooftop) {
      if (b.interiorStair) {
        const st = b.interiorStair;
        const rMinX = b.x - hw - 0.22;
        const rMaxX = b.x + hw + 0.22;
        const rMinZ = b.z - hd - 0.22;
        const rMaxZ = b.z + hd + 0.22;
        const roofY = baseY + h + 0.09;
        addBox((rMinX + rMaxX) * 0.5, roofY, (rMinZ + st.minZ) * 0.5, rMaxX - rMinX, 0.34, st.minZ - rMinZ, floorMat);
        addBox((rMinX + rMaxX) * 0.5, roofY, (st.maxZ + rMaxZ) * 0.5, rMaxX - rMinX, 0.34, rMaxZ - st.maxZ, floorMat);
        addBox((rMinX + st.minX) * 0.5, roofY, (st.minZ + st.maxZ) * 0.5, st.minX - rMinX, 0.34, st.maxZ - st.minZ, floorMat);
        addBox((st.maxX + rMaxX) * 0.5, roofY, (st.minZ + st.maxZ) * 0.5, rMaxX - st.maxX, 0.34, st.maxZ - st.minZ, floorMat);

        const rampW = st.maxX - st.minX;
        const rampLen = st.maxZ - st.minZ;
        const topY = h + 0.18;
        const slopeLen = Math.hypot(rampLen, topY);
        const slopeAng = Math.atan2(topY, rampLen);
        const rMesh = new THREE.Mesh(new THREE.BoxGeometry(rampW, 0.24, slopeLen), trimMat);
        rMesh.position.set((st.minX + st.maxX) * 0.5, baseY + topY * 0.5, (st.minZ + st.maxZ) * 0.5);
        rMesh.rotation.x = st.climbDir === '-z' ? slopeAng : -slopeAng;
        rMesh.castShadow = !isSoftwareGl;
        rMesh.receiveShadow = !isSoftwareGl;
        intG.add(rMesh);

        const stepCount = 14;
        for (let i = 1; i < stepCount; i++) {
          const f = i / stepCount;
          const step = new THREE.Mesh(new THREE.BoxGeometry(rampW - 0.15, 0.14, 0.32), wallMat);
          const sz = st.climbDir === '-z' ? st.maxZ - f * rampLen : st.minZ + f * rampLen;
          step.position.set((st.minX + st.maxX) * 0.5, baseY + f * topY + 0.08, sz);
          intG.add(step);
        }
        addBox(st.minX - 0.12, baseY + h + 0.65, (st.minZ + st.maxZ) * 0.5, 0.22, 0.9, rampLen, trimMat, intG);
        addBox(st.maxX + 0.12, baseY + h + 0.65, (st.minZ + st.maxZ) * 0.5, 0.22, 0.9, rampLen, trimMat, intG);
        addBox((st.minX + st.maxX) * 0.5, baseY + h + 0.65, st.maxZ + 0.12, rampW + 0.4, 0.9, 0.22, trimMat, intG);
      } else {
        addBox(b.x, baseY + h + 0.09, b.z, b.w + 0.45, 0.34, b.d + 0.45, floorMat);
      }
      const pH = 1.05;
      const capY = baseY + h + 0.26 + pH + 0.06;
      if (b.secondFloor) {
        const wingW = (b.w - b.secondFloor.w) * 0.5;
        if (wingW > 0.5) {
          const wCx = b.x - hw + wingW * 0.5;
          const eCx = b.x + hw - wingW * 0.5;
          addBox(wCx, baseY + h + 0.26 + pH * 0.5, b.z - hd, wingW + 0.1, pH, 0.34, trimMat);
          addBox(wCx, baseY + h + 0.26 + pH * 0.5, b.z + hd, wingW + 0.1, pH, 0.34, trimMat);
          addBox(eCx, baseY + h + 0.26 + pH * 0.5, b.z - hd, wingW + 0.1, pH, 0.34, trimMat);
          addBox(eCx, baseY + h + 0.26 + pH * 0.5, b.z + hd, wingW + 0.1, pH, 0.34, trimMat);
          // Overhanging parapet coping caps
          addBox(wCx, capY, b.z - hd, wingW + 0.26, 0.12, 0.48, copingMat);
          addBox(wCx, capY, b.z + hd, wingW + 0.26, 0.12, 0.48, copingMat);
          addBox(eCx, capY, b.z - hd, wingW + 0.26, 0.12, 0.48, copingMat);
          addBox(eCx, capY, b.z + hd, wingW + 0.26, 0.12, 0.48, copingMat);
        }
      } else {
        addBox(b.x, baseY + h + 0.26 + pH * 0.5, b.z - hd, b.w + 0.2, pH, 0.34, trimMat);
        addBox(b.x, baseY + h + 0.26 + pH * 0.5, b.z + hd, b.w + 0.2, pH, 0.34, trimMat);
        addBox(b.x, capY, b.z - hd, b.w + 0.38, 0.12, 0.48, copingMat);
        addBox(b.x, capY, b.z + hd, b.w + 0.38, 0.12, 0.48, copingMat);
      }
      if (!b.hasStairs || b.stairSide !== 'west') {
        addBox(b.x - hw, baseY + h + 0.26 + pH * 0.5, b.z, 0.34, pH, b.d, trimMat);
        addBox(b.x - hw, capY, b.z, 0.48, 0.12, b.d + 0.24, copingMat);
      }
      if (!b.hasStairs || b.stairSide !== 'east') {
        addBox(b.x + hw, baseY + h + 0.26 + pH * 0.5, b.z, 0.34, pH, b.d, trimMat);
        addBox(b.x + hw, capY, b.z, 0.48, 0.12, b.d + 0.24, copingMat);
      }
    }

    // Functional exterior concrete stair ramp up to rooftop sniper deck
    if (b.hasStairs && b.hasRooftop) {
      const rampW = 2.6;
      const rampLen = Math.max(7.2, h * 1.9);
      const topY = h + 0.18;
      const slopeLen = Math.hypot(rampLen, topY);
      const slopeAng = Math.atan2(topY, rampLen);
      const rMesh = new THREE.Mesh(
        new THREE.BoxGeometry(
          b.stairSide === 'west' || b.stairSide === 'east' ? rampW : slopeLen,
          0.26,
          b.stairSide === 'west' || b.stairSide === 'east' ? slopeLen : rampW
        ),
        trimMat
      );
      if (b.stairSide === 'west') {
        rMesh.position.set(b.x - hw - rampW * 0.5 - 0.1, baseY + topY * 0.5, b.z);
        rMesh.rotation.x = -slopeAng;
      } else if (b.stairSide === 'east') {
        rMesh.position.set(b.x + hw + rampW * 0.5 + 0.1, baseY + topY * 0.5, b.z);
        rMesh.rotation.x = -slopeAng;
      } else if (b.stairSide === 'north') {
        rMesh.position.set(b.x, baseY + topY * 0.5, b.z - hd - rampW * 0.5 - 0.1);
        rMesh.rotation.z = slopeAng;
      } else {
        rMesh.position.set(b.x, baseY + topY * 0.5, b.z + hd + rampW * 0.5 + 0.1);
        rMesh.rotation.z = slopeAng;
      }
      rMesh.castShadow = !isSoftwareGl;
      rMesh.receiveShadow = !isSoftwareGl;
      bg.add(rMesh);

      const stepCount = 12;
      for (let i = 1; i < stepCount; i++) {
        const f = i / stepCount;
        const step = new THREE.Mesh(
          new THREE.BoxGeometry(
            b.stairSide === 'west' || b.stairSide === 'east' ? rampW - 0.15 : 0.28,
            0.14,
            b.stairSide === 'west' || b.stairSide === 'east' ? 0.28 : rampW - 0.15
          ),
          wallMat
        );
        if (b.stairSide === 'west') {
          step.position.set(b.x - hw - rampW * 0.5 - 0.1, baseY + f * topY + 0.08, b.z - rampLen * 0.5 + f * rampLen);
        } else if (b.stairSide === 'east') {
          step.position.set(b.x + hw + rampW * 0.5 + 0.1, baseY + f * topY + 0.08, b.z - rampLen * 0.5 + f * rampLen);
        } else if (b.stairSide === 'north') {
          step.position.set(b.x - rampLen * 0.5 + f * rampLen, baseY + f * topY + 0.08, b.z - hd - rampW * 0.5 - 0.1);
        } else {
          step.position.set(b.x - rampLen * 0.5 + f * rampLen, baseY + f * topY + 0.08, b.z + hd + rampW * 0.5 + 0.1);
        }
        bg.add(step);
      }

      // Engineered outer steel guardrail stanchions + sloped safety handrail + concrete base landing curb
      const postCount = 5;
      for (let i = 0; i < postCount; i++) {
        const f = i / (postCount - 1);
        const py = baseY + f * topY + 0.58;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 0.08), steelBandMat);
        if (b.stairSide === 'west') {
          post.position.set(b.x - hw - rampW - 0.04, py, b.z - rampLen * 0.5 + f * rampLen);
        } else if (b.stairSide === 'east') {
          post.position.set(b.x + hw + rampW + 0.04, py, b.z - rampLen * 0.5 + f * rampLen);
        } else if (b.stairSide === 'north') {
          post.position.set(b.x - rampLen * 0.5 + f * rampLen, py, b.z - hd - rampW - 0.04);
        } else {
          post.position.set(b.x - rampLen * 0.5 + f * rampLen, py, b.z + hd + rampW + 0.04);
        }
        bg.add(post);
      }
      const railGeo =
        b.stairSide === 'west' || b.stairSide === 'east'
          ? new THREE.BoxGeometry(0.07, 0.07, slopeLen + 0.2)
          : new THREE.BoxGeometry(slopeLen + 0.2, 0.07, 0.07);
      const railTop = new THREE.Mesh(railGeo, hazardBarMat);
      const railMid = new THREE.Mesh(railGeo, steelBandMat);
      if (b.stairSide === 'west') {
        railTop.position.set(b.x - hw - rampW - 0.04, baseY + topY * 0.5 + 1.05, b.z);
        railTop.rotation.x = -slopeAng;
        railMid.position.set(b.x - hw - rampW - 0.04, baseY + topY * 0.5 + 0.58, b.z);
        railMid.rotation.x = -slopeAng;
      } else if (b.stairSide === 'east') {
        railTop.position.set(b.x + hw + rampW + 0.04, baseY + topY * 0.5 + 1.05, b.z);
        railTop.rotation.x = -slopeAng;
        railMid.position.set(b.x + hw + rampW + 0.04, baseY + topY * 0.5 + 0.58, b.z);
        railMid.rotation.x = -slopeAng;
      } else if (b.stairSide === 'north') {
        railTop.position.set(b.x, baseY + topY * 0.5 + 1.05, b.z - hd - rampW - 0.04);
        railTop.rotation.z = slopeAng;
        railMid.position.set(b.x, baseY + topY * 0.5 + 0.58, b.z - hd - rampW - 0.04);
        railMid.rotation.z = slopeAng;
      } else {
        railTop.position.set(b.x, baseY + topY * 0.5 + 1.05, b.z + hd + rampW + 0.04);
        railTop.rotation.z = slopeAng;
        railMid.position.set(b.x, baseY + topY * 0.5 + 0.58, b.z + hd + rampW + 0.04);
        railMid.rotation.z = slopeAng;
      }
      bg.add(railTop, railMid);
    }

    // Crisp recessed overhead tactical lighting fixtures per room (culled with interiorGroup!)
    const lampMatWarm = new THREE.MeshBasicMaterial({ color: 0xffe0a3 });
    const lampMatCool = new THREE.MeshBasicMaterial({ color: 0xbfe6ff });
    const addInteriorLamp = (lx: number, ly: number, lz: number, horiz: boolean, warm: boolean) => {
      const lw = horiz ? 2.3 : 0.52;
      const ld = horiz ? 0.52 : 2.3;
      const housing = new THREE.Mesh(new THREE.BoxGeometry(lw + 0.16, 0.16, ld + 0.16), steelBandMat);
      housing.position.set(lx, ly + 0.04, lz);
      intG.add(housing);
      const diffuser = new THREE.Mesh(
        new THREE.BoxGeometry(lw - 0.08, 0.09, ld - 0.08),
        warm ? lampMatWarm : lampMatCool
      );
      diffuser.position.set(lx, ly - 0.03, lz);
      intG.add(diffuser);
    };
    if (b.rooms && b.rooms.length > 0) {
      b.rooms.forEach((room, idx) => {
        addInteriorLamp(b.x + room.ox, baseY + h - 0.16, b.z + room.oz, idx % 2 === 0, idx % 2 === 0);
      });
    } else {
      addInteriorLamp(b.x, baseY + h - 0.18, b.z, true, true);
    }

    // Illuminated South Breach Gantry Headers + Stencil Signs on ALL 12 buildings!
    if (b.id === 'op-central-complex') {
      const hazardMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const gateFrame = new THREE.Mesh(new THREE.BoxGeometry(doorW + 1.2, 0.42, 0.72), trimMat);
      gateFrame.position.set(b.x, baseY + doorH + 0.16, b.z + hd);
      bg.add(gateFrame);
      const beaconStrip = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.4, 0.14, 0.78), hazardMat);
      beaconStrip.position.set(b.x, baseY + doorH + 0.34, b.z + hd);
      bg.add(beaconStrip);
      addBox(b.x - doorW * 0.5 - 0.2, baseY + doorH * 0.5, b.z + hd, 0.32, doorH, 0.72, hazardMat);
      addBox(b.x + doorW * 0.5 + 0.2, baseY + doorH * 0.5, b.z + hd, 0.32, doorH, 0.72, hazardMat);

      const hqSignMat = new THREE.MeshStandardMaterial({
        map: getMilitaryStencilTexture('OPS-HQ 01', 'CENTRAL OPERATIONS COMPLEX', '#57b8ff'),
        roughness: 0.52,
        metalness: 0.3,
      });
      const hqSign = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.45), hqSignMat);
      hqSign.position.set(b.x, baseY + doorH + 1.15, b.z + hd + 0.36);
      bg.add(hqSign);

      for (const ed of b.extraDoors ?? []) {
        if (ed.wall !== 'south' || !ed.labelTitle) continue;
        const gx = b.x + ed.offset;
        const wingAccentMat = new THREE.MeshBasicMaterial({ color: ed.labelTitle.includes('DEPOT') ? 0xd65f3e : 0xe6a82e });
        addBox(gx, baseY + doorH + 0.16, b.z + hd, ed.width + 1.0, 0.4, 0.74, trimMat);
        addBox(gx, baseY + doorH + 0.34, b.z + hd, ed.width + 0.3, 0.12, 0.8, wingAccentMat);
        addBox(gx - ed.width * 0.5 - 0.18, baseY + doorH * 0.5, b.z + hd, 0.3, doorH, 0.72, wingAccentMat);
        addBox(gx + ed.width * 0.5 + 0.18, baseY + doorH * 0.5, b.z + hd, 0.3, doorH, 0.72, wingAccentMat);
        const wingSignMat = new THREE.MeshStandardMaterial({
          map: getMilitaryStencilTexture(ed.labelTitle, ed.labelSub ?? '', ed.accent ?? '#e6a82e'),
          roughness: 0.52,
          metalness: 0.3,
        });
        const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.5), wingSignMat);
        signMesh.position.set(gx, baseY + doorH + 1.12, b.z + hd + 0.36);
        bg.add(signMesh);
      }
    } else {
      const meta = BUILDING_SIGN_META[b.id];
      if (meta) {
        const signTex = getMilitaryStencilTexture(meta.title, meta.sub, meta.accent);
        const signMat = new THREE.MeshStandardMaterial({
          map: signTex,
          roughness: 0.52,
          metalness: 0.28,
        });
        const sw = isRoadPost ? 3.2 : 4.2;
        const sh = isRoadPost ? 0.88 : 1.1;
        const sy = Math.min(baseY + h - sh * 0.5 - 0.42, baseY + doorH + sh * 0.5 + 0.32);
        // Place stencil plate cleanly on primary visible faces (South + North)
        const sSign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signMat);
        sSign.position.set(b.x, sy, b.z + hd + t * 0.5 + 0.08);
        bg.add(sSign);
        const nSign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), signMat);
        nSign.rotation.y = Math.PI;
        nSign.position.set(b.x, sy, b.z - hd - t * 0.5 - 0.08);
        bg.add(nSign);
      }
    }

    // Armored military corner blast buttresses, drainage downspouts & dark steel upper armor band
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(1.15, h * 0.72, 1.15), steelBandMat);
        buttress.position.set(b.x + sx * (hw + 0.16), baseY + h * 0.36, b.z + sz * (hd + 0.16));
        buttress.castShadow = !isSoftwareGl;
        bg.add(buttress);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.32, 1.3), hazardBarMat);
        cap.position.set(b.x + sx * (hw + 0.16), baseY + 1.1, b.z + sz * (hd + 0.16));
        bg.add(cap);
        // Steel roof drainage downspout beside corner
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, h - 0.2, 6), louverMat);
        pipe.position.set(b.x + sx * (hw - 0.45), baseY + h * 0.5, b.z + sz * (hd + 0.34));
        bg.add(pipe);
      }
    }
    // Horizontal steel fascia armor ring around top edge of Level 1
    addBox(b.x, baseY + h - 0.22, b.z - hd - 0.1, b.w + 0.5, 0.44, 0.24, steelBandMat);
    addBox(b.x, baseY + h - 0.22, b.z + hd + 0.1, b.w + 0.5, 0.44, 0.24, steelBandMat);
    addBox(b.x - hw - 0.1, baseY + h - 0.22, b.z, 0.24, 0.44, b.d + 0.5, steelBandMat);
    addBox(b.x + hw + 0.1, baseY + h - 0.22, b.z, 0.24, 0.44, b.d + 0.5, steelBandMat);

    // === 2ND FLOOR ENCLOSED TACTICAL SUPERSTRUCTURE, PANORAMIC FIRING WINDOWS & ROOF 2 ===
    let topRoofY = baseY + h;
    if (b.secondFloor) {
      const sf = b.secondFloor;
      const hw2 = sf.w * 0.5;
      const hd2 = sf.d * 0.5;
      const f2Base = baseY + h + 0.16;
      const h2 = sf.height;
      topRoofY = f2Base + h2;

      const f2WallMat = sf.wallColor
        ? new THREE.MeshStandardMaterial({
            color: sf.wallColor,
            map: textures.concreteMap,
            bumpMap: textures.concreteBump,
            bumpScale: 0.22,
            roughnessMap: textures.concreteRough,
            roughness: 1.0,
            metalness: 0.08,
            envMapIntensity: 0.35,
          })
        : wallMat;
      f2WallMat.userData.__isInteriorShell = true;

      // North & South 2nd-floor walls: 4 panoramic armored window bays overlooking Courtyard & Sector B!
      const bayCount = 4;
      const bayW = sf.w / bayCount;
      const pierW = 1.15;
      const winW = bayW - pierW * 2;
      const sillH = 0.96;
      const headerH = 0.95;
      const openH = h2 - sillH - headerH;
      for (const wallTag of ['n', 's'] as const) {
        const wz = wallTag === 'n' ? b.z - hd2 : b.z + hd2;
        for (let i = 0; i < bayCount; i++) {
          const cx = b.x - hw2 + bayW * (i + 0.5);
          addBox(cx - winW * 0.5 - pierW * 0.5, f2Base + h2 * 0.5, wz, pierW, h2, t, f2WallMat);
          addBox(cx + winW * 0.5 + pierW * 0.5, f2Base + h2 * 0.5, wz, pierW, h2, t, f2WallMat);
          addBox(cx, f2Base + sillH * 0.5, wz, winW, sillH, t, f2WallMat);
          addBox(cx, f2Base + sillH - 0.06, wz, winW + 0.12, 0.14, t + 0.12, steelBandMat);
          addBox(cx, f2Base + h2 - headerH * 0.5, wz, winW, headerH, t, f2WallMat);
          // Thin central tactical mullion bar for authentic multi-pane military bunker window feel
          addBox(cx, f2Base + sillH + openH * 0.5, wz, 0.18, openH, 0.24, steelBandMat);
        }
      }

      // West & East 2nd-floor walls with terrace doors opening out to Depot & Hangar rooftops + flanking windows
      const buildSide2F = (wx: number, door?: { offset: number; width: number }) => {
        const segs: Array<{ start: number; end: number }> = door
          ? [
              { start: -hd2, end: door.offset - door.width * 0.5 },
              { start: door.offset + door.width * 0.5, end: hd2 },
            ]
          : [{ start: -hd2, end: hd2 }];
        for (const seg of segs) {
          const len = seg.end - seg.start;
          if (len <= 0.4) continue;
          const cz = b.z + (seg.start + seg.end) * 0.5;
          if (len >= 6.0) {
            const sidePier = 1.6;
            const winLen = len - sidePier * 2;
            addBox(wx, f2Base + h2 * 0.5, cz - winLen * 0.5 - sidePier * 0.5, t, h2, sidePier, f2WallMat);
            addBox(wx, f2Base + h2 * 0.5, cz + winLen * 0.5 + sidePier * 0.5, t, h2, sidePier, f2WallMat);
            addBox(wx, f2Base + sillH * 0.5, cz, t, sillH, winLen, f2WallMat);
            addBox(wx, f2Base + sillH - 0.06, cz, t + 0.12, 0.14, winLen + 0.12, steelBandMat);
            addBox(wx, f2Base + h2 - headerH * 0.5, cz, t, headerH, winLen, f2WallMat);
          } else {
            addBox(wx, f2Base + h2 * 0.5, cz, t, h2, len, f2WallMat);
          }
        }
        if (door) {
          addBox(wx, f2Base + doorH + (h2 - doorH) * 0.5, b.z + door.offset, t + 0.1, h2 - doorH, door.width + 0.2, trimMat);
          addBox(wx, f2Base + doorH + 0.08, b.z + door.offset, t + 0.22, 0.22, door.width + 0.6, hazardBarMat);
        }
      };
      buildSide2F(b.x - hw2, sf.westDoor);
      buildSide2F(b.x + hw2, sf.eastDoor);

      // Floor 2 Interior Room Partitions (doorways + interior CQB windows)
      for (const iw of sf.interiorWalls) {
        const halfLen = iw.length * 0.5;
        const cx = b.x + iw.ox;
        const cz = b.z + iw.oz;
        if (iw.doorOffset !== undefined && Number.isFinite(iw.doorOffset)) {
          const dW = iw.doorWidth ?? 3.1;
          const dStart = iw.doorOffset - dW * 0.5;
          const dEnd = iw.doorOffset + dW * 0.5;
          const segs: Array<[number, number]> = [];
          if (dStart - -halfLen > 0.35) {
            const len = dStart - -halfLen;
            segs.push([-halfLen + len * 0.5, len]);
          }
          if (halfLen - dEnd > 0.35) {
            const len = halfLen - dEnd;
            segs.push([dEnd + len * 0.5, len]);
          }
          for (const [off, len] of segs) {
            if (iw.axis === 'x') {
              if (iw.hasWindow && len > 3.1) {
                addBox(cx + off, f2Base + 0.6, cz, len, 1.2, intWallT, f2WallMat, intG);
                addBox(cx + off, f2Base + h2 - 0.6, cz, len, 1.2, intWallT, f2WallMat, intG);
                const pier = len * 0.24;
                addBox(cx + off - len * 0.5 + pier * 0.5, f2Base + 2.2, cz, pier, 2.0, intWallT, f2WallMat, intG);
                addBox(cx + off + len * 0.5 - pier * 0.5, f2Base + 2.2, cz, pier, 2.0, intWallT, f2WallMat, intG);
              } else {
                addBox(cx + off, f2Base + h2 * 0.5, cz, len, h2, intWallT, f2WallMat, intG);
              }
            } else {
              if (iw.hasWindow && len > 3.1) {
                addBox(cx, f2Base + 0.6, cz + off, intWallT, 1.2, len, f2WallMat, intG);
                addBox(cx, f2Base + h2 - 0.6, cz + off, intWallT, 1.2, len, f2WallMat, intG);
                const pier = len * 0.24;
                addBox(cx, f2Base + 2.2, cz + off - len * 0.5 + pier * 0.5, intWallT, 2.0, pier, f2WallMat, intG);
                addBox(cx, f2Base + 2.2, cz + off + len * 0.5 - pier * 0.5, intWallT, 2.0, pier, f2WallMat, intG);
              } else {
                addBox(cx, f2Base + h2 * 0.5, cz + off, intWallT, h2, len, f2WallMat, intG);
              }
            }
          }
          if (iw.axis === 'x') {
            addBox(cx + iw.doorOffset, f2Base + doorH + (h2 - doorH) * 0.5, cz, dW + 0.12, h2 - doorH, intWallT + 0.06, trimMat, intG);
          } else {
            addBox(cx, f2Base + doorH + (h2 - doorH) * 0.5, cz + iw.doorOffset, intWallT + 0.06, h2 - doorH, dW + 0.12, trimMat, intG);
          }
        } else {
          addBox(
            cx,
            f2Base + h2 * 0.5,
            cz,
            iw.axis === 'x' ? iw.length : intWallT,
            h2,
            iw.axis === 'x' ? intWallT : iw.length,
            f2WallMat,
            intG
          );
        }
      }

      // Floor 2 Overhead Roof Deck, Parapets, Corner Buttresses, Fascia Armor Band & 2F Stencil Sign
      addBox(b.x, topRoofY + 0.12, b.z, sf.w + 0.55, 0.34, sf.d + 0.55, floorMat);
      const p2H = 0.95;
      addBox(b.x, topRoofY + 0.24 + p2H * 0.5, b.z - hd2, sf.w + 0.3, p2H, 0.34, trimMat);
      addBox(b.x, topRoofY + 0.24 + p2H * 0.5, b.z + hd2, sf.w + 0.3, p2H, 0.34, trimMat);
      addBox(b.x - hw2, topRoofY + 0.24 + p2H * 0.5, b.z, 0.34, p2H, sf.d, trimMat);
      addBox(b.x + hw2, topRoofY + 0.24 + p2H * 0.5, b.z, 0.34, p2H, sf.d, trimMat);
      const p2CapY = topRoofY + 0.24 + p2H + 0.06;
      addBox(b.x, p2CapY, b.z - hd2, sf.w + 0.46, 0.12, 0.48, copingMat);
      addBox(b.x, p2CapY, b.z + hd2, sf.w + 0.46, 0.12, 0.48, copingMat);
      addBox(b.x - hw2, p2CapY, b.z, 0.48, 0.12, sf.d + 0.24, copingMat);
      addBox(b.x + hw2, p2CapY, b.z, 0.48, 0.12, sf.d + 0.24, copingMat);

      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const buttress2 = new THREE.Mesh(new THREE.BoxGeometry(1.05, h2 * 0.92, 1.05), steelBandMat);
          buttress2.position.set(b.x + sx * (hw2 + 0.14), f2Base + h2 * 0.46, b.z + sz * (hd2 + 0.14));
          buttress2.castShadow = !isSoftwareGl;
          bg.add(buttress2);
        }
      }
      addBox(b.x, topRoofY - 0.18, b.z - hd2 - 0.12, sf.w + 0.5, 0.42, 0.24, steelBandMat);
      addBox(b.x, topRoofY - 0.18, b.z + hd2 + 0.12, sf.w + 0.5, 0.42, 0.24, steelBandMat);
      addBox(b.x - hw2 - 0.12, topRoofY - 0.18, b.z, 0.24, 0.42, sf.d + 0.5, steelBandMat);
      addBox(b.x + hw2 + 0.12, topRoofY - 0.18, b.z, 0.24, 0.42, sf.d + 0.5, steelBandMat);

      // Floor 2 South Command Facade Stencil Badge + Recessed Overhead Ceiling Lamps
      const lvl2SignMat = new THREE.MeshStandardMaterial({
        map: getMilitaryStencilTexture('LEVEL 02 // OPS', 'COMMAND & OVERWATCH DECK', '#f59e0b'),
        roughness: 0.5,
        metalness: 0.3,
      });
      const lvl2Sign = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 1.35), lvl2SignMat);
      lvl2Sign.position.set(b.x, topRoofY + 0.72, b.z + hd2 + 0.22);
      bg.add(lvl2Sign);

      sf.rooms.forEach((room, idx) => {
        addInteriorLamp(b.x + room.ox, f2Base + h2 - 0.18, b.z + room.oz, idx % 2 === 0, idx % 2 === 0);
      });
    }

    // Rooftop HVAC mechanical units, exhaust stacks, upgraded dipole comms mast & aviation beacon
    if (b.hasRooftop) {
      const hvacX = b.secondFloor ? b.x - b.secondFloor.w * 0.26 : b.x - hw * 0.42;
      const hvacZ = b.secondFloor ? b.z - b.secondFloor.d * 0.22 : b.z - hd * 0.32;
      const hvacY = topRoofY + 0.26;
      const hvacW = isRoadPost ? 1.55 : 2.35;
      const hvacH = isRoadPost ? 0.92 : 1.25;
      const hvacD = isRoadPost ? 1.15 : 1.65;
      // Primary HVAC cabinet + dark louver face + top exhaust fan shroud
      addBox(hvacX, hvacY + hvacH * 0.5, hvacZ, hvacW, hvacH, hvacD, copingMat);
      addBox(hvacX, hvacY + hvacH * 0.5, hvacZ + hvacD * 0.5 + 0.03, hvacW * 0.72, hvacH * 0.62, 0.06, louverMat);
      const fanShroud = new THREE.Mesh(new THREE.CylinderGeometry(hvacD * 0.28, hvacD * 0.3, 0.22, 8), steelBandMat);
      fanShroud.position.set(hvacX - hvacW * 0.18, hvacY + hvacH + 0.11, hvacZ);
      bg.add(fanShroud);
      const ventStack = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 6), steelBandMat);
      ventStack.position.set(hvacX + hvacW * 0.3, hvacY + hvacH + 0.45, hvacZ - hvacD * 0.18);
      bg.add(ventStack);

      if (!isRoadPost) {
        const box2X = b.secondFloor ? b.x + b.secondFloor.w * 0.12 : b.x + hw * 0.18;
        addBox(box2X, hvacY + 0.42, hvacZ - 0.2, 1.45, 0.84, 1.15, trimMat);
        addBox(box2X, hvacY + 0.88, hvacZ - 0.2, 1.55, 0.08, 1.25, steelBandMat);
      }

      // Upgraded comms mast with bolted base collar + twin dipole crossbars + beacon light
      const mastX = b.secondFloor ? b.x + b.secondFloor.w * 0.35 : b.x + hw * 0.55;
      const mastZ = b.z - hd * 0.55;
      const mastH = isRoadPost ? 3.8 : 5.4;
      const baseCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.56, 0.32, 6), steelBandMat);
      baseCollar.position.set(mastX, topRoofY + 0.38, mastZ);
      bg.add(baseCollar);
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.2, mastH, 6), steelBandMat);
      mast.position.set(mastX, topRoofY + 0.3 + mastH * 0.5, mastZ);
      bg.add(mast);
      // Dipole crossbars
      addBox(mastX, topRoofY + mastH * 0.72, mastZ, isRoadPost ? 1.1 : 1.75, 0.06, 0.06, steelBandMat);
      addBox(mastX, topRoofY + mastH * 0.86, mastZ, 0.06, 0.06, isRoadPost ? 0.85 : 1.25, steelBandMat);
      const redTip = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff3b24 }));
      redTip.position.set(mastX, topRoofY + mastH + 0.36, mastZ);
      bg.add(redTip);
    }

    batchStaticGroupMeshes(intG);
    batchStaticGroupMeshes(bg, { excludeRoots: new Set([intG]) });
    group.add(bg);
  }

  return { group, interiorGroups };
}

export interface SectorBeaconVisual {
  id: SectorId;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beam: THREE.Mesh;
  beamMat: THREE.MeshBasicMaterial;
  baseY: number;
}

/**
 * Animated Warfare Sector Capture Zone Rings & Translucent Sky Beacons for Sectors A–F.
 */
export function createSectorBeacons(): {
  group: THREE.Group;
  beacons: SectorBeaconVisual[];
} {
  const group = new THREE.Group();
  group.name = 'WarfareSectorBeacons';
  const beacons: SectorBeaconVisual[] = [];

  const beamGeo = new THREE.CylinderGeometry(0.28, 0.95, 26, 16, 1, true);
  for (const s of WARFARE_SECTORS) {
    const baseY = getTerrainHeight(s.x, s.z);
    const col = s.initialOwner === 'blu' ? 0x38bdf8 : s.initialOwner === 'red' ? 0xef4444 : 0xe2e8f0;

    const ringGeo = new THREE.RingGeometry(s.radius - 0.35, s.radius, 48);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(s.x, baseY + 0.14, s.z);
    group.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
      color: col,
      transparent: true,
      opacity: 0.05,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(s.x, baseY + 13, s.z);
    group.add(beam);

    beacons.push({ id: s.id, ring, ringMat, beam, beamMat, baseY });
  }

  return { group, beacons };
}

/**
 * Floating desert-valley dust & distant battlefield smoke drift particles.
 */
export function createDesertDustParticles(textures: GameTextureSet): {
  points: THREE.Points;
  update: (dt: number) => void;
} {
  const count = 150;
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 440;
    const z = (Math.random() - 0.5) * 440;
    const gy = getTerrainHeight(x, z);
    positions[i * 3] = x;
    positions[i * 3 + 1] = gy + 0.8 + Math.random() * 14.0;
    positions[i * 3 + 2] = z;
    speeds[i] = 1.6 + Math.random() * 3.2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xdcc39a,
    map: textures.smokeMap,
    size: 2.8,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.name = 'DesertDustParticles';
  points.frustumCulled = false;

  const update = (dt: number) => {
    const attr = geo.attributes.position as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < count; i++) {
      let x = arr[i * 3] + speeds[i] * dt;
      let z = arr[i * 3 + 2] + speeds[i] * 0.45 * dt;
      if (x > 220) x = -220;
      if (z > 220) z = -220;
      arr[i * 3] = x;
      arr[i * 3 + 2] = z;
    }
    attr.needsUpdate = true;
  };

  return { points, update };
}

/**
 * Deterministic PRNG for repeatable instanced scatter.
 */
function seededRand(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Asynchronously loads ALL verified CC0 `.glb` assets from ASSET_MANIFEST and populates:
 * - Sector A (Alpha HQ): Armored tanks, utility trucks, command tents, sandbags, perimeter fences
 * - Sector B (Bravo Container Yard): Dual open-bay depots, real ISO shipping containers, crates
 * - Sector C (Charlie Urban Bazaar): Detailed 2-story urban backdrops, barricades, streetlights
 * - Sector D (Delta Refinery): Industrial fuel silos, steel pipelines, propane tanks, barrels
 * - Sector E (Echo Comms Ridge): Radar antennas, guard towers, sandbag trenches
 * - Sector F (Foxtrot Bridgehead): Fortified roadblock fences, guard towers, armored vehicles
 * - All 6 Enterable Operations Buildings: Real `.glb` interior tactical furniture & cover!
 * - High-FPS `InstancedMesh` valley scatter (trees, rocks, crates, barrels, sandbags).
 */
export interface RoomInteriorController {
  graph: RoomCullingGraph;
  applyCulling: (activeBuildingInteriors: Set<string>, activeRoomIds: Set<string>) => void;
  getPropData: (id: string) => RoomPropData | undefined;
  dispose: () => void;
}

export async function loadAndPopulateDeltaForceAssets(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  onProgress?: (loaded: number, total: number) => void,
  interiorGroups?: Map<string, THREE.Group>
): Promise<{ root: THREE.Group; interiorController: RoomInteriorController }> {
  const root = new THREE.Group();
  root.name = 'DeltaForceRealGLBWorld';
  scene.add(root);

  const loader = new GLTFLoader();
  const entries = Object.entries(ASSET_MANIFEST);
  const loadedMap = new Map<string, THREE.Group>();
  let doneCount = 0;

  // Fetch in parallel with automatic mirror fallback + per-key error reporting
  await Promise.all(
    entries.map(async ([key, url]) => {
      const proto = await fetchManifestAsset(loader, key, url, isSoftwareGl);
      if (proto) loadedMap.set(key, proto);
      doneCount++;
      onProgress?.(doneCount, entries.length);
    })
  );

  const get = (k: string) => loadedMap.get(k);

  // === 1. SECTOR A (ALPHA — Forward HQ & Staging Base at z = +145) ===
  const tankMain = get('tankMain');
  const tankHeavy = get('tankHeavy');
  const tankScout = get('tankScout');
  const truck = get('truckUtility');
  const tent = get('commandTent');
  const guardTower = get('guardTower');
  const fenceFort = get('fortifiedFence');
  const trench = get('sandbagTrench');

  if (tankMain) {
    addInstancedModels(
      root,
      tankMain,
      [
        { x: 14, z: 138, rotY: Math.PI * 0.96, targetLength: 7.4 },
        { x: -102, z: 32, rotY: 0.45, targetLength: 7.2 },
      ],
      isSoftwareGl
    );
  }
  if (tankHeavy) {
    addInstancedModels(
      root,
      tankHeavy,
      [
        { x: 18, z: -104, rotY: -0.35, targetLength: 7.6 },
        { x: -124, z: -104, rotY: 0.85, targetLength: 7.4 },
      ],
      isSoftwareGl
    );
  }
  if (tankScout) {
    addInstancedModels(
      root,
      tankScout,
      [
        { x: 10, z: 162, rotY: 0.12, targetLength: 6.4 },
        { x: 120, z: -12, rotY: -1.45, targetLength: 6.4 },
      ],
      isSoftwareGl
    );
  }
  if (truck) {
    addInstancedModels(
      root,
      truck,
      [
        { x: 16, z: 122, rotY: -0.22, targetLength: 6.2 },
        { x: -12, z: -108, rotY: 0.72, targetLength: 6.2 },
        { x: -94, z: 12, rotY: 1.5, targetLength: 6.2 },
      ],
      isSoftwareGl
    );
  }
  if (tent) {
    addInstancedModels(
      root,
      tent,
      [
        { x: 24, z: 150, rotY: -Math.PI * 0.5, targetHeight: 3.6 },
        { x: -18, z: 166, rotY: 0.25, targetHeight: 3.4 },
      ],
      isSoftwareGl,
      false
    );
  }

  // === 2. SECTOR B (BRAVO — Heavy Container Yard & Military Defense Turrets) ===
  const container = get('container');
  const turretCannon = get('turretCannon');
  const turretDouble = get('turretDouble');
  const hvacUnit = get('hvacUnit');
  const tacticalConsole = get('tacticalConsole');
  const hazardSign = get('hazardSign');
  if (container) {
    const spots: Array<[number, number, number]> = [
      [-12, -88, 0],
      [14, -84, Math.PI * 0.5],
      [6, -96, 0.08],
      [-2, -112, 0],
      [22, -96, 0],
      [34, -104, Math.PI * 0.5],
      [-38, -86, Math.PI * 0.5],
      [-94, 4, 0],
      [-108, 6, 0],
      [96, -16, Math.PI * 0.5],
      [118, -10, 0],
      // Flanking stacked container fortifications replacing old suburban houses
      [-52, -8, Math.PI * 0.5],
      [-52, -16, Math.PI * 0.5],
      [52, -12, -Math.PI * 0.5],
      [52, -20, -Math.PI * 0.5],
      [-54, 22, 0.15],
      [54, 22, -0.15],
    ];
    addInstancedModels(
      root,
      container,
      spots.map(([cx, cz, ry]) => ({ x: cx, z: cz, rotY: ry, targetLength: 6.6 })),
      isSoftwareGl
    );
  }

  // === 3. MILITARY DEFENSE TURRETS, HVAC BANKS, HAZARD SIGNS & COMMAND CONSOLES ===
  if (turretCannon) {
    addInstancedModels(
      root,
      turretCannon,
      [
        { x: -12.0, z: 6.5, y: getTerrainHeight(0, -12) + 9.55, rotY: 0.12, targetHeight: 2.6 },
        { x: 12.0, z: 6.5, y: getTerrainHeight(0, -12) + 9.55, rotY: -0.12, targetHeight: 2.6 },
        { x: 108, z: -18, y: getTerrainHeight(108, -18) + 9.8, rotY: -1.6, targetHeight: 2.8 },
        { x: -116, z: -86, y: getTerrainHeight(-116, -86) + 4.8, rotY: 0.4, targetHeight: 2.6 },
      ],
      isSoftwareGl,
      false
    );
  }
  if (turretDouble) {
    addInstancedModels(
      root,
      turretDouble,
      [
        { x: -24, z: 146, y: getTerrainHeight(-24, 146) + 4.8, rotY: Math.PI, targetHeight: 2.5 },
        { x: -24, z: -74, y: getTerrainHeight(-24, -74) + 5.6, rotY: 0, targetHeight: 2.6 },
      ],
      isSoftwareGl,
      false
    );
  }
  if (hvacUnit) {
    addInstancedModels(
      root,
      hvacUnit,
      ENTERABLE_BUILDINGS.map((b) => {
        const roofH = b.floorHeight + (b.secondFloor?.height ?? 0);
        return {
          x: b.x - (b.secondFloor ? b.secondFloor.w * 0.28 : b.w * 0.28),
          z: b.z + b.d * 0.26,
          y: getTerrainHeight(b.x, b.z) + roofH + 0.34,
          rotY: 0,
          targetHeight: 1.9,
        };
      }),
      isSoftwareGl,
      false
    );
  }
  if (tacticalConsole) {
    // Equip HQ & Operations interiors with real tactical radar/command consoles (culled with building interior!)
    for (const b of ENTERABLE_BUILDINGS.slice(1, 5)) {
      const parentG = interiorGroups?.get(b.id) ?? root;
      placeModel(parentG, tacticalConsole, {
        x: b.x + b.w * 0.26,
        z: b.z - b.d * 0.24,
        y: getTerrainHeight(b.x, b.z) + 0.14,
        rotY: -Math.PI * 0.25,
        targetHeight: 2.1,
      });
    }
  }
  if (hazardSign) {
    addInstancedModels(
      root,
      hazardSign,
      [
        { x: -3.6, z: 11.2, rotY: 0, targetLength: 2.4 },
        { x: 3.6, z: 11.2, rotY: 0, targetLength: 2.4 },
        { x: -12.6, z: -80, rotY: Math.PI * 0.5, targetLength: 2.8 },
      ],
      isSoftwareGl,
      false
    );
  }

  // === 4. SECTOR D (DELTA — Refinery & Fuel Silos at x = -116, z = -86) ===
  const silo = get('fuelSilo');
  const pipe1 = get('pipeStraight');
  const pipe2 = get('pipeThick');
  if (silo) {
    const silos: Array<[number, number, number]> = [
      [-136, -98, 9.5],
      [-136, -82, 8.8],
      [-136, -66, 9.2],
      [-94, -104, 7.8],
      [-94, -74, 8.2],
    ];
    addInstancedModels(
      root,
      silo,
      silos.map(([sx, sz, sh]) => ({ x: sx, z: sz, targetHeight: sh })),
      isSoftwareGl
    );
  }
  if (pipe1 && pipe2) {
    const p1Spots = [0, 2, 4].map((i) => ({ x: -128 + i * 6.4, z: -68, rotY: Math.PI * 0.5, targetLength: 6.8 }));
    const p2Spots = [1, 3, 5].map((i) => ({ x: -128 + i * 6.4, z: -68, rotY: Math.PI * 0.5, targetLength: 6.8 }));
    addInstancedModels(root, pipe1, p1Spots, isSoftwareGl, false);
    addInstancedModels(root, pipe2, p2Spots, isSoftwareGl, false);
  }

  // === 5. SECTOR E (ECHO — Comms Ridge & Radar Outpost at x = 112, z = -24) ===
  const ant1 = get('radarAntenna1');
  const ant2 = get('radarAntenna2');
  if (ant1) {
    addInstancedModels(
      root,
      ant1,
      [
        { x: 108, z: -26, targetHeight: 16 },
        { x: -24, z: 146, y: getTerrainHeight(-24, 146) + 4.5, targetHeight: 6.5 },
      ],
      isSoftwareGl,
      false
    );
  }
  if (ant2) {
    addInstancedModels(
      root,
      ant2,
      [
        { x: 124, z: -32, targetHeight: 12 },
        { x: -116, z: -86, y: getTerrainHeight(-116, -86) + 4.5, targetHeight: 6.0 },
      ],
      isSoftwareGl,
      false
    );
  }

  // === 6. GUARD TOWERS & TRENCH FORTIFICATIONS (Sectors A, B, D, E, F) ===
  if (guardTower) {
    const towerSpots: Array<[number, number, number]> = [
      [-16, 130, 0],
      [18, 130, 0],
      [-86, 10, Math.PI * 0.5],
      [-118, 36, 0.2],
      [96, -34, -0.4],
      [-104, -108, 0],
    ];
    addInstancedModels(
      root,
      guardTower,
      towerSpots.map(([tx, tz, ry]) => ({ x: tx, z: tz, rotY: ry, targetHeight: 9.2 })),
      isSoftwareGl
    );
  }
  if (trench) {
    const trenchSpots: Array<[number, number, number]> = [
      [0, 128, 0],
      [104, -36, 0.4],
      [96, -12, 1.3],
      [-92, 32, -0.25],
      [-100, -70, 0.1],
    ];
    addInstancedModels(
      root,
      trench,
      trenchSpots.map(([tx, tz, ry]) => ({ x: tx, z: tz, rotY: ry, targetLength: 6.0 })),
      isSoftwareGl,
      false
    );
  }

  // === 7. ROOM-CULLED POOLED INTERIOR PROPS (RAM DATA STORE -> OBJECT POOL) ===
  const cullingGraph = buildRoomCullingGraph(ENTERABLE_BUILDINGS, getTerrainHeight);
  const pooledPropsRoot = new THREE.Group();
  pooledPropsRoot.name = 'PooledRoomProps';
  root.add(pooledPropsRoot);

  // Reusable Object Pool keyed by asset type (zero runtime cloning after warm pool grows)
  const assetPool = new Map<string, THREE.Object3D[]>();
  const activePropMeshes = new Map<string, { asset: string; obj: THREE.Object3D }>();
  const activeRoomsPrev = new Set<string>();

  const acquirePropMesh = (assetType: string): THREE.Object3D | null => {
    let freeList = assetPool.get(assetType);
    if (!freeList) {
      freeList = [];
      assetPool.set(assetType, freeList);
    }
    if (freeList.length > 0) {
      return freeList.pop()!;
    }
    const proto = get(assetType);
    if (!proto) return null;
    const obj = SkeletonUtils.clone(proto);
    obj.visible = false;
    pooledPropsRoot.add(obj);
    return obj;
  };

  const releasePropMesh = (propId: string) => {
    const entry = activePropMeshes.get(propId);
    if (!entry) return;
    entry.obj.visible = false;
    let freeList = assetPool.get(entry.asset);
    if (!freeList) {
      freeList = [];
      assetPool.set(entry.asset, freeList);
    }
    freeList.push(entry.obj);
    activePropMeshes.delete(propId);
  };

  const applyCulling = (_activeBuildingInteriors: Set<string>, activeRoomIds: Set<string>) => {
    // Return props from rooms that just turned inactive back to the pool
    for (const prevRoomId of activeRoomsPrev) {
      if (activeRoomIds.has(prevRoomId)) continue;
      const list = cullingGraph.roomPropsMap.get(prevRoomId);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        releasePropMesh(list[i].id);
      }
    }

    // Activate pooled props for newly active rooms (respecting RAM state: damaged/destroyed!)
    for (const roomId of activeRoomIds) {
      const list = cullingGraph.roomPropsMap.get(roomId);
      if (!list) continue;
      for (let i = 0; i < list.length; i++) {
        const rec = list[i];
        if (rec.state === 'destroyed') {
          releasePropMesh(rec.id);
          continue;
        }
        const existing = activePropMeshes.get(rec.id);
        if (existing) {
          existing.obj.visible = true;
          continue;
        }
        const obj = acquirePropMesh(rec.type);
        if (!obj) continue;
        obj.position.set(rec.x, rec.y, rec.z);
        obj.rotation.set(0, rec.rotY, 0);
        const dmgScale = rec.state === 'damaged' ? 0.94 : 1.0;
        obj.scale.setScalar(rec.scale * dmgScale);
        obj.visible = true;
        activePropMeshes.set(rec.id, { asset: rec.type, obj });
      }
    }

    activeRoomsPrev.clear();
    for (const roomId of activeRoomIds) activeRoomsPrev.add(roomId);
  };

  const interiorController: RoomInteriorController = {
    graph: cullingGraph,
    applyCulling,
    getPropData: (id: string) => cullingGraph.propMap.get(id),
    dispose: () => {
      activePropMeshes.clear();
      assetPool.clear();
    },
  };

  // === 8. INSTANCED HIGH-FPS REPEATED `.glb` PROPS (60 FPS locked!) ===
  const rand = seededRand(7741);

  const sandbags = get('sandbags');
  if (sandbags) {
    const sbTransforms: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [
      { x: -12, y: getTerrainHeight(-12, 134), z: 134, rotY: 0, scale: 1.4 },
      { x: 12, y: getTerrainHeight(12, 134), z: 134, rotY: 0, scale: 1.4 },
      { x: -8, y: getTerrainHeight(-8, 158), z: 158, rotY: 0.3, scale: 1.4 },
      { x: 8, y: getTerrainHeight(8, -76), z: -76, rotY: 0, scale: 1.35 },
      { x: -18, y: getTerrainHeight(-18, -94), z: -94, rotY: Math.PI * 0.5, scale: 1.35 },
      { x: -86, y: getTerrainHeight(-86, 22), z: 22, rotY: Math.PI * 0.5, scale: 1.4 },
      { x: -112, y: getTerrainHeight(-112, 18), z: 18, rotY: 0.2, scale: 1.4 },
      { x: 102, y: getTerrainHeight(102, -20), z: -20, rotY: 0.9, scale: 1.4 },
      { x: 118, y: getTerrainHeight(118, -32), z: -32, rotY: -0.6, scale: 1.4 },
    ];
    addInstancedFromProto(root, sandbags, sbTransforms, isSoftwareGl, false);
  }

  if (fenceFort) {
    const fenceT: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
    for (let i = -3; i <= 3; i++) {
      if (Math.abs(i) < 1) continue;
      fenceT.push({ x: -102 + i * 4.2, y: getTerrainHeight(-102 + i * 4.2, 34), z: 34, rotY: 0, scale: 1.35 });
      fenceT.push({ x: i * 4.4, y: getTerrainHeight(i * 4.4, 168), z: 168, rotY: 0, scale: 1.35 });
    }
    addInstancedFromProto(root, fenceFort, fenceT, isSoftwareGl, false);
  }

  const crateProto = get('crate');
  if (crateProto) {
    const crateT: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
    for (const s of WARFARE_SECTORS) {
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + rand() * 0.4;
        const r = 9 + rand() * 6;
        const cx = s.x + Math.cos(ang) * r;
        const cz = s.z + Math.sin(ang) * r;
        if (isOnRoad(cx, cz)) continue;
        if (Math.abs(cx) <= 29 && Math.abs(cz + 12) <= 23) continue;
        crateT.push({ x: cx, y: getTerrainHeight(cx, cz), z: cz, rotY: rand() * Math.PI, scale: 0.95 + rand() * 0.55 });
      }
    }
    addInstancedFromProto(root, crateProto, crateT, isSoftwareGl, false);
  }

  const barrelProto = get('barrel');
  if (barrelProto) {
    const barrelT: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
    for (const s of WARFARE_SECTORS) {
      for (let i = 0; i < 5; i++) {
        const cx = s.x + (rand() - 0.5) * 28;
        const cz = s.z + (rand() - 0.5) * 28;
        if (isOnRoad(cx, cz)) continue;
        if (Math.abs(cx) <= 29 && Math.abs(cz + 12) <= 23) continue;
        barrelT.push({ x: cx, y: getTerrainHeight(cx, cz), z: cz, rotY: rand() * Math.PI, scale: 0.9 + rand() * 0.3 });
      }
    }
    addInstancedFromProto(root, barrelProto, barrelT, isSoftwareGl, false);
  }

  const lightProto = get('streetlight');
  if (lightProto) {
    const ltT: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
    for (let z = -195; z <= 195; z += 36) {
      if (Math.abs(z + 12) <= 23) continue;
      ltT.push({ x: -10.8, y: getTerrainHeight(-10.8, z), z, rotY: Math.PI * 0.5, scale: 1.5 });
      ltT.push({ x: 10.8, y: getTerrainHeight(10.8, z), z, rotY: -Math.PI * 0.5, scale: 1.5 });
    }
    addInstancedFromProto(root, lightProto, ltT, isSoftwareGl, false);
  }

  // 6 distinct ready-made GLB tree species (pines + Mediterranean broadleaf) replacing all primitive cones!
  const treeKeys: Array<{ key: string; count: number; minH: number; maxH: number }> = [
    { key: 'pineTree', count: 55, minH: 9.2, maxH: 13.8 },
    { key: 'pineTree2', count: 50, minH: 8.6, maxH: 13.0 },
    { key: 'pineTree3', count: 45, minH: 8.2, maxH: 12.6 },
    { key: 'commonTree1', count: 38, minH: 6.8, maxH: 10.6 },
    { key: 'commonTree2', count: 36, minH: 6.4, maxH: 10.0 },
    { key: 'commonTree3', count: 32, minH: 6.2, maxH: 9.8 },
  ];
  const tuneNatureMaterial = (proto: THREE.Group, isBush: boolean): void => {
    const foliageHex = isBush ? 0x6f7454 : 0x646e52;
    const barkHex = 0x5c4c3c;
    proto.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (!std || !std.color) continue;
        const nameLower = (std.name || '').toLowerCase();
        if (nameLower.includes('wood') || nameLower.includes('bark') || nameLower.includes('trunk')) {
          std.color.setHex(barkHex);
        } else {
          std.color.multiply(new THREE.Color(foliageHex));
        }
        std.roughness = isBush ? 0.96 : 0.93;
        std.metalness = 0.0;
        if ('envMapIntensity' in std) std.envMapIntensity = 0.22;
      }
    });
  };
  const isClearOfAllStructures = (x: number, z: number, pad: number): boolean => {
    for (const b of ENTERABLE_BUILDINGS) {
      if (Math.abs(x - b.x) < b.w * 0.5 + pad && Math.abs(z - b.z) < b.d * 0.5 + pad) return false;
    }
    for (const col of ARENA_COLLIDERS) {
      const isLarge =
        col.kind === 'building' || col.kind === 'warehouse' || col.kind === 'watchtower' || col.kind === 'bunker';
      const cPad = isLarge ? pad : Math.max(2.0, pad * 0.45);
      if (Math.abs(x - col.x) < col.w * 0.5 + cPad && Math.abs(z - col.z) < col.d * 0.5 + cPad) return false;
    }
    return true;
  };
  const placedTreeCoords: Array<[number, number]> = [];
  for (const spec of treeKeys) {
    const proto = get(spec.key);
    if (!proto) continue;
    tuneNatureMaterial(proto, false);
    const placements: Array<{ x: number; y: number; z: number; rotY: number; targetHeight: number }> = [];
    for (let tries = 0; tries < 650 && placements.length < spec.count; tries++) {
      const x = (rand() * 2 - 1) * 255;
      const z = (rand() * 2 - 1) * 255;
      if (isOnRoad(x, z)) continue;
      if (Math.abs(x) < 28 && Math.abs(z) < 48) continue;
      if (WARFARE_SECTORS.some((s) => Math.hypot(x - s.x, z - s.z) < s.radius + 7)) continue;
      if (!isClearOfAllStructures(x, z, 7.2)) continue;
      if (getTerrainNormal(x, z).ny < 0.78) continue;
      let tooClose = false;
      for (let j = 0; j < placedTreeCoords.length; j++) {
        const dx = x - placedTreeCoords[j][0];
        const dz = z - placedTreeCoords[j][1];
        if (dx * dx + dz * dz < 28) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      placedTreeCoords.push([x, z]);
      const h = spec.minH + rand() * (spec.maxH - spec.minH);
      placements.push({ x, y: getTerrainHeight(x, z) - 0.22, z, rotY: rand() * Math.PI * 2, targetHeight: h });
    }
    addInstancedModels(root, proto, placements, isSoftwareGl, false);
  }

  // Real GLB scrub bushes replacing all primitive icosahedrons!
  const bushKeys = ['bush1', 'bush2'] as const;
  for (const bKey of bushKeys) {
    const bushProto = get(bKey);
    if (!bushProto) continue;
    tuneNatureMaterial(bushProto, true);
    const placements: Array<{ x: number; y: number; z: number; rotY: number; targetHeight: number }> = [];
    for (let tries = 0; tries < 560 && placements.length < 85; tries++) {
      const x = (rand() * 2 - 1) * 238;
      const z = (rand() * 2 - 1) * 238;
      if (isOnRoad(x, z)) continue;
      if (Math.abs(x) < 26 && Math.abs(z) < 44) continue;
      if (!isClearOfAllStructures(x, z, 3.8)) continue;
      if (getTerrainNormal(x, z).ny < 0.74) continue;
      placements.push({
        x,
        y: getTerrainHeight(x, z) - 0.12,
        z,
        rotY: rand() * Math.PI * 2,
        targetHeight: 0.95 + rand() * 0.95,
      });
    }
    addInstancedModels(root, bushProto, placements, isSoftwareGl, false);
  }

  const rockProto = get('rock');
  if (rockProto) {
    const rockT: Array<{ x: number; y: number; z: number; rotY: number; scale: number }> = [];
    for (let tries = 0; tries < 600 && rockT.length < 110; tries++) {
      const x = (rand() * 2 - 1) * 245;
      const z = (rand() * 2 - 1) * 245;
      if (isOnRoad(x, z)) continue;
      if (WARFARE_SECTORS.some((s) => Math.hypot(x - s.x, z - s.z) < s.radius + 5)) continue;
      rockT.push({ x, y: getTerrainHeight(x, z), z, rotY: rand() * Math.PI * 2, scale: 0.9 + rand() * 2.2 });
    }
    addInstancedFromProto(root, rockProto, rockT, isSoftwareGl, false);
  }

  return { root, interiorController };
}
