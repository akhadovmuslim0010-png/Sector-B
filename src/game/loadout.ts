import type { WeaponId, WeaponSpec } from './types';

export type AttachmentSlot =
  | 'optic'
  | 'muzzle'
  | 'barrel'
  | 'underbarrel'
  | 'rail'
  | 'mag'
  | 'stock';

export type CamoId =
  | 'standard'
  | 'amber_tac'
  | 'desert_tan'
  | 'woodland'
  | 'urban_digi'
  | 'arctic'
  | 'crimson_ops'
  | 'gold_spec';

export interface WeaponLoadout {
  optic: string;
  muzzle: string;
  barrel: string;
  underbarrel: string;
  rail: string;
  mag: string;
  stock: string;
  camo: CamoId;
}

export type AllLoadouts = Record<WeaponId, WeaponLoadout>;

export interface StatModifiers {
  damageMul?: number;
  rangeMul?: number;
  hipSpreadMul?: number;
  adsSpreadMul?: number;
  moveSpreadMul?: number;
  recoilPitchMul?: number;
  recoilYawMul?: number;
  recoilKickMul?: number;
  recoilRecoverMul?: number;
  reloadTimeMul?: number;
  magSizeAdd?: number;
  reserveAdd?: number;
  rpmMul?: number;
  adsFovAdd?: number;
  adsFovOverride?: number;
  soundScale?: number;
  flashScale?: number;
  suppressed?: boolean;
  hasLaser?: boolean;
  bayonetDamage?: number;
  meleeReach?: number;
  mobilityDelta?: number; // -25 to +25 display index adjustment
}

export interface AttachmentDef {
  id: string;
  slot: AttachmentSlot;
  name: string;
  shortNote: string;
  mods: StatModifiers;
}

export interface CamoDef {
  id: CamoId;
  name: string;
  note: string;
  previewPrimary: string;
  previewSecondary: string;
  previewAccent: string;
}

export interface EffectiveWeaponSpec extends WeaponSpec {
  opticId: string;
  muzzleId: string;
  barrelId: string;
  underbarrelId: string;
  railId: string;
  magId: string;
  stockId: string;
  camoId: CamoId;
  suppressed: boolean;
  soundScale: number;
  flashScale: number;
  hasLaser: boolean;
  bayonetDamage: number;
  meleeReach: number;
  mobilityScore: number;
}

export interface StatBarItem {
  key: 'damage' | 'range' | 'accuracy' | 'recoil' | 'mobility' | 'reload' | 'stealth';
  label: string;
  base: number; // 0..100
  value: number; // 0..100
  delta: number; // value - base
  rawValueText: string;
}

export const SLOT_LABELS: Record<AttachmentSlot, string> = {
  optic: 'NİŞANGAH',
  muzzle: 'AĞIZLIQ',
  barrel: 'LÜLƏ',
  underbarrel: 'TUTACAQ',
  rail: 'YAN REY',
  mag: 'DARAQ',
  stock: 'QUNDAQ',
};

export const CAMO_OPTIONS: CamoDef[] = [
  {
    id: 'standard',
    name: 'Standart Qara',
    note: 'Zavod mat anodlaşdırılmış örtük',
    previewPrimary: '#242930',
    previewSecondary: '#3b424c',
    previewAccent: '#6b7280',
  },
  {
    id: 'amber_tac',
    name: 'Kəhrəba Taktiki',
    note: 'Ağ korpus · narıncı əməliyyat xətləri',
    previewPrimary: '#e4e7ec',
    previewSecondary: '#f97316',
    previewAccent: '#1f2937',
  },
  {
    id: 'desert_tan',
    name: 'Səhra Tan',
    note: 'Qum-çöl mat kamuflyaj örtüyü',
    previewPrimary: '#c2a67a',
    previewSecondary: '#8c704d',
    previewAccent: '#4a3d2b',
  },
  {
    id: 'woodland',
    name: 'Meşə',
    note: 'Klassik zeytun-qəhvəyi naxış',
    previewPrimary: '#4b5d3f',
    previewSecondary: '#2d3b26',
    previewAccent: '#6e5239',
  },
  {
    id: 'urban_digi',
    name: 'Şəhər Rəqəmsal',
    note: 'Boz-qara piksel döyüş naxışı',
    previewPrimary: '#525965',
    previewSecondary: '#2a3038',
    previewAccent: '#94a3b8',
  },
  {
    id: 'arctic',
    name: 'Arktika Ağ',
    note: 'Qarlı əməliyyat ağ-buz örtüyü',
    previewPrimary: '#e2e8f0',
    previewSecondary: '#94a3b8',
    previewAccent: '#334155',
  },
  {
    id: 'crimson_ops',
    name: 'Qırmızı Əməliyyat',
    note: 'Tünd qrafit · tünd qırmızı zolaqlar',
    previewPrimary: '#222328',
    previewSecondary: '#b91c1c',
    previewAccent: '#ef4444',
  },
  {
    id: 'gold_spec',
    name: 'Qızılı Xüsusi',
    note: 'Fırçalanmış qızıl-obsidian örtük',
    previewPrimary: '#c8a246',
    previewSecondary: '#1c1f24',
    previewAccent: '#f5d07a',
  },
];

export const WEAPON_SLOTS: Record<WeaponId, AttachmentSlot[]> = {
  m4a1x: ['optic', 'muzzle', 'barrel', 'underbarrel', 'rail', 'mag', 'stock'],
  m870: ['optic', 'muzzle', 'barrel', 'underbarrel', 'rail', 'mag'],
  g18: ['optic', 'muzzle', 'barrel', 'underbarrel', 'mag'],
};

export const ATTACHMENTS_BY_WEAPON: Record<
  WeaponId,
  Partial<Record<AttachmentSlot, AttachmentDef[]>>
> = {
  m4a1x: {
    optic: [
      {
        id: 'none',
        slot: 'optic',
        name: 'Dəmir Nişangah',
        shortNote: 'Optik çıxarılıb · açıq mənzərə',
        mods: { adsFovOverride: 56, mobilityDelta: 6, adsSpreadMul: 1.38 },
      },
      {
        id: 'holo',
        slot: 'optic',
        name: 'EOTech Holoqrafik',
        shortNote: 'Sürətli CQB hədəf alma',
        mods: { adsFovOverride: 44, adsSpreadMul: 0.96 },
      },
      {
        id: 'reddot',
        slot: 'optic',
        name: 'Aimpoint Red-Dot',
        shortNote: 'Yüngül 2-MOA qırmızı nöqtə',
        mods: { adsFovOverride: 48, mobilityDelta: 4, adsSpreadMul: 0.9, moveSpreadMul: 0.92 },
      },
      {
        id: 'acog',
        slot: 'optic',
        name: 'ACOG 4x Optik',
        shortNote: 'Uzaq məsafə zoom · dəqiq nişan',
        mods: { adsFovOverride: 28, adsSpreadMul: 0.62, rangeMul: 1.08, mobilityDelta: -7 },
      },
    ],
    muzzle: [
      {
        id: 'none',
        slot: 'muzzle',
        name: 'Standart Ağızlıq',
        shortNote: 'Zavod quş-qəfəs ucluğu',
        mods: {},
      },
      {
        id: 'suppressor',
        slot: 'muzzle',
        name: 'SOCOM Səssizləşdirici',
        shortNote: 'Səs və alovu kəskin azaldır',
        mods: {
          suppressed: true,
          soundScale: 0.42,
          flashScale: 0.18,
          recoilPitchMul: 0.9,
          recoilYawMul: 0.88,
          rangeMul: 1.1,
          damageMul: 0.95,
          mobilityDelta: -5,
        },
      },
      {
        id: 'brake',
        slot: 'muzzle',
        name: 'Ağızlıq Əyləci',
        shortNote: 'Şaquli təpməni güclü azaldır',
        mods: {
          recoilPitchMul: 0.72,
          recoilYawMul: 0.82,
          recoilKickMul: 0.84,
          soundScale: 1.14,
          flashScale: 1.25,
        },
      },
      {
        id: 'flashhider',
        slot: 'muzzle',
        name: 'Alov Gizlədici',
        shortNote: 'Atəş parıltısını gizlədir',
        mods: {
          flashScale: 0.28,
          recoilYawMul: 0.92,
          soundScale: 0.94,
        },
      },
      {
        id: 'bayonet',
        slot: 'muzzle',
        name: 'M9 Süngü',
        shortNote: '[F] yaxın döyüş · 95 zərər',
        mods: {
          bayonetDamage: 95,
          meleeReach: 2.9,
          recoilPitchMul: 0.96,
          mobilityDelta: -3,
        },
      },
    ],
    barrel: [
      {
        id: 'standard',
        slot: 'barrel',
        name: '14.5" Standart Lülə',
        shortNote: 'Balanslı məsafə və çeviklik',
        mods: {},
      },
      {
        id: 'long',
        slot: 'barrel',
        name: '18" Dəqiq Lülə',
        shortNote: 'Yüksək zərər və uzun məsafə',
        mods: {
          damageMul: 1.12,
          rangeMul: 1.24,
          adsSpreadMul: 0.8,
          recoilPitchMul: 0.92,
          mobilityDelta: -9,
          reloadTimeMul: 1.04,
        },
      },
      {
        id: 'short',
        slot: 'barrel',
        name: '10.5" CQB Lülə',
        shortNote: 'Çevik hərəkət · yaxın döyüş',
        mods: {
          damageMul: 0.94,
          rangeMul: 0.82,
          moveSpreadMul: 0.78,
          hipSpreadMul: 0.85,
          mobilityDelta: 11,
          reloadTimeMul: 0.93,
          recoilPitchMul: 1.09,
        },
      },
    ],
    underbarrel: [
      {
        id: 'none',
        slot: 'underbarrel',
        name: 'Tutacaqsız',
        shortNote: 'Boş alt rey',
        mods: { mobilityDelta: 3 },
      },
      {
        id: 'vertical_grip',
        slot: 'underbarrel',
        name: 'Şaquli Tutacaq',
        shortNote: 'Sabit şaquli təpmə nəzarəti',
        mods: { recoilPitchMul: 0.78, recoilKickMul: 0.82, hipSpreadMul: 0.88, mobilityDelta: -2 },
      },
      {
        id: 'angled_grip',
        slot: 'underbarrel',
        name: 'Əyri Tutacaq',
        shortNote: 'Hərəkətdə yüksək dəqiqlik',
        mods: { moveSpreadMul: 0.74, recoilYawMul: 0.84, mobilityDelta: 4 },
      },
    ],
    rail: [
      {
        id: 'none',
        slot: 'rail',
        name: 'Boş Rey',
        shortNote: 'Lazersiz konfiqurasiya',
        mods: {},
      },
      {
        id: 'peq',
        slot: 'rail',
        name: 'PEQ-15 Lazer Modulu',
        shortNote: 'Bel atəşi dəqiqliyini kəskin artırır',
        mods: { hasLaser: true, hipSpreadMul: 0.66, moveSpreadMul: 0.84 },
      },
    ],
    mag: [
      {
        id: 'standard',
        slot: 'mag',
        name: '30 Gülləli Daraq',
        shortNote: 'Standart STANAG 5.56',
        mods: {},
      },
      {
        id: 'extended',
        slot: 'mag',
        name: '45 Gülləli Uzadılmış',
        shortNote: 'Döyüşdə +50% sursat həcmi',
        mods: { magSizeAdd: 15, reserveAdd: 30, reloadTimeMul: 1.18, mobilityDelta: -5 },
      },
      {
        id: 'fastmag',
        slot: 'mag',
        name: '25 Sürətli Daraq',
        shortNote: 'Daha sürətli dəyişmə',
        mods: { magSizeAdd: -5, reloadTimeMul: 0.72, mobilityDelta: 4 },
      },
    ],
    stock: [
      {
        id: 'standard',
        slot: 'stock',
        name: 'Standart Qundaq',
        shortNote: 'Teleskopik döyüş qundağı',
        mods: {},
      },
      {
        id: 'heavy',
        slot: 'stock',
        name: 'Ağır Dəstək Qundağı',
        shortNote: 'Maksimum təpmə stabilliyi',
        mods: { recoilPitchMul: 0.86, recoilYawMul: 0.82, recoilRecoverMul: 1.18, mobilityDelta: -6 },
      },
      {
        id: 'cqb',
        slot: 'stock',
        name: 'Yüngül CQB Qundağı',
        shortNote: 'Sürətli nişan və hərəkət',
        mods: { mobilityDelta: 9, reloadTimeMul: 0.94, recoilPitchMul: 1.07 },
      },
    ],
  },
  m870: {
    optic: [
      {
        id: 'none',
        slot: 'optic',
        name: 'Dəmir Nişangah',
        shortNote: 'Klassik muncuqlu nişangah',
        mods: { adsFovOverride: 56, mobilityDelta: 4 },
      },
      {
        id: 'holo',
        slot: 'optic',
        name: 'EOTech Holoqrafik',
        shortNote: 'Geniş qısa məsafə görünüşü',
        mods: { adsFovOverride: 48, adsSpreadMul: 0.9, mobilityDelta: -2 },
      },
      {
        id: 'reddot',
        slot: 'optic',
        name: 'Kompakt Red-Dot',
        shortNote: 'Dəqiq mərkəzi nöqtə',
        mods: { adsFovOverride: 50, adsSpreadMul: 0.84, mobilityDelta: 1 },
      },
    ],
    muzzle: [
      {
        id: 'none',
        slot: 'muzzle',
        name: 'Standart Lülə Ucu',
        shortNote: 'Açıq silindr yayılması',
        mods: {},
      },
      {
        id: 'suppressor',
        slot: 'muzzle',
        name: '12GA Səssizləşdirici',
        shortNote: 'Səsi və alovu azaldır',
        mods: {
          suppressed: true,
          soundScale: 0.48,
          flashScale: 0.22,
          adsSpreadMul: 0.86,
          recoilPitchMul: 0.88,
          mobilityDelta: -5,
        },
      },
      {
        id: 'choke',
        slot: 'muzzle',
        name: 'Daraldan Şok',
        shortNote: 'Saçmanı sıxlaşdırır · uzaq zərər',
        mods: { adsSpreadMul: 0.72, hipSpreadMul: 0.8, rangeMul: 1.28, damageMul: 1.06 },
      },
      {
        id: 'bayonet',
        slot: 'muzzle',
        name: 'Taktiki Süngü',
        shortNote: '[F] yaxın döyüş · 100 zərər',
        mods: { bayonetDamage: 100, meleeReach: 3.0, mobilityDelta: -3 },
      },
    ],
    barrel: [
      {
        id: 'standard',
        slot: 'barrel',
        name: 'Standart 20" Lülə',
        shortNote: 'Daimi saçma balansı',
        mods: {},
      },
      {
        id: 'breacher',
        slot: 'barrel',
        name: 'Qısa Qapı Lüləsi',
        shortNote: 'Daha sürətli pompa və çeviklik',
        mods: {
          rpmMul: 1.18,
          reloadTimeMul: 0.86,
          mobilityDelta: 10,
          rangeMul: 0.84,
          hipSpreadMul: 1.12,
        },
      },
    ],
    underbarrel: [
      {
        id: 'none',
        slot: 'underbarrel',
        name: 'Taxta Qundaq Tutacağı',
        shortNote: 'Standart klassik tutuş',
        mods: {},
      },
      {
        id: 'vertical_grip',
        slot: 'underbarrel',
        name: 'Şaquli Tutacaq',
        shortNote: 'Pompa təpməsini stabilləşdirir',
        mods: { recoilPitchMul: 0.76, recoilKickMul: 0.82, mobilityDelta: -2 },
      },
    ],
    rail: [
      {
        id: 'none',
        slot: 'rail',
        name: 'Boş Rey',
        shortNote: 'Lazersiz',
        mods: {},
      },
      {
        id: 'peq',
        slot: 'rail',
        name: 'PEQ-15 Lazer Modulu',
        shortNote: 'Yaxın döyüşdə dəqiq fokus',
        mods: { hasLaser: true, hipSpreadMul: 0.74 },
      },
    ],
    mag: [
      {
        id: 'standard',
        slot: 'mag',
        name: '8 Patronlu Boru',
        shortNote: 'Standart 12-kalibr tutum',
        mods: {},
      },
      {
        id: 'extended',
        slot: 'mag',
        name: '10 Patronlu Boru',
        shortNote: '+2 əlavə patron',
        mods: { magSizeAdd: 2, reserveAdd: 8, reloadTimeMul: 1.14, mobilityDelta: -4 },
      },
    ],
  },
  g18: {
    optic: [
      {
        id: 'none',
        slot: 'optic',
        name: 'Tritium Nişangah',
        shortNote: 'İşıqlı zavod tapança nişangahı',
        mods: { adsFovOverride: 56, mobilityDelta: 3 },
      },
      {
        id: 'reddot',
        slot: 'optic',
        name: 'Mini Red-Dot',
        shortNote: 'Sürətli 9mm avtomat nişanı',
        mods: { adsFovOverride: 49, adsSpreadMul: 0.72, moveSpreadMul: 0.86 },
      },
    ],
    muzzle: [
      {
        id: 'none',
        slot: 'muzzle',
        name: 'Standart Ağızlıq',
        shortNote: 'Kompakt çıxış',
        mods: {},
      },
      {
        id: 'suppressor',
        slot: 'muzzle',
        name: '9mm Səssizləşdirici',
        shortNote: 'Gizli əməliyyat səssiz atəş',
        mods: {
          suppressed: true,
          soundScale: 0.36,
          flashScale: 0.16,
          recoilPitchMul: 0.88,
          rangeMul: 1.08,
          damageMul: 0.96,
          mobilityDelta: -3,
        },
      },
      {
        id: 'compensator',
        slot: 'muzzle',
        name: 'Kompensator',
        shortNote: 'Avtomat atəşdə şaquli nəzarət',
        mods: { recoilPitchMul: 0.76, recoilYawMul: 0.8, soundScale: 1.12, flashScale: 1.2 },
      },
    ],
    barrel: [
      {
        id: 'standard',
        slot: 'barrel',
        name: 'Standart Lülə',
        shortNote: 'Kompakt 9x19mm lülə',
        mods: {},
      },
      {
        id: 'threaded',
        slot: 'barrel',
        name: 'Uzadılmış Lülə',
        shortNote: 'Daha yüksək mənzil və sürət',
        mods: { damageMul: 1.09, rangeMul: 1.2, adsSpreadMul: 0.84, mobilityDelta: -2 },
      },
    ],
    underbarrel: [
      {
        id: 'none',
        slot: 'underbarrel',
        name: 'Boş Rey',
        shortNote: 'Standart çərçivə',
        mods: {},
      },
      {
        id: 'laser',
        slot: 'underbarrel',
        name: 'Kompakt Lazer',
        shortNote: 'Hərəkətdə dəqiq bel atəşi',
        mods: { hasLaser: true, hipSpreadMul: 0.68, moveSpreadMul: 0.82 },
      },
    ],
    mag: [
      {
        id: 'standard',
        slot: 'mag',
        name: '20 Gülləli Daraq',
        shortNote: 'Standart Glock darağı',
        mods: {},
      },
      {
        id: 'extended',
        slot: 'mag',
        name: '33 Gülləli Uzadılmış',
        shortNote: 'Yüksək avtomat atəş həcmi',
        mods: { magSizeAdd: 13, reserveAdd: 26, reloadTimeMul: 1.16, mobilityDelta: -4 },
      },
    ],
  },
};

export const DEFAULT_LOADOUTS: AllLoadouts = {
  m4a1x: {
    optic: 'holo',
    muzzle: 'none',
    barrel: 'standard',
    underbarrel: 'vertical_grip',
    rail: 'peq',
    mag: 'standard',
    stock: 'standard',
    camo: 'standard',
  },
  m870: {
    optic: 'none',
    muzzle: 'none',
    barrel: 'standard',
    underbarrel: 'none',
    rail: 'none',
    mag: 'standard',
    stock: 'standard',
    camo: 'standard',
  },
  g18: {
    optic: 'none',
    muzzle: 'none',
    barrel: 'standard',
    underbarrel: 'none',
    rail: 'none',
    mag: 'standard',
    stock: 'standard',
    camo: 'standard',
  },
};

export const LOADOUT_STORAGE_KEY = 'sektor_b_loadouts_v1';

export function getSlotOptions(weaponId: WeaponId, slot: AttachmentSlot): AttachmentDef[] {
  return ATTACHMENTS_BY_WEAPON[weaponId][slot] ?? [];
}

export function getSelectedAttachment(
  weaponId: WeaponId,
  slot: AttachmentSlot,
  loadout: WeaponLoadout
): AttachmentDef | null {
  const opts = getSlotOptions(weaponId, slot);
  if (opts.length === 0) return null;
  const chosenId = loadout[slot];
  return opts.find((o) => o.id === chosenId) ?? opts[0];
}

export function sanitizeWeaponLoadout(
  weaponId: WeaponId,
  candidate: Partial<WeaponLoadout> | undefined | null
): WeaponLoadout {
  const fallback = DEFAULT_LOADOUTS[weaponId];
  const validCamo = CAMO_OPTIONS.some((c) => c.id === candidate?.camo)
    ? (candidate!.camo as CamoId)
    : fallback.camo;

  const pick = (slot: AttachmentSlot): string => {
    const opts = getSlotOptions(weaponId, slot);
    if (opts.length === 0) return 'none';
    const raw = candidate?.[slot];
    if (typeof raw === 'string' && opts.some((o) => o.id === raw)) return raw;
    return fallback[slot];
  };

  return {
    optic: pick('optic'),
    muzzle: pick('muzzle'),
    barrel: pick('barrel'),
    underbarrel: pick('underbarrel'),
    rail: pick('rail'),
    mag: pick('mag'),
    stock: pick('stock'),
    camo: validCamo,
  };
}

export function sanitizeAllLoadouts(raw: unknown): AllLoadouts {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, Partial<WeaponLoadout>>) : {};
  return {
    m4a1x: sanitizeWeaponLoadout('m4a1x', obj.m4a1x),
    m870: sanitizeWeaponLoadout('m870', obj.m870),
    g18: sanitizeWeaponLoadout('g18', obj.g18),
  };
}

export function cloneLoadouts(src: AllLoadouts): AllLoadouts {
  return {
    m4a1x: { ...src.m4a1x },
    m870: { ...src.m870 },
    g18: { ...src.g18 },
  };
}

export function stripWeaponAttachments(weaponId: WeaponId, keepCamo: CamoId = 'standard'): WeaponLoadout {
  const firstOrNone = (slot: AttachmentSlot): string => {
    const opts = getSlotOptions(weaponId, slot);
    if (opts.length === 0) return 'none';
    return opts[0].id;
  };
  return {
    optic: firstOrNone('optic'),
    muzzle: firstOrNone('muzzle'),
    barrel: firstOrNone('barrel'),
    underbarrel: firstOrNone('underbarrel'),
    rail: firstOrNone('rail'),
    mag: firstOrNone('mag'),
    stock: firstOrNone('stock'),
    camo: keepCamo,
  };
}

export function loadSavedLoadouts(): AllLoadouts {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return cloneLoadouts(DEFAULT_LOADOUTS);
    const raw = window.localStorage.getItem(LOADOUT_STORAGE_KEY);
    if (!raw) return cloneLoadouts(DEFAULT_LOADOUTS);
    return sanitizeAllLoadouts(JSON.parse(raw));
  } catch {
    return cloneLoadouts(DEFAULT_LOADOUTS);
  }
}

export function saveLoadouts(loadouts: AllLoadouts): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LOADOUT_STORAGE_KEY, JSON.stringify(sanitizeAllLoadouts(loadouts)));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

/**
 * Compute gameplay-effective WeaponSpec incorporating every equipped attachment.
 */
export function computeEffectiveWeaponSpec(
  baseSpec: WeaponSpec,
  rawLoadout: WeaponLoadout
): EffectiveWeaponSpec {
  const loadout = sanitizeWeaponLoadout(baseSpec.id, rawLoadout);
  let damageMul = 1;
  let rangeMul = 1;
  let hipSpreadMul = 1;
  let adsSpreadMul = 1;
  let moveSpreadMul = 1;
  let recoilPitchMul = 1;
  let recoilYawMul = 1;
  let recoilKickMul = 1;
  let recoilRecoverMul = 1;
  let reloadTimeMul = 1;
  let magSizeAdd = 0;
  let reserveAdd = 0;
  let rpmMul = 1;
  let adsFov = baseSpec.adsFov;
  let soundScale = 1;
  let flashScale = 1;
  let suppressed = false;
  let hasLaser = false;
  let bayonetDamage = 42;
  let meleeReach = 1.9;
  let mobilityDelta = 0;

  for (const slot of WEAPON_SLOTS[baseSpec.id]) {
    const def = getSelectedAttachment(baseSpec.id, slot, loadout);
    if (!def) continue;
    const m = def.mods;
    if (m.damageMul !== undefined) damageMul *= m.damageMul;
    if (m.rangeMul !== undefined) rangeMul *= m.rangeMul;
    if (m.hipSpreadMul !== undefined) hipSpreadMul *= m.hipSpreadMul;
    if (m.adsSpreadMul !== undefined) adsSpreadMul *= m.adsSpreadMul;
    if (m.moveSpreadMul !== undefined) moveSpreadMul *= m.moveSpreadMul;
    if (m.recoilPitchMul !== undefined) recoilPitchMul *= m.recoilPitchMul;
    if (m.recoilYawMul !== undefined) recoilYawMul *= m.recoilYawMul;
    if (m.recoilKickMul !== undefined) recoilKickMul *= m.recoilKickMul;
    if (m.recoilRecoverMul !== undefined) recoilRecoverMul *= m.recoilRecoverMul;
    if (m.reloadTimeMul !== undefined) reloadTimeMul *= m.reloadTimeMul;
    if (m.magSizeAdd !== undefined) magSizeAdd += m.magSizeAdd;
    if (m.reserveAdd !== undefined) reserveAdd += m.reserveAdd;
    if (m.rpmMul !== undefined) rpmMul *= m.rpmMul;
    if (m.adsFovOverride !== undefined) adsFov = m.adsFovOverride;
    if (m.adsFovAdd !== undefined) adsFov += m.adsFovAdd;
    if (m.soundScale !== undefined) soundScale *= m.soundScale;
    if (m.flashScale !== undefined) flashScale *= m.flashScale;
    if (m.suppressed) suppressed = true;
    if (m.hasLaser) hasLaser = true;
    if (m.bayonetDamage !== undefined) bayonetDamage = Math.max(bayonetDamage, m.bayonetDamage);
    if (m.meleeReach !== undefined) meleeReach = Math.max(meleeReach, m.meleeReach);
    if (m.mobilityDelta !== undefined) mobilityDelta += m.mobilityDelta;
  }

  const baseMobility = baseSpec.id === 'g18' ? 88 : baseSpec.id === 'm4a1x' ? 66 : 58;
  const mobilityScore = Math.max(25, Math.min(100, Math.round(baseMobility + mobilityDelta)));

  return {
    ...baseSpec,
    damage: Math.max(1, Math.round(baseSpec.damage * damageMul)),
    range: Math.max(10, Math.round(baseSpec.range * rangeMul)),
    rpm: Math.max(40, Math.round(baseSpec.rpm * rpmMul)),
    magSize: Math.max(4, baseSpec.magSize + magSizeAdd),
    reserveStart: Math.max(baseSpec.magSize, baseSpec.reserveStart + reserveAdd),
    reloadTime: Math.max(0.7, Number((baseSpec.reloadTime * reloadTimeMul).toFixed(2))),
    hipSpread: Number((baseSpec.hipSpread * hipSpreadMul).toFixed(4)),
    adsSpread: Number((baseSpec.adsSpread * adsSpreadMul).toFixed(4)),
    moveSpread: Number((baseSpec.moveSpread * moveSpreadMul).toFixed(4)),
    recoilPitch: Number((baseSpec.recoilPitch * recoilPitchMul).toFixed(4)),
    recoilYaw: Number((baseSpec.recoilYaw * recoilYawMul).toFixed(4)),
    recoilKickZ: Number((baseSpec.recoilKickZ * recoilKickMul).toFixed(4)),
    recoilRecover: Number((baseSpec.recoilRecover * recoilRecoverMul).toFixed(2)),
    adsFov: Math.max(24, Math.min(64, Math.round(adsFov))),
    opticId: loadout.optic,
    muzzleId: loadout.muzzle,
    barrelId: loadout.barrel,
    underbarrelId: loadout.underbarrel,
    railId: loadout.rail,
    magId: loadout.mag,
    stockId: loadout.stock,
    camoId: loadout.camo,
    suppressed,
    soundScale: Number(soundScale.toFixed(2)),
    flashScale: Number(flashScale.toFixed(2)),
    hasLaser,
    bayonetDamage,
    meleeReach,
    mobilityScore,
  };
}

function clampPct(n: number): number {
  return Math.max(8, Math.min(100, Math.round(n)));
}

export function computeLoadoutStatBars(
  baseSpec: WeaponSpec,
  loadout: WeaponLoadout
): StatBarItem[] {
  const stockSpec = computeEffectiveWeaponSpec(baseSpec, stripWeaponAttachments(baseSpec.id, 'standard'));
  const cur = computeEffectiveWeaponSpec(baseSpec, loadout);

  const damageScore = (s: EffectiveWeaponSpec) =>
    clampPct(((s.damage * (s.pellets > 1 ? s.pellets * 0.42 : 1.9)) / 78) * 100);
  const rangeScore = (s: EffectiveWeaponSpec) => clampPct((s.range / 155) * 100);
  const accScore = (s: EffectiveWeaponSpec) =>
    clampPct(100 - ((s.adsSpread * 1200 + s.hipSpread * 520 + s.moveSpread * 400) / 1.45));
  const recoilScore = (s: EffectiveWeaponSpec) =>
    clampPct(100 - (s.recoilPitch * 1100 + s.recoilYaw * 1250));
  const reloadScore = (s: EffectiveWeaponSpec) =>
    clampPct(100 - ((s.reloadTime - 0.85) / 2.0) * 78);
  const stealthScore = (s: EffectiveWeaponSpec) =>
    clampPct((1.35 - s.soundScale) * 65 + (1.3 - s.flashScale) * 28);

  const mk = (
    key: StatBarItem['key'],
    label: string,
    base: number,
    value: number,
    rawValueText: string
  ): StatBarItem => ({
    key,
    label,
    base,
    value,
    delta: value - base,
    rawValueText,
  });

  const dmgBase = damageScore(stockSpec);
  const dmgVal = damageScore(cur);
  const rngBase = rangeScore(stockSpec);
  const rngVal = rangeScore(cur);
  const accBase = accScore(stockSpec);
  const accVal = accScore(cur);
  const recBase = recoilScore(stockSpec);
  const recVal = recoilScore(cur);
  const rldBase = reloadScore(stockSpec);
  const rldVal = reloadScore(cur);
  const stlBase = stealthScore(stockSpec);
  const stlVal = stealthScore(cur);

  return [
    mk(
      'damage',
      'Zərər',
      dmgBase,
      dmgVal,
      cur.pellets > 1 ? `${cur.damage}×${cur.pellets}` : `${cur.damage}`
    ),
    mk('range', 'Məsafə', rngBase, rngVal, `${cur.range} m`),
    mk('accuracy', 'Dəqiqlik', accBase, accVal, `${accVal}`),
    mk('recoil', 'Təpmə Nəzarəti', recBase, recVal, `${recVal}`),
    mk('mobility', 'Çeviklik', stockSpec.mobilityScore, cur.mobilityScore, `${cur.mobilityScore}`),
    mk('reload', 'Doldurma', rldBase, rldVal, `${cur.reloadTime.toFixed(2)} s`),
    mk('stealth', 'Səssizlik', stlBase, stlVal, cur.suppressed ? 'Səssiz' : `${stlVal}`),
  ];
}

export function formatAttachmentEffectTags(def: AttachmentDef): { text: string; positive: boolean }[] {
  const m = def.mods;
  const tags: { text: string; positive: boolean }[] = [];
  const pct = (mul: number, positiveWhenHigher: boolean, label: string) => {
    const diff = Math.round((mul - 1) * 100);
    if (diff === 0) return;
    tags.push({
      text: `${diff > 0 ? '+' : ''}${diff}% ${label}`,
      positive: positiveWhenHigher ? diff > 0 : diff < 0,
    });
  };
  if (m.suppressed) tags.push({ text: 'Səssizləşdirilmiş', positive: true });
  if (m.bayonetDamage) tags.push({ text: `[F] Süngü ${m.bayonetDamage}`, positive: true });
  if (m.hasLaser) tags.push({ text: 'Lazer Hədəfləmə', positive: true });
  if (m.damageMul) pct(m.damageMul, true, 'Zərər');
  if (m.rangeMul) pct(m.rangeMul, true, 'Məsafə');
  if (m.recoilPitchMul) pct(m.recoilPitchMul, false, 'Şaq. Təpmə');
  if (m.recoilYawMul) pct(m.recoilYawMul, false, 'Üfüqi Təpmə');
  if (m.adsSpreadMul) pct(m.adsSpreadMul, false, 'ADS Səpələnmə');
  if (m.hipSpreadMul) pct(m.hipSpreadMul, false, 'Bel Səpələnmə');
  if (m.moveSpreadMul) pct(m.moveSpreadMul, false, 'Hərəkət Səp.');
  if (m.reloadTimeMul) pct(m.reloadTimeMul, false, 'Doldurma');
  if (m.rpmMul) pct(m.rpmMul, true, 'Atəş Sürəti');
  if (m.magSizeAdd) {
    tags.push({
      text: `${m.magSizeAdd > 0 ? '+' : ''}${m.magSizeAdd} Güllə`,
      positive: m.magSizeAdd > 0,
    });
  }
  if (m.flashScale && m.flashScale <= 0.35) tags.push({ text: 'Az Alov', positive: true });
  if (m.adsFovOverride && m.adsFovOverride <= 32) tags.push({ text: '4x Optik Zoom', positive: true });
  if (m.mobilityDelta) {
    tags.push({
      text: `${m.mobilityDelta > 0 ? '+' : ''}${m.mobilityDelta} Çeviklik`,
      positive: m.mobilityDelta > 0,
    });
  }
  return tags.slice(0, 4);
}
