import type { WeaponId } from './types';
import type { AttachmentDef, AttachmentSlot, CamoId, StatBarItem } from './loadout';
import type { PerfMode, PerfTier } from './perfGovernor';

export type LanguageCode = 'az' | 'tr' | 'en' | 'ru';

export interface LanguageOption {
  code: LanguageCode;
  short: string;
  label: string;
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'az', short: 'AZ', label: 'Azərbaycan' },
  { code: 'tr', short: 'TR', label: 'Türkçe' },
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'ru', short: 'RU', label: 'Русский' },
] as const;

export const DEFAULT_LANGUAGE: LanguageCode = 'az';
export const LANGUAGE_STORAGE_KEY = 'sektor_b_lang_v1';

export type MpMessageKey =
  | 'noBrowser'
  | 'cdnTimeout'
  | 'cdnFailed'
  | 'connectionError'
  | 'publicJoinFailed'
  | 'privateCreateFailed'
  | 'invalidCode'
  | 'signalDisconnected'
  | 'roomTimeout'
  | 'hostDisconnected'
  | 'joinFailed'
  | 'peerUnavailable'
  | 'networkError'
  | 'nicknameRequired'
  | 'nicknameTooShort';

export interface LocalizedTextPair {
  name: string;
  note: string;
}

export interface TranslationBundle {
  meta: {
    title: string;
    description: string;
  };
  brand: {
    eyebrow: string;
    logoWord: string;
    sectorPrefix: string;
    hq: string;
  };
  langSwitcherAria: string;
  perf: {
    lockTitle: string;
    lockShort: string;
    modes: Record<PerfMode, string>;
    tiers: Record<PerfTier, string>;
    autoLabel: string;
    manualLabel: string;
    benchShort: string;
    benchmarking: string;
    profileLabel: string;
    lastTest: string;
    live: string;
    rerun: string;
    fpsUnit: string;
    msUnit: string;
  };
  title: {
    nicknameLabel: string;
    nicknamePlaceholder: string;
    nicknameAria: string;
    publicRoom: string;
    createPrivate: string;
    getCode: string;
    loadout: string;
    modify: string;
    roomCodePlaceholder: string;
    roomCodeAria: string;
    join: string;
    connectingPublic: string;
    creatingPrivate: string;
    joiningRoom: string;
    playOffline: string;
    best: string;
    mobileControlsHint: string;
    desktopControlsHint: string;
  };
  pause: {
    title: string;
    host: string;
    client: string;
    player: string;
    copied: string;
    code: string;
    resume: string;
    restart: string;
    loadout: string;
    leaveRoom: string;
    mainMenu: string;
  };
  gameover: {
    victoryTitle: string;
    defeatTitle: string;
    victoryBadge: string;
    defeatBadge: string;
    scoreBest: string;
    eliminations: string;
    headshotsShort: string;
    accuracy: string;
    duration: string;
    playAgain: string;
    retry: string;
    mainMenu: string;
  };
  hud: {
    shadowsOffTitle: string;
    shadowsOnTitle: string;
    shadowsOffAria: string;
    shadowsOnAria: string;
    copyRoomCode: string;
    gamepadConnected: string;
    hapticsOnTitle: string;
    hapticsOffTitle: string;
    hapticsOffAria: string;
    hapticsOnAria: string;
    unmuteAria: string;
    muteAria: string;
    pauseAria: string;
    headshotAria: string;
    suppressed: string;
    bayonetHint: string;
    blu: string;
    red: string;
    hp: string;
    ap: string;
    reloading: string;
    reloadPrompt: string;
    you: string;
    ally: string;
    bayonetWeapon: string;
    meleeWeapon: string;
    grenadeWeapon: string;
    compass: Record<'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW', string>;
  };
  mobile: {
    lookArea: string;
    moveJoystick: string;
    crouch: string;
    fire: string;
    ads: string;
    jump: string;
    reload: string;
    grenade: string;
  };
  gunsmith: {
    recovering3d: string;
    armory: string;
    tabs: {
      modify: string;
      camo: string;
      weapons: string;
    };
    mag: string;
    camo: string;
    suppressed: string;
    bayonetKey: string;
    standard: string;
    attachmentSelect: string;
    close: string;
    finishAndCamo: string;
    camoLabel: string;
    damage: string;
    range: string;
    magShort: string;
    modifyAction: string;
    colorAction: string;
    back: string;
    clearAll: string;
    viewMode: string;
    dragHint: string;
    deploy: string;
  };
  weapons: Record<WeaponId, { label: string; penetrationLabel: string }>;
  slots: Record<AttachmentSlot, string>;
  stats: Record<StatBarItem['key'], string> & {
    suppressedShort: string;
    secUnit: string;
    meterUnit: string;
  };
  tags: {
    suppressed: string;
    bayonet: string;
    laser: string;
    damage: string;
    range: string;
    recoilPitch: string;
    recoilYaw: string;
    adsSpread: string;
    hipSpread: string;
    moveSpread: string;
    reload: string;
    rpm: string;
    bullets: string;
    lowFlash: string;
    zoom4x: string;
    mobility: string;
  };
  camos: Record<CamoId, LocalizedTextPair>;
  attachments: Record<string, LocalizedTextPair>;
  sectors: Record<'A' | 'B' | 'C' | 'D' | 'E' | 'F', { name: string; label: string }>;
  mp: {
    publicRoomCode: string;
    lobbyBadge: string;
    lobbyTitle: string;
    lobbyPlayersLabel: string;
    lobbyWaitingSlot: string;
    lobbyWaitingMore: string;
    lobbyStarting: string;
    lobbyLeave: string;
    errors: Record<MpMessageKey, string>;
  };
}

const AZ: TranslationBundle = {
  meta: {
    title: 'Sektor B — Taktiki FPS',
    description: 'Şəhər döyüşü atmosferi, detallı silah modifikasiyası, real təpmə və taktiki komanda döyüşü ilə birinci şəxs atıcı oyunu.',
  },
  brand: {
    eyebrow: 'ŞƏHƏR DÖYÜŞÜ · BÜTÜN SEKTORLAR',
    logoWord: 'SEKTOR B',
    sectorPrefix: 'SEKTOR',
    hq: 'ƏMƏLİYYAT HQ',
  },
  langSwitcherAria: 'Dil seçimi',
  perf: {
    lockTitle: '45+ FPS HƏDƏFİ',
    lockShort: '45+ Hədəf',
    modes: { auto: 'Avto', high: 'Yüksək', medium: 'Orta', low: 'Aşağı' },
    tiers: { high: 'YÜKSƏK', medium: 'ORTA', low: 'AŞAĞI' },
    autoLabel: 'Avto',
    manualLabel: 'Əl ilə',
    benchShort: 'TEST',
    benchmarking: 'Performans ölçülür...',
    profileLabel: 'Performans profili',
    lastTest: 'Son test',
    live: 'Canlı',
    rerun: 'Testi Yenidən Et',
    fpsUnit: 'FPS',
    msUnit: 'ms',
  },
  title: {
    nicknameLabel: 'LƏQƏB (MULTİPLAYER)',
    nicknamePlaceholder: 'LƏQƏBİNİZİ DAXİL EDİN',
    nicknameAria: 'Multiplayer ləqəbi',
    publicRoom: 'ÜMUMİ OTAQ',
    createPrivate: 'ÖZƏL OTAQ YARAT',
    getCode: 'KOD AL',
    loadout: 'SİLAH VƏ KAMUFLYAJ',
    modify: 'MODİFİKASİYA',
    roomCodePlaceholder: 'OTAQ KODU (MƏS: A7K9M2)',
    roomCodeAria: 'Özəl otaq kodu',
    join: 'QOŞUL',
    connectingPublic: 'Ümumi otağa qoşulur...',
    creatingPrivate: 'Özəl otaq yaradılır',
    joiningRoom: 'Otağa qoşulur',
    playOffline: 'TƏK OYNA (OFLAYN)',
    best: 'ƏN YAXŞI',
    mobileControlsHint: 'Sol joystik Hərəkət · Sağ sahə Baxış · Sağ düymələr Atəş / Nişangah',
    desktopControlsHint: 'WASD Hərəkət · Siçan Nişangah · Shift Qaçış · R Doldur · F Süngü · G Qumbara · Esc Fasilə',
  },
  pause: {
    title: 'FASİLƏ',
    host: 'HOST',
    client: 'OYUNÇU',
    player: 'OYUNÇU',
    copied: 'KOPYA',
    code: 'KOD',
    resume: 'DAVAM ET',
    restart: 'YENİDƏN BAŞLA',
    loadout: 'SİLAH VƏ KAMUFLYAJ',
    leaveRoom: 'OTAQDAN ÇIX',
    mainMenu: 'BAŞ MENYUYA',
  },
  gameover: {
    victoryTitle: 'BÜTÜN SEKTORLAR ƏLƏ KEÇİRİLDİ',
    defeatTitle: 'MÖVQE İTİRİLDİ',
    victoryBadge: 'QƏLƏBƏ',
    defeatBadge: 'MƏĞLUBİYYƏT',
    scoreBest: 'XAL / ƏN YAXŞI',
    eliminations: 'MƏHV EDİLƏN',
    headshotsShort: 'baş',
    accuracy: 'DƏQİQLİK',
    duration: 'MÜDDƏT',
    playAgain: 'YENİDƏN OYNA',
    retry: 'TƏKRAR CƏHD ET',
    mainMenu: 'BAŞ MENYUYA',
  },
  hud: {
    shadowsOffTitle: 'Kölgələri söndür [K]',
    shadowsOnTitle: 'Kölgələri aç [K]',
    shadowsOffAria: 'Kölgələri söndür',
    shadowsOnAria: 'Kölgələri aç',
    copyRoomCode: 'Otaq kodunu kopyala',
    gamepadConnected: 'Geympad qoşulub',
    hapticsOnTitle: 'Əks-əlaqə [H]',
    hapticsOffTitle: 'Əks-əlaqə sönülüdür [H]',
    hapticsOffAria: 'Əks-əlaqəni söndür',
    hapticsOnAria: 'Əks-əlaqəni aç',
    unmuteAria: 'Səsi aç',
    muteAria: 'Səsi söndür',
    pauseAria: 'Fasilə',
    headshotAria: 'Başdan vuruş',
    suppressed: 'SƏSSİZ',
    bayonetHint: '[F] SÜNGÜ',
    blu: 'BİZ',
    red: 'RƏQİB',
    hp: 'HP',
    ap: 'AP',
    reloading: 'DOLDURULUR...',
    reloadPrompt: '[R] DOLDUR',
    you: 'SİZ',
    ally: 'Müttəfiq',
    bayonetWeapon: 'Süngü',
    meleeWeapon: 'Zərbə',
    grenadeWeapon: 'Qumbara',
    compass: { N: 'Ş', NE: 'Ş-ŞQ', E: 'ŞQ', SE: 'C-ŞQ', S: 'C', SW: 'C-Q', W: 'Q', NW: 'Ş-Q' },
  },
  mobile: {
    lookArea: 'Nişan alma sahəsi',
    moveJoystick: 'Hərəkət joystiki',
    crouch: 'Əyil',
    fire: 'Atəş aç',
    ads: 'Nişangah',
    jump: 'Tullan',
    reload: 'Silahı doldur',
    grenade: 'Qumbara at',
  },
  gunsmith: {
    recovering3d: '3D GÖRÜNÜŞ BƏRPA OLUNUR...',
    armory: 'SİLAHXANA',
    tabs: { modify: 'MODİFİKASİYA', camo: 'KAMUFLYAJ', weapons: 'SİLAHLAR' },
    mag: 'Daraq',
    camo: 'Kamuflyaj',
    suppressed: 'Səssizləşdirilmiş',
    bayonetKey: 'Süngü [F]',
    standard: 'Standart',
    attachmentSelect: 'TƏCHİZAT SEÇİMİ',
    close: 'Bağla',
    finishAndCamo: 'ÖRTÜK VƏ KAMUFLYAJ',
    camoLabel: 'KAMUFLYAJ',
    damage: 'ZƏRƏR',
    range: 'MƏSAFƏ',
    magShort: 'DARAQ',
    modifyAction: 'MODİFİKASİYA',
    colorAction: 'RƏNG',
    back: 'GERİ',
    clearAll: 'HAMISINI ÇIXAR',
    viewMode: 'BAXIŞ',
    dragHint: 'Sürüklə: Döndər · Təkər: Yaxınlaşdır',
    deploy: 'DÖYÜŞƏ BAŞLA',
  },
  weapons: {
    m4a1x: { label: 'Avtomat', penetrationLabel: '5.56 NATO' },
    m870: { label: 'Pompalı', penetrationLabel: '12 Kalibr' },
    g18: { label: 'Avtomat Tapança', penetrationLabel: '9x19 mm Auto' },
  },
  slots: {
    optic: 'NİŞANGAH',
    muzzle: 'AĞIZLIQ',
    barrel: 'LÜLƏ',
    underbarrel: 'TUTACAQ',
    rail: 'YAN REY',
    mag: 'DARAQ',
    stock: 'QUNDAQ',
  },
  stats: {
    damage: 'Zərər',
    range: 'Məsafə',
    accuracy: 'Dəqiqlik',
    recoil: 'Təpmə Nəzarəti',
    mobility: 'Çeviklik',
    reload: 'Doldurma',
    stealth: 'Səssizlik',
    suppressedShort: 'Səssiz',
    secUnit: 's',
    meterUnit: 'm',
  },
  tags: {
    suppressed: 'Səssizləşdirilmiş',
    bayonet: 'Süngü',
    laser: 'Lazer Hədəfləmə',
    damage: 'Zərər',
    range: 'Məsafə',
    recoilPitch: 'Şaq. Təpmə',
    recoilYaw: 'Üfüqi Təpmə',
    adsSpread: 'Nişan Səpələnmə',
    hipSpread: 'Bel Səpələnmə',
    moveSpread: 'Hərəkət Səp.',
    reload: 'Doldurma',
    rpm: 'Atəş Sürəti',
    bullets: 'Güllə',
    lowFlash: 'Az Alov',
    zoom4x: '4x Optik Zoom',
    mobility: 'Çeviklik',
  },
  camos: {
    standard: { name: 'Standart Qara', note: 'Zavod mat anodlaşdırılmış örtük' },
    amber_tac: { name: 'Kəhrəba Taktiki', note: 'Ağ korpus · narıncı əməliyyat xətləri' },
    desert_tan: { name: 'Səhra Tan', note: 'Qum-çöl mat kamuflyaj örtüyü' },
    woodland: { name: 'Meşə', note: 'Klassik zeytun-qəhvəyi naxış' },
    urban_digi: { name: 'Şəhər Rəqəmsal', note: 'Boz-qara piksel döyüş naxışı' },
    arctic: { name: 'Arktika Ağ', note: 'Qarlı əməliyyat ağ-buz örtüyü' },
    crimson_ops: { name: 'Qırmızı Əməliyyat', note: 'Tünd qrafit · tünd qırmızı zolaqlar' },
    gold_spec: { name: 'Qızılı Xüsusi', note: 'Fırçalanmış qızıl-obsidian örtük' },
  },
  attachments: {
    'm4a1x:optic:none': { name: 'Dəmir Nişangah', note: 'Optik çıxarılıb · açıq mənzərə' },
    'm4a1x:optic:holo': { name: 'EOTech Holoqrafik', note: 'Sürətli yaxın döyüş hədəfləmə' },
    'm4a1x:optic:reddot': { name: 'Aimpoint Qırmızı Nöqtə', note: 'Yüngül 2-MOA qırmızı nöqtə' },
    'm4a1x:optic:acog': { name: 'ACOG 4x Optik', note: 'Uzaq məsafə zoom · dəqiq nişan' },
    'm4a1x:muzzle:none': { name: 'Standart Ağızlıq', note: 'Zavod quş-qəfəs ucluğu' },
    'm4a1x:muzzle:suppressor': { name: 'SOCOM Səssizləşdirici', note: 'Səs və alovu kəskin azaldır' },
    'm4a1x:muzzle:brake': { name: 'Ağızlıq Əyləci', note: 'Şaquli təpməni güclü azaldır' },
    'm4a1x:muzzle:flashhider': { name: 'Alov Gizlədici', note: 'Atəş parıltısını gizlədir' },
    'm4a1x:muzzle:bayonet': { name: 'M9 Süngü', note: '[F] yaxın döyüş · 95 zərər' },
    'm4a1x:barrel:standard': { name: '14.5" Standart Lülə', note: 'Balanslı məsafə və çeviklik' },
    'm4a1x:barrel:long': { name: '18" Dəqiq Lülə', note: 'Yüksək zərər və uzun məsafə' },
    'm4a1x:barrel:short': { name: '10.5" Qısa Lülə', note: 'Çevik hərəkət · yaxın döyüş' },
    'm4a1x:underbarrel:none': { name: 'Tutacaqsız', note: 'Boş alt rey' },
    'm4a1x:underbarrel:vertical_grip': { name: 'Şaquli Tutacaq', note: 'Sabit şaquli təpmə nəzarəti' },
    'm4a1x:underbarrel:angled_grip': { name: 'Əyri Tutacaq', note: 'Hərəkətdə yüksək dəqiqlik' },
    'm4a1x:rail:none': { name: 'Boş Rey', note: 'Lazersiz konfiqurasiya' },
    'm4a1x:rail:peq': { name: 'PEQ-15 Lazer Modulu', note: 'Bel atəşi dəqiqliyini kəskin artırır' },
    'm4a1x:mag:standard': { name: '30 Gülləli Daraq', note: 'Standart STANAG 5.56' },
    'm4a1x:mag:extended': { name: '45 Gülləli Uzadılmış', note: 'Döyüşdə +50% sursat həcmi' },
    'm4a1x:mag:fastmag': { name: '25 Sürətli Daraq', note: 'Daha sürətli dəyişmə' },
    'm4a1x:stock:standard': { name: 'Standart Qundaq', note: 'Teleskopik döyüş qundağı' },
    'm4a1x:stock:heavy': { name: 'Ağır Dəstək Qundağı', note: 'Maksimum təpmə stabilliyi' },
    'm4a1x:stock:cqb': { name: 'Yüngül Qısa Qundaq', note: 'Sürətli nişan və hərəkət' },
    'm870:optic:none': { name: 'Dəmir Nişangah', note: 'Klassik muncuqlu nişangah' },
    'm870:optic:holo': { name: 'EOTech Holoqrafik', note: 'Geniş qısa məsafə görünüşü' },
    'm870:optic:reddot': { name: 'Kompakt Qırmızı Nöqtə', note: 'Dəqiq mərkəzi nöqtə' },
    'm870:muzzle:none': { name: 'Standart Lülə Ucu', note: 'Açıq silindr yayılması' },
    'm870:muzzle:suppressor': { name: '12GA Səssizləşdirici', note: 'Səsi və alovu azaldır' },
    'm870:muzzle:choke': { name: 'Daraldan Şok', note: 'Saçmanı sıxlaşdırır · uzaq zərər' },
    'm870:muzzle:bayonet': { name: 'Taktiki Süngü', note: '[F] yaxın döyüş · 100 zərər' },
    'm870:barrel:standard': { name: 'Standart 20" Lülə', note: 'Daimi saçma balansı' },
    'm870:barrel:breacher': { name: 'Qısa Qapı Lüləsi', note: 'Daha sürətli pompa və çeviklik' },
    'm870:underbarrel:none': { name: 'Taxta Qundaq Tutacağı', note: 'Standart klassik tutuş' },
    'm870:underbarrel:vertical_grip': { name: 'Şaquli Tutacaq', note: 'Pompa təpməsini stabilləşdirir' },
    'm870:rail:none': { name: 'Boş Rey', note: 'Lazersiz' },
    'm870:rail:peq': { name: 'PEQ-15 Lazer Modulu', note: 'Yaxın döyüşdə dəqiq fokus' },
    'm870:mag:standard': { name: '8 Patronlu Boru', note: 'Standart 12-kalibr tutum' },
    'm870:mag:extended': { name: '10 Patronlu Boru', note: '+2 əlavə patron' },
    'g18:optic:none': { name: 'Tritium Nişangah', note: 'İşıqlı zavod tapança nişangahı' },
    'g18:optic:reddot': { name: 'Mini Qırmızı Nöqtə', note: 'Sürətli 9mm avtomat nişanı' },
    'g18:muzzle:none': { name: 'Standart Ağızlıq', note: 'Kompakt çıxış' },
    'g18:muzzle:suppressor': { name: '9mm Səssizləşdirici', note: 'Gizli əməliyyat səssiz atəş' },
    'g18:muzzle:compensator': { name: 'Kompensator', note: 'Avtomat atəşdə şaquli nəzarət' },
    'g18:barrel:standard': { name: 'Standart Lülə', note: 'Kompakt 9x19mm lülə' },
    'g18:barrel:threaded': { name: 'Uzadılmış Lülə', note: 'Daha yüksək mənzil və sürət' },
    'g18:underbarrel:none': { name: 'Boş Rey', note: 'Standart çərçivə' },
    'g18:underbarrel:laser': { name: 'Kompakt Lazer', note: 'Hərəkətdə dəqiq bel atəşi' },
    'g18:mag:standard': { name: '20 Gülləli Daraq', note: 'Standart tapança darağı' },
    'g18:mag:extended': { name: '33 Gülləli Uzadılmış', note: 'Yüksək avtomat atəş həcmi' },
  },
  sectors: {
    A: { name: 'ALFA', label: 'İrəli Qərargah və Baza' },
    B: { name: 'BRAVO', label: 'Konteyner Meydanı və Anqarlar' },
    C: { name: 'ÇARLİ', label: 'Mərkəzi Şəhər Bazarı' },
    D: { name: 'DELTA', label: 'Yanacaq Anbarı və Siloslar' },
    E: { name: 'EKO', label: 'Rabitə Təpəsi və Radar' },
    F: { name: 'FOKSTROT', label: 'Nəzarət Məntəqəsi və Körpübaşı' },
  },
  mp: {
    publicRoomCode: 'ÜMUMİ',
    lobbyBadge: 'LOBİ',
    lobbyTitle: 'ÜMUMİ LOBİ',
    lobbyPlayersLabel: 'OYUNÇU SAYI',
    lobbyWaitingSlot: 'Gözlənilir...',
    lobbyWaitingMore: 'Oyunçular yığılır ({count}/{target})',
    lobbyStarting: 'Oyun başlayır...',
    lobbyLeave: 'LOBİDƏN ÇIX',
    errors: {
      noBrowser: 'Brauzer mühiti tapılmadı',
      cdnTimeout: 'Şəbəkə modulu yüklənmədi',
      cdnFailed: 'Şəbəkə modulu yüklənə bilmədi',
      connectionError: 'Bağlantı xətası',
      publicJoinFailed: 'Ümumi otağa qoşulmaq mümkün olmadı',
      privateCreateFailed: 'Özəl otaq yaradılmadı. Yenidən cəhd edin.',
      invalidCode: 'Düzgün otaq kodu daxil edin (məs: A7K9M2)',
      signalDisconnected: 'Siqnal serveri ilə əlaqə kəsildi',
      roomTimeout: 'Otaq tapılmadı və ya cavab vermir',
      hostDisconnected: 'Otaq sahibi ilə bağlantı kəsildi',
      joinFailed: 'Otağa qoşulmaq mümkün olmadı',
      peerUnavailable: 'Bu kodla aktiv otaq tapılmadı',
      networkError: 'Şəbəkə bağlantısı xətası',
      nicknameRequired: 'Multiplayer üçün ləqəb daxil edin',
      nicknameTooShort: 'Ləqəb ən azı 2 simvol olmalıdır',
    },
  },
};

const TR: TranslationBundle = {
  meta: {
    title: 'Sektör B — Taktik FPS',
    description: 'Şehir çatışması atmosferi, detaylı silah özelleştirme, gerçekçi geri tepme ve taktik takım savaşıyla birinci şahıs nişancı oyunu.',
  },
  brand: {
    eyebrow: 'ŞEHİR ÇATIŞMASI · TÜM SEKTÖRLER',
    logoWord: 'SEKTÖR B',
    sectorPrefix: 'SEKTÖR',
    hq: 'OPERASYON MERKEZİ',
  },
  langSwitcherAria: 'Dil seçimi',
  perf: {
    lockTitle: '45+ FPS HEDEFİ',
    lockShort: '45+ Hedef',
    modes: { auto: 'Oto', high: 'Yüksek', medium: 'Orta', low: 'Düşük' },
    tiers: { high: 'YÜKSEK', medium: 'ORTA', low: 'DÜŞÜK' },
    autoLabel: 'Oto',
    manualLabel: 'Manuel',
    benchShort: 'TEST',
    benchmarking: 'Performans ölçülüyor...',
    profileLabel: 'Performans profili',
    lastTest: 'Son test',
    live: 'Canlı',
    rerun: 'Testi Yenile',
    fpsUnit: 'FPS',
    msUnit: 'ms',
  },
  title: {
    nicknameLabel: 'TAKMA AD (ÇOK OYUNCULU)',
    nicknamePlaceholder: 'TAKMA ADINIZI GİRİN',
    nicknameAria: 'Çok oyunculu takma adı',
    publicRoom: 'GENEL ODA',
    createPrivate: 'ÖZEL ODA OLUŞTUR',
    getCode: 'KOD AL',
    loadout: 'SİLAH VE KAMUFLAJ',
    modify: 'ÖZELLEŞTİR',
    roomCodePlaceholder: 'ODA KODU (ÖRN: A7K9M2)',
    roomCodeAria: 'Özel oda kodu',
    join: 'KATIL',
    connectingPublic: 'Genel odaya bağlanılıyor...',
    creatingPrivate: 'Özel oda oluşturuluyor',
    joiningRoom: 'Odaya bağlanılıyor',
    playOffline: 'TEK OYNA (ÇEVRİMDIŞI)',
    best: 'EN İYİ',
    mobileControlsHint: 'Sol çubuk Hareket · Sağ alan Bakış · Sağ tuşlar Ateş / Nişan',
    desktopControlsHint: 'WASD Hareket · Fare Nişan · Shift Koş · R Şarjör · F Süngü · G Bomba · Esc Duraklat',
  },
  pause: {
    title: 'DURAKLATILDI',
    host: 'KURUCU',
    client: 'OYUNCU',
    player: 'OYUNCU',
    copied: 'KOPYALANDI',
    code: 'KOD',
    resume: 'DEVAM ET',
    restart: 'YENİDEN BAŞLAT',
    loadout: 'SİLAH VE KAMUFLAJ',
    leaveRoom: 'ODADAN ÇIK',
    mainMenu: 'ANA MENÜYE',
  },
  gameover: {
    victoryTitle: 'TÜM SEKTÖRLER ELE GEÇİRİLDİ',
    defeatTitle: 'MEVZİ KAYBEDİLDİ',
    victoryBadge: 'ZAFER',
    defeatBadge: 'YENİLGİ',
    scoreBest: 'PUAN / EN İYİ',
    eliminations: 'BERTARAF',
    headshotsShort: 'kafa',
    accuracy: 'İSABET',
    duration: 'SÜRE',
    playAgain: 'TEKRAR OYNA',
    retry: 'YENİDEN DENE',
    mainMenu: 'ANA MENÜYE',
  },
  hud: {
    shadowsOffTitle: 'Gölgeleri kapat [K]',
    shadowsOnTitle: 'Gölgeleri aç [K]',
    shadowsOffAria: 'Gölgeleri kapat',
    shadowsOnAria: 'Gölgeleri aç',
    copyRoomCode: 'Oda kodunu kopyala',
    gamepadConnected: 'Oyun kolu bağlı',
    hapticsOnTitle: 'Titreşim [H]',
    hapticsOffTitle: 'Titreşim kapalı [H]',
    hapticsOffAria: 'Titreşimi kapat',
    hapticsOnAria: 'Titreşimi aç',
    unmuteAria: 'Sesi aç',
    muteAria: 'Sesi kapat',
    pauseAria: 'Duraklat',
    headshotAria: 'Kafadan vuruş',
    suppressed: 'SUSTURUCULU',
    bayonetHint: '[F] SÜNGÜ',
    blu: 'BİZ',
    red: 'RAKİP',
    hp: 'HP',
    ap: 'AP',
    reloading: 'DOLDURULUYOR...',
    reloadPrompt: '[R] DOLDUR',
    you: 'SEN',
    ally: 'Müttefik',
    bayonetWeapon: 'Süngü',
    meleeWeapon: 'Darbe',
    grenadeWeapon: 'El Bombası',
    compass: { N: 'K', NE: 'KD', E: 'D', SE: 'GD', S: 'G', SW: 'GB', W: 'B', NW: 'KB' },
  },
  mobile: {
    lookArea: 'Nişan alma alanı',
    moveJoystick: 'Hareket çubuğu',
    crouch: 'Çömel',
    fire: 'Ateş et',
    ads: 'Nişan al',
    jump: 'Zıpla',
    reload: 'Şarjör değiştir',
    grenade: 'El bombası at',
  },
  gunsmith: {
    recovering3d: '3B GÖRÜNÜM YENİLENİYOR...',
    armory: 'CEPHANELİK',
    tabs: { modify: 'ÖZELLEŞTİR', camo: 'KAMUFLAJ', weapons: 'SİLAHLAR' },
    mag: 'Şarjör',
    camo: 'Kamuflaj',
    suppressed: 'Susturuculu',
    bayonetKey: 'Süngü [F]',
    standard: 'Standart',
    attachmentSelect: 'EKLENTİ SEÇİMİ',
    close: 'Kapat',
    finishAndCamo: 'KAPLAMA VE KAMUFLAJ',
    camoLabel: 'KAMUFLAJ',
    damage: 'HASAR',
    range: 'MENZİL',
    magShort: 'ŞARJÖR',
    modifyAction: 'ÖZELLEŞTİR',
    colorAction: 'RENK',
    back: 'GERİ',
    clearAll: 'TÜMÜNÜ ÇIKAR',
    viewMode: 'İNCELE',
    dragHint: 'Sürükle: Döndür · Tekerlek: Yakınlaştır',
    deploy: 'ÇATIŞMAYA BAŞLA',
  },
  weapons: {
    m4a1x: { label: 'Taarruz Tüfeği', penetrationLabel: '5.56 NATO' },
    m870: { label: 'Pompalı Tüfek', penetrationLabel: '12 Kalibre' },
    g18: { label: 'Otomatik Tabanca', penetrationLabel: '9x19 mm Auto' },
  },
  slots: {
    optic: 'NİŞANGAH',
    muzzle: 'NAMLU UCU',
    barrel: 'NAMLU',
    underbarrel: 'TUTAMAK',
    rail: 'YAN RAY',
    mag: 'ŞARJÖR',
    stock: 'DİPÇİK',
  },
  stats: {
    damage: 'Hasar',
    range: 'Menzil',
    accuracy: 'İsabet',
    recoil: 'Tepme Kontrolü',
    mobility: 'Hareketlilik',
    reload: 'Dolum',
    stealth: 'Gizlilik',
    suppressedShort: 'Sessiz',
    secUnit: 'sn',
    meterUnit: 'm',
  },
  tags: {
    suppressed: 'Susturuculu',
    bayonet: 'Süngü',
    laser: 'Lazer Nişan',
    damage: 'Hasar',
    range: 'Menzil',
    recoilPitch: 'Dikey Tepme',
    recoilYaw: 'Yatay Tepme',
    adsSpread: 'Nişan Dağılımı',
    hipSpread: 'Kalça Dağılımı',
    moveSpread: 'Hareket Dağ.',
    reload: 'Dolum',
    rpm: 'Atış Hızı',
    bullets: 'Mermi',
    lowFlash: 'Az Alev',
    zoom4x: '4x Optik Yakın',
    mobility: 'Hareketlilik',
  },
  camos: {
    standard: { name: 'Standart Siyah', note: 'Fabrika mat anodize kaplama' },
    amber_tac: { name: 'Kehribar Taktik', note: 'Beyaz gövde · turuncu operasyon çizgileri' },
    desert_tan: { name: 'Çöl Kumu', note: 'Kum rengi mat kamuflaj kaplama' },
    woodland: { name: 'Orman', note: 'Klasik zeytin-kahve desen' },
    urban_digi: { name: 'Şehir Dijital', note: 'Gri-siyah piksel çatışma deseni' },
    arctic: { name: 'Arktik Beyaz', note: 'Karlı operasyon beyaz-buz kaplama' },
    crimson_ops: { name: 'Kızıl Operasyon', note: 'Koyu grafit · koyu kırmızı şeritler' },
    gold_spec: { name: 'Altın Özel', note: 'Fırçalanmış altın-obsidyen kaplama' },
  },
  attachments: {
    'm4a1x:optic:none': { name: 'Gez-Arpacık', note: 'Optik çıkarıldı · açık görüş' },
    'm4a1x:optic:holo': { name: 'EOTech Holografik', note: 'Hızlı yakın çatışma hedefleme' },
    'm4a1x:optic:reddot': { name: 'Aimpoint Kırmızı Nokta', note: 'Hafif 2-MOA kırmızı nokta' },
    'm4a1x:optic:acog': { name: 'ACOG 4x Optik', note: 'Uzak menzil zoom · hassas nişan' },
    'm4a1x:muzzle:none': { name: 'Standart Namlu Ucu', note: 'Fabrika alev gizleyici ucu' },
    'm4a1x:muzzle:suppressor': { name: 'SOCOM Susturucu', note: 'Sesi ve alevi belirgin azaltır' },
    'm4a1x:muzzle:brake': { name: 'Namlu Freni', note: 'Dikey tepmeyi güçlü azaltır' },
    'm4a1x:muzzle:flashhider': { name: 'Alev Gizleyici', note: 'Atış parlamasını gizler' },
    'm4a1x:muzzle:bayonet': { name: 'M9 Süngü', note: '[F] yakın dövüş · 95 hasar' },
    'm4a1x:barrel:standard': { name: '14.5" Standart Namlu', note: 'Dengeli menzil ve çeviklik' },
    'm4a1x:barrel:long': { name: '18" Hassas Namlu', note: 'Yüksek hasar ve uzun menzil' },
    'm4a1x:barrel:short': { name: '10.5" Kısa Namlu', note: 'Çevik hareket · yakın çatışma' },
    'm4a1x:underbarrel:none': { name: 'Tutamaksız', note: 'Boş alt ray' },
    'm4a1x:underbarrel:vertical_grip': { name: 'Dikey Tutamak', note: 'Sabit dikey tepme kontrolü' },
    'm4a1x:underbarrel:angled_grip': { name: 'Açılı Tutamak', note: 'Hareket halindeyken yüksek isabet' },
    'm4a1x:rail:none': { name: 'Boş Ray', note: 'Lazersiz kurulum' },
    'm4a1x:rail:peq': { name: 'PEQ-15 Lazer Modülü', note: 'Kalça atışı isabetini keskin artırır' },
    'm4a1x:mag:standard': { name: '30 Mermili Şarjör', note: 'Standart STANAG 5.56' },
    'm4a1x:mag:extended': { name: '45 Mermili Uzatılmış', note: 'Çatışmada +%50 mühimmat kapasitesi' },
    'm4a1x:mag:fastmag': { name: '25 Hızlı Şarjör', note: 'Daha hızlı şarjör değişimi' },
    'm4a1x:stock:standard': { name: 'Standart Dipçik', note: 'Teleskopik çatışma dipçiği' },
    'm4a1x:stock:heavy': { name: 'Ağır Destek Dipçiği', note: 'Maksimum tepme dengesi' },
    'm4a1x:stock:cqb': { name: 'Hafif Kısa Dipçik', note: 'Hızlı nişan ve hareket' },
    'm870:optic:none': { name: 'Gez-Arpacık', note: 'Klasik boncuk nişangah' },
    'm870:optic:holo': { name: 'EOTech Holografik', note: 'Geniş yakın mesafe görüşü' },
    'm870:optic:reddot': { name: 'Kompakt Kırmızı Nokta', note: 'Keskin merkez nokta' },
    'm870:muzzle:none': { name: 'Standart Namlu Ucu', note: 'Açık silindir saçılma' },
    'm870:muzzle:suppressor': { name: '12GA Susturucu', note: 'Sesi ve alevi azaltır' },
    'm870:muzzle:choke': { name: 'Daraltan Şok', note: 'Saçmayı toplar · uzak hasar' },
    'm870:muzzle:bayonet': { name: 'Taktik Süngü', note: '[F] yakın dövüş · 100 hasar' },
    'm870:barrel:standard': { name: 'Standart 20" Namlu', note: 'Tutarlı saçma dengesi' },
    'm870:barrel:breacher': { name: 'Kısa Kapı Namlusu', note: 'Daha hızlı pompa ve çeviklik' },
    'm870:underbarrel:none': { name: 'Ahşap El Kundağı', note: 'Klasik standart tutuş' },
    'm870:underbarrel:vertical_grip': { name: 'Dikey Tutamak', note: 'Pompa tepmesini dengeler' },
    'm870:rail:none': { name: 'Boş Ray', note: 'Lazersiz' },
    'm870:rail:peq': { name: 'PEQ-15 Lazer Modülü', note: 'Yakın çatışmada net odak' },
    'm870:mag:standard': { name: '8 Fişekli Tüp', note: 'Standart 12 kalibre kapasite' },
    'm870:mag:extended': { name: '10 Fişekli Tüp', note: '+2 ek fişek' },
    'g18:optic:none': { name: 'Tritium Nişangah', note: 'Parlak fabrika tabanca nişangahı' },
    'g18:optic:reddot': { name: 'Mini Kırmızı Nokta', note: 'Hızlı 9mm otomatik nişan' },
    'g18:muzzle:none': { name: 'Standart Namlu Ucu', note: 'Kompakt çıkış' },
    'g18:muzzle:suppressor': { name: '9mm Susturucu', note: 'Gizli operasyon sessiz atış' },
    'g18:muzzle:compensator': { name: 'Kompansatör', note: 'Otomatik atışta dikey kontrol' },
    'g18:barrel:standard': { name: 'Standart Namlu', note: 'Kompakt 9x19mm namlu' },
    'g18:barrel:threaded': { name: 'Uzatılmış Namlu', note: 'Daha yüksek menzil ve hız' },
    'g18:underbarrel:none': { name: 'Boş Ray', note: 'Standart gövde' },
    'g18:underbarrel:laser': { name: 'Kompakt Lazer', note: 'Hareket halinde isabetli atış' },
    'g18:mag:standard': { name: '20 Mermili Şarjör', note: 'Standart tabanca şarjörü' },
    'g18:mag:extended': { name: '33 Mermili Uzatılmış', note: 'Yüksek otomatik ateş kapasitesi' },
  },
  sectors: {
    A: { name: 'ALFA', label: 'İleri Karargah ve Üs' },
    B: { name: 'BRAVO', label: 'Konteyner Sahası ve Hangarlar' },
    C: { name: 'CHARLIE', label: 'Merkez Şehir Çarşısı' },
    D: { name: 'DELTA', label: 'Yakıt Deposu ve Silolar' },
    E: { name: 'ECHO', label: 'İletişim Tepesi ve Radar' },
    F: { name: 'FOXTROT', label: 'Kontrol Noktası ve Köprübaşı' },
  },
  mp: {
    publicRoomCode: 'GENEL',
    lobbyBadge: 'LOBİ',
    lobbyTitle: 'GENEL LOBİ',
    lobbyPlayersLabel: 'OYUNCU SAYISI',
    lobbyWaitingSlot: 'Bekleniyor...',
    lobbyWaitingMore: 'Oyuncular toplanıyor ({count}/{target})',
    lobbyStarting: 'Oyun başlıyor...',
    lobbyLeave: 'LOBİDEN ÇIK',
    errors: {
      noBrowser: 'Tarayıcı ortamı bulunamadı',
      cdnTimeout: 'Ağ modülü yüklenemedi',
      cdnFailed: 'Ağ modülü yüklenemiyor',
      connectionError: 'Bağlantı hatası',
      publicJoinFailed: 'Genel odaya katılınamadı',
      privateCreateFailed: 'Özel oda oluşturulamadı. Tekrar deneyin.',
      invalidCode: 'Geçerli bir oda kodu girin (örn: A7K9M2)',
      signalDisconnected: 'Sinyal sunucusuyla bağlantı kesildi',
      roomTimeout: 'Oda bulunamadı veya yanıt vermiyor',
      hostDisconnected: 'Oda kurucusuyla bağlantı kesildi',
      joinFailed: 'Odaya katılınamadı',
      peerUnavailable: 'Bu kodla aktif oda bulunamadı',
      networkError: 'Ağ bağlantı hatası',
      nicknameRequired: 'Çok oyunculu için takma ad girin',
      nicknameTooShort: 'Takma ad en az 2 karakter olmalıdır',
    },
  },
};

const EN: TranslationBundle = {
  meta: {
    title: 'Sector B — Tactical FPS',
    description: 'First-person tactical shooter featuring urban combat, full weapon gunsmith, authentic recoil, and squad warfare across six sectors.',
  },
  brand: {
    eyebrow: 'URBAN COMBAT · ALL SECTORS',
    logoWord: 'SECTOR B',
    sectorPrefix: 'SECTOR',
    hq: 'OPS HQ',
  },
  langSwitcherAria: 'Language selection',
  perf: {
    lockTitle: '45+ FPS TARGET',
    lockShort: '45+ Lock',
    modes: { auto: 'Auto', high: 'High', medium: 'Medium', low: 'Low' },
    tiers: { high: 'HIGH', medium: 'MEDIUM', low: 'LOW' },
    autoLabel: 'Auto',
    manualLabel: 'Manual',
    benchShort: 'BENCH',
    benchmarking: 'Running benchmark...',
    profileLabel: 'Performance profile',
    lastTest: 'Last run',
    live: 'Live',
    rerun: 'Rerun Benchmark',
    fpsUnit: 'FPS',
    msUnit: 'ms',
  },
  title: {
    nicknameLabel: 'CALLSIGN (MULTIPLAYER)',
    nicknamePlaceholder: 'ENTER YOUR NICKNAME',
    nicknameAria: 'Multiplayer nickname',
    publicRoom: 'PUBLIC MATCH',
    createPrivate: 'CREATE PRIVATE ROOM',
    getCode: 'GET CODE',
    loadout: 'WEAPONS & CAMO',
    modify: 'GUNSMITH',
    roomCodePlaceholder: 'ROOM CODE (E.G. A7K9M2)',
    roomCodeAria: 'Private room code',
    join: 'JOIN',
    connectingPublic: 'Joining public lobby...',
    creatingPrivate: 'Creating private room',
    joiningRoom: 'Joining room',
    playOffline: 'SOLO PLAY (OFFLINE)',
    best: 'BEST',
    mobileControlsHint: 'Left stick Move · Right area Look · Right buttons Fire / ADS',
    desktopControlsHint: 'WASD Move · Mouse Aim · Shift Sprint · R Reload · F Bayonet · G Grenade · Esc Pause',
  },
  pause: {
    title: 'PAUSED',
    host: 'HOST',
    client: 'CLIENT',
    player: 'PLAYER',
    copied: 'COPIED',
    code: 'CODE',
    resume: 'RESUME',
    restart: 'RESTART',
    loadout: 'WEAPONS & CAMO',
    leaveRoom: 'LEAVE ROOM',
    mainMenu: 'MAIN MENU',
  },
  gameover: {
    victoryTitle: 'ALL SECTORS CAPTURED',
    defeatTitle: 'POSITION LOST',
    victoryBadge: 'VICTORY',
    defeatBadge: 'DEFEAT',
    scoreBest: 'SCORE / BEST',
    eliminations: 'ELIMINATIONS',
    headshotsShort: 'HS',
    accuracy: 'ACCURACY',
    duration: 'TIME',
    playAgain: 'PLAY AGAIN',
    retry: 'RETRY',
    mainMenu: 'MAIN MENU',
  },
  hud: {
    shadowsOffTitle: 'Disable shadows [K]',
    shadowsOnTitle: 'Enable shadows [K]',
    shadowsOffAria: 'Disable shadows',
    shadowsOnAria: 'Enable shadows',
    copyRoomCode: 'Copy room code',
    gamepadConnected: 'Gamepad connected',
    hapticsOnTitle: 'Haptics [H]',
    hapticsOffTitle: 'Haptics off [H]',
    hapticsOffAria: 'Disable haptics',
    hapticsOnAria: 'Enable haptics',
    unmuteAria: 'Unmute audio',
    muteAria: 'Mute audio',
    pauseAria: 'Pause',
    headshotAria: 'Headshot',
    suppressed: 'SUPPRESSED',
    bayonetHint: '[F] BAYONET',
    blu: 'BLU',
    red: 'RED',
    hp: 'HP',
    ap: 'AP',
    reloading: 'RELOADING...',
    reloadPrompt: '[R] RELOAD',
    you: 'YOU',
    ally: 'Ally',
    bayonetWeapon: 'Bayonet',
    meleeWeapon: 'Melee',
    grenadeWeapon: 'Grenade',
    compass: { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SW', W: 'W', NW: 'NW' },
  },
  mobile: {
    lookArea: 'Aim look area',
    moveJoystick: 'Movement joystick',
    crouch: 'Crouch',
    fire: 'Fire',
    ads: 'Aim down sights',
    jump: 'Jump',
    reload: 'Reload weapon',
    grenade: 'Throw grenade',
  },
  gunsmith: {
    recovering3d: 'RESTORING 3D VIEW...',
    armory: 'ARMORY',
    tabs: { modify: 'ATTACHMENTS', camo: 'CAMO', weapons: 'WEAPONS' },
    mag: 'Mag',
    camo: 'Camo',
    suppressed: 'Suppressed',
    bayonetKey: 'Bayonet [F]',
    standard: 'Standard',
    attachmentSelect: 'ATTACHMENTS',
    close: 'Close',
    finishAndCamo: 'FINISH & CAMO',
    camoLabel: 'CAMO',
    damage: 'DAMAGE',
    range: 'RANGE',
    magShort: 'MAG',
    modifyAction: 'CUSTOMIZE',
    colorAction: 'CAMO',
    back: 'BACK',
    clearAll: 'STRIP ALL',
    viewMode: 'INSPECT',
    dragHint: 'Drag: Rotate · Scroll: Zoom',
    deploy: 'DEPLOY',
  },
  weapons: {
    m4a1x: { label: 'Rifle', penetrationLabel: '5.56 NATO' },
    m870: { label: 'Shotgun', penetrationLabel: '12 Gauge' },
    g18: { label: 'Auto Pistol', penetrationLabel: '9x19 mm Auto' },
  },
  slots: {
    optic: 'OPTIC',
    muzzle: 'MUZZLE',
    barrel: 'BARREL',
    underbarrel: 'UNDERBARREL',
    rail: 'SIDE RAIL',
    mag: 'MAGAZINE',
    stock: 'STOCK',
  },
  stats: {
    damage: 'Damage',
    range: 'Range',
    accuracy: 'Accuracy',
    recoil: 'Recoil Control',
    mobility: 'Mobility',
    reload: 'Reload',
    stealth: 'Stealth',
    suppressedShort: 'Silent',
    secUnit: 's',
    meterUnit: 'm',
  },
  tags: {
    suppressed: 'Suppressed',
    bayonet: 'Bayonet',
    laser: 'Laser Sight',
    damage: 'Damage',
    range: 'Range',
    recoilPitch: 'Vert. Recoil',
    recoilYaw: 'Horiz. Recoil',
    adsSpread: 'ADS Spread',
    hipSpread: 'Hip Spread',
    moveSpread: 'Move Spread',
    reload: 'Reload',
    rpm: 'Fire Rate',
    bullets: 'Rounds',
    lowFlash: 'Low Flash',
    zoom4x: '4x Optic Zoom',
    mobility: 'Mobility',
  },
  camos: {
    standard: { name: 'Matte Black', note: 'Factory anodized combat finish' },
    amber_tac: { name: 'Amber Tactical', note: 'White receiver · orange ops striping' },
    desert_tan: { name: 'Desert Tan', note: 'Flat sand-tan matte camouflage' },
    woodland: { name: 'Woodland', note: 'Classic olive-brown forest pattern' },
    urban_digi: { name: 'Urban Digital', note: 'Slate-charcoal pixel camo pattern' },
    arctic: { name: 'Arctic White', note: 'Snow operations ice-white finish' },
    crimson_ops: { name: 'Crimson Ops', note: 'Dark graphite · crimson accent stripes' },
    gold_spec: { name: 'Gold Spec', note: 'Brushed gold & obsidian finish' },
  },
  attachments: {
    'm4a1x:optic:none': { name: 'Iron Sights', note: 'Optic removed · clean sightline' },
    'm4a1x:optic:holo': { name: 'EOTech Holographic', note: 'Fast CQB target acquisition' },
    'm4a1x:optic:reddot': { name: 'Aimpoint Red-Dot', note: 'Lightweight 2-MOA dot optic' },
    'm4a1x:optic:acog': { name: 'ACOG 4x Optic', note: 'Long-range magnification · crisp reticle' },
    'm4a1x:muzzle:none': { name: 'Standard Muzzle', note: 'Factory A2 birdcage tip' },
    'm4a1x:muzzle:suppressor': { name: 'SOCOM Suppressor', note: 'Cuts sound signature & flash sharply' },
    'm4a1x:muzzle:brake': { name: 'Muzzle Brake', note: 'Strong vertical recoil reduction' },
    'm4a1x:muzzle:flashhider': { name: 'Flash Hider', note: 'Masks muzzle flash signature' },
    'm4a1x:muzzle:bayonet': { name: 'M9 Bayonet', note: '[F] melee strike · 95 damage' },
    'm4a1x:barrel:standard': { name: '14.5" Standard Barrel', note: 'Balanced reach and handling' },
    'm4a1x:barrel:long': { name: '18" Marksman Barrel', note: 'Higher damage & extended range' },
    'm4a1x:barrel:short': { name: '10.5" CQB Barrel', note: 'Agile handling for close quarters' },
    'm4a1x:underbarrel:none': { name: 'No Grip', note: 'Bare lower rail' },
    'm4a1x:underbarrel:vertical_grip': { name: 'Vertical Foregrip', note: 'Steady vertical recoil control' },
    'm4a1x:underbarrel:angled_grip': { name: 'Angled Foregrip', note: 'Sharper accuracy on the move' },
    'm4a1x:rail:none': { name: 'Empty Rail', note: 'No laser module mounted' },
    'm4a1x:rail:peq': { name: 'PEQ-15 Laser Module', note: 'Major hip-fire accuracy boost' },
    'm4a1x:mag:standard': { name: '30-Round Mag', note: 'Standard STANAG 5.56' },
    'm4a1x:mag:extended': { name: '45-Round Extended', note: '+50% combat capacity' },
    'm4a1x:mag:fastmag': { name: '25-Round Fast Mag', note: 'Faster tactical reloads' },
    'm4a1x:stock:standard': { name: 'Standard Stock', note: 'Collapsible combat stock' },
    'm4a1x:stock:heavy': { name: 'Heavy Support Stock', note: 'Maximum recoil stability' },
    'm4a1x:stock:cqb': { name: 'Light CQB Stock', note: 'Faster ADS & movement' },
    'm870:optic:none': { name: 'Bead Iron Sight', note: 'Classic shotgun bead sight' },
    'm870:optic:holo': { name: 'EOTech Holographic', note: 'Wide close-range sight picture' },
    'm870:optic:reddot': { name: 'Compact Red-Dot', note: 'Crisp center aiming dot' },
    'm870:muzzle:none': { name: 'Standard Bore', note: 'Open cylinder spread' },
    'm870:muzzle:suppressor': { name: '12GA Suppressor', note: 'Reduces blast noise & flash' },
    'm870:muzzle:choke': { name: 'Full Choke', note: 'Tighter buckshot · longer reach' },
    'm870:muzzle:bayonet': { name: 'Tactical Bayonet', note: '[F] melee strike · 100 damage' },
    'm870:barrel:standard': { name: 'Standard 20" Barrel', note: 'Consistent pellet balance' },
    'm870:barrel:breacher': { name: 'Breacher Short Barrel', note: 'Faster pump cycle & agility' },
    'm870:underbarrel:none': { name: 'Wood Forend', note: 'Classic factory pump grip' },
    'm870:underbarrel:vertical_grip': { name: 'Vertical Foregrip', note: 'Tames heavy pump kick' },
    'm870:rail:none': { name: 'Empty Rail', note: 'No laser mounted' },
    'm870:rail:peq': { name: 'PEQ-15 Laser Module', note: 'Tight CQB target focus' },
    'm870:mag:standard': { name: '8-Shell Tube', note: 'Standard 12-gauge capacity' },
    'm870:mag:extended': { name: '10-Shell Tube', note: '+2 extra shells' },
    'g18:optic:none': { name: 'Tritium Sights', note: 'Illuminated factory pistol sights' },
    'g18:optic:reddot': { name: 'Mini Red-Dot', note: 'Fast 9mm auto tracking' },
    'g18:muzzle:none': { name: 'Standard Muzzle', note: 'Compact factory tip' },
    'g18:muzzle:suppressor': { name: '9mm Suppressor', note: 'Low-profile silent fire' },
    'g18:muzzle:compensator': { name: 'Compensator', note: 'Tames full-auto muzzle climb' },
    'g18:barrel:standard': { name: 'Standard Barrel', note: 'Compact 9x19mm barrel' },
    'g18:barrel:threaded': { name: 'Extended Barrel', note: 'Higher velocity & reach' },
    'g18:underbarrel:none': { name: 'Empty Rail', note: 'Standard frame' },
    'g18:underbarrel:laser': { name: 'Compact Laser', note: 'Sharper moving hip-fire' },
    'g18:mag:standard': { name: '20-Round Mag', note: 'Standard pistol magazine' },
    'g18:mag:extended': { name: '33-Round Extended', note: 'Extended full-auto capacity' },
  },
  sectors: {
    A: { name: 'ALPHA', label: 'Forward HQ & Staging Base' },
    B: { name: 'BRAVO', label: 'Container Yard & Hangars' },
    C: { name: 'CHARLIE', label: 'Central Urban Bazaar' },
    D: { name: 'DELTA', label: 'Refinery & Fuel Silos' },
    E: { name: 'ECHO', label: 'Comms Ridge & Radar Outpost' },
    F: { name: 'FOXTROT', label: 'Checkpoint & Bridgehead' },
  },
  mp: {
    publicRoomCode: 'PUBLIC',
    lobbyBadge: 'LOBBY',
    lobbyTitle: 'PUBLIC LOBBY',
    lobbyPlayersLabel: 'PLAYER COUNT',
    lobbyWaitingSlot: 'Waiting...',
    lobbyWaitingMore: 'Waiting for players ({count}/{target})',
    lobbyStarting: 'Starting match...',
    lobbyLeave: 'LEAVE LOBBY',
    errors: {
      noBrowser: 'Browser environment unavailable',
      cdnTimeout: 'Network module timed out',
      cdnFailed: 'Failed to load network module',
      connectionError: 'Connection error',
      publicJoinFailed: 'Unable to join public lobby',
      privateCreateFailed: 'Could not create private room. Try again.',
      invalidCode: 'Enter a valid room code (e.g. A7K9M2)',
      signalDisconnected: 'Signaling server disconnected',
      roomTimeout: 'Room not found or timed out',
      hostDisconnected: 'Host disconnected',
      joinFailed: 'Could not join room',
      peerUnavailable: 'No active room found with that code',
      networkError: 'Network connection error',
      nicknameRequired: 'Enter a nickname for multiplayer',
      nicknameTooShort: 'Nickname must be at least 2 characters',
    },
  },
};

const RU: TranslationBundle = {
  meta: {
    title: 'Сектор B — Тактический FPS',
    description: 'Тактический шутер от первого лица: городской бой, глубокий тюнинг оружия, реалистичная отдача и захват шести секторов.',
  },
  brand: {
    eyebrow: 'ГОРОДСКОЙ БОЙ · ВСЕ СЕКТОРЫ',
    logoWord: 'СЕКТОР B',
    sectorPrefix: 'СЕКТОР',
    hq: 'ШТАБ ОПЕРАЦИИ',
  },
  langSwitcherAria: 'Выбор языка',
  perf: {
    lockTitle: 'ЦЕЛЬ 45+ FPS',
    lockShort: '45+ Цель',
    modes: { auto: 'Авто', high: 'Высок.', medium: 'Средн.', low: 'Низк.' },
    tiers: { high: 'ВЫСОК.', medium: 'СРЕДН.', low: 'НИЗК.' },
    autoLabel: 'Авто',
    manualLabel: 'Вручную',
    benchShort: 'ТЕСТ',
    benchmarking: 'Замер производительности...',
    profileLabel: 'Профиль графики',
    lastTest: 'Посл. тест',
    live: 'Сейчас',
    rerun: 'Повторить тест',
    fpsUnit: 'FPS',
    msUnit: 'мс',
  },
  title: {
    nicknameLabel: 'НИКНЕЙМ (МУЛЬТИПЛЕЕР)',
    nicknamePlaceholder: 'ВВЕДИТЕ ВАШ НИКНЕЙМ',
    nicknameAria: 'Никнейм для мультиплеера',
    publicRoom: 'ОБЩАЯ КОМНАТА',
    createPrivate: 'СОЗДАТЬ КОМНАТУ',
    getCode: 'КОД',
    loadout: 'ОРУЖИЕ И КАМУФЛЯЖ',
    modify: 'ОРУЖЕЙНАЯ',
    roomCodePlaceholder: 'КОД КОМНАТЫ (НАПР. A7K9M2)',
    roomCodeAria: 'Код приватной комнаты',
    join: 'ВОЙТИ',
    connectingPublic: 'Вход в общую комнату...',
    creatingPrivate: 'Создание комнаты',
    joiningRoom: 'Подключение к комнате',
    playOffline: 'ОДИНОЧНАЯ ИГРА (ОФЛАЙН)',
    best: 'РЕКОРД',
    mobileControlsHint: 'Левый стик Движение · Правая зона Обзор · Кнопки справа Огонь / Прицел',
    desktopControlsHint: 'WASD Движение · Мышь Прицел · Shift Бег · R Перезарядка · F Штык · G Граната · Esc Пауза',
  },
  pause: {
    title: 'ПАУЗА',
    host: 'ХОСТ',
    client: 'ИГРОК',
    player: 'ИГРОК',
    copied: 'СКОПИР.',
    code: 'КОД',
    resume: 'ПРОДОЛЖИТЬ',
    restart: 'ЗАНОВО',
    loadout: 'ОРУЖИЕ И КАМУФЛЯЖ',
    leaveRoom: 'ВЫЙТИ ИЗ КОМНАТЫ',
    mainMenu: 'ГЛАВНОЕ МЕНЮ',
  },
  gameover: {
    victoryTitle: 'ВСЕ СЕКТОРЫ ЗАХВАЧЕНЫ',
    defeatTitle: 'ПОЗИЦИЯ ПОТЕРЯНА',
    victoryBadge: 'ПОБЕДА',
    defeatBadge: 'ПОРАЖЕНИЕ',
    scoreBest: 'СЧЁТ / РЕКОРД',
    eliminations: 'УСТРАНЕНИЯ',
    headshotsShort: 'гол.',
    accuracy: 'ТОЧНОСТЬ',
    duration: 'ВРЕМЯ',
    playAgain: 'ИГРАТЬ СНОВА',
    retry: 'ПОВТОРИТЬ',
    mainMenu: 'ГЛАВНОЕ МЕНЮ',
  },
  hud: {
    shadowsOffTitle: 'Отключить тени [K]',
    shadowsOnTitle: 'Включить тени [K]',
    shadowsOffAria: 'Отключить тени',
    shadowsOnAria: 'Включить тени',
    copyRoomCode: 'Скопировать код комнаты',
    gamepadConnected: 'Геймпад подключён',
    hapticsOnTitle: 'Вибрация [H]',
    hapticsOffTitle: 'Вибрация выключена [H]',
    hapticsOffAria: 'Отключить вибрацию',
    hapticsOnAria: 'Включить вибрацию',
    unmuteAria: 'Включить звук',
    muteAria: 'Выключить звук',
    pauseAria: 'Пауза',
    headshotAria: 'В голову',
    suppressed: 'ГЛУШИТЕЛЬ',
    bayonetHint: '[F] ШТЫК',
    blu: 'МЫ',
    red: 'ВРАГ',
    hp: 'HP',
    ap: 'AP',
    reloading: 'ПЕРЕЗАРЯДКА...',
    reloadPrompt: '[R] ЗАРЯДИТЬ',
    you: 'ВЫ',
    ally: 'Союзник',
    bayonetWeapon: 'Штык',
    meleeWeapon: 'Удар',
    grenadeWeapon: 'Граната',
    compass: { N: 'С', NE: 'СВ', E: 'В', SE: 'ЮВ', S: 'Ю', SW: 'ЮЗ', W: 'З', NW: 'СЗ' },
  },
  mobile: {
    lookArea: 'Зона обзора',
    moveJoystick: 'Джойстик движения',
    crouch: 'Присесть',
    fire: 'Огонь',
    ads: 'Прицел',
    jump: 'Прыжок',
    reload: 'Перезарядить',
    grenade: 'Бросить гранату',
  },
  gunsmith: {
    recovering3d: 'ВОССТАНОВЛЕНИЕ 3D-ВИДА...',
    armory: 'ОРУЖЕЙНАЯ',
    tabs: { modify: 'ОБВЕСЫ', camo: 'КАМУФЛЯЖ', weapons: 'ОРУЖИЕ' },
    mag: 'Магазин',
    camo: 'Камуфляж',
    suppressed: 'С глушителем',
    bayonetKey: 'Штык [F]',
    standard: 'Стандарт',
    attachmentSelect: 'ВЫБОР ОБВЕСА',
    close: 'Закрыть',
    finishAndCamo: 'ПОКРЫТИЕ И КАМУФЛЯЖ',
    camoLabel: 'КАМУФЛЯЖ',
    damage: 'УРОН',
    range: 'ДАЛЬНОСТЬ',
    magShort: 'МАГАЗИН',
    modifyAction: 'ОБВЕСЫ',
    colorAction: 'ЦВЕТ',
    back: 'НАЗАД',
    clearAll: 'СНЯТЬ ВСЁ',
    viewMode: 'ОСМОТР',
    dragHint: 'Тяните: Вращать · Колесо: Масштаб',
    deploy: 'В БОЙ',
  },
  weapons: {
    m4a1x: { label: 'Автомат', penetrationLabel: '5.56 NATO' },
    m870: { label: 'Дробовик', penetrationLabel: '12 калибр' },
    g18: { label: 'Автопистолет', penetrationLabel: '9x19 мм Auto' },
  },
  slots: {
    optic: 'ПРИЦЕЛ',
    muzzle: 'ДУЛО',
    barrel: 'СТВОЛ',
    underbarrel: 'РУКОЯТЬ',
    rail: 'ПЛАНКА',
    mag: 'МАГАЗИН',
    stock: 'ПРИКЛАД',
  },
  stats: {
    damage: 'Урон',
    range: 'Дальность',
    accuracy: 'Точность',
    recoil: 'Контроль отдачи',
    mobility: 'Мобильность',
    reload: 'Перезарядка',
    stealth: 'Скрытность',
    suppressedShort: 'Тихо',
    secUnit: 'с',
    meterUnit: 'м',
  },
  tags: {
    suppressed: 'Глушитель',
    bayonet: 'Штык',
    laser: 'Лазер',
    damage: 'Урон',
    range: 'Дальность',
    recoilPitch: 'Верт. отдача',
    recoilYaw: 'Гориз. отдача',
    adsSpread: 'Разброс в приц.',
    hipSpread: 'Разброс от бедра',
    moveSpread: 'Разброс в движ.',
    reload: 'Перезарядка',
    rpm: 'Темп стрельбы',
    bullets: 'Патронов',
    lowFlash: 'Малая вспышка',
    zoom4x: '4x Оптика',
    mobility: 'Мобильность',
  },
  camos: {
    standard: { name: 'Матовый чёрный', note: 'Заводское анодированное покрытие' },
    amber_tac: { name: 'Янтарный тактический', note: 'Белый корпус · оранжевые полосы' },
    desert_tan: { name: 'Пустынный песок', note: 'Матовый песочный камуфляж' },
    woodland: { name: 'Лесной', note: 'Классический оливково-коричневый узор' },
    urban_digi: { name: 'Городская цифра', note: 'Серо-чёрный пиксельный камуфляж' },
    arctic: { name: 'Арктический белый', note: 'Снежно-белое покрытие для зимы' },
    crimson_ops: { name: 'Алый спецопераций', note: 'Тёмный графит · алые акценты' },
    gold_spec: { name: 'Золотой особый', note: 'Матовое золото и обсидиан' },
  },
  attachments: {
    'm4a1x:optic:none': { name: 'Открытый прицел', note: 'Оптика снята · чистый обзор' },
    'm4a1x:optic:holo': { name: 'EOTech Голограф.', note: 'Быстрый захват цели вблизи' },
    'm4a1x:optic:reddot': { name: 'Aimpoint Коллиматор', note: 'Лёгкая красная точка 2 MOA' },
    'm4a1x:optic:acog': { name: 'ACOG 4x Оптика', note: 'Увеличение для дальних дистанций' },
    'm4a1x:muzzle:none': { name: 'Стандартный ДТК', note: 'Заводской пламегаситель' },
    'm4a1x:muzzle:suppressor': { name: 'Глушитель SOCOM', note: 'Сильно снижает звук и вспышку' },
    'm4a1x:muzzle:brake': { name: 'Дульный тормоз', note: 'Мощное гашение верт. отдачи' },
    'm4a1x:muzzle:flashhider': { name: 'Пламегаситель', note: 'Скрывает вспышку выстрела' },
    'm4a1x:muzzle:bayonet': { name: 'Штык M9', note: '[F] ближний бой · 95 урона' },
    'm4a1x:barrel:standard': { name: 'Ствол 14.5" Стандарт', note: 'Баланс дальности и удобства' },
    'm4a1x:barrel:long': { name: 'Ствол 18" Снайпер', note: 'Выше урон и дальность боя' },
    'm4a1x:barrel:short': { name: 'Ствол 10.5" CQB', note: 'Манёвренность в помещениях' },
    'm4a1x:underbarrel:none': { name: 'Без рукояти', note: 'Пустая нижняя планка' },
    'm4a1x:underbarrel:vertical_grip': { name: 'Вертик. рукоять', note: 'Стабильный контроль отдачи' },
    'm4a1x:underbarrel:angled_grip': { name: 'Угловая рукоять', note: 'Точнее стрельба в движении' },
    'm4a1x:rail:none': { name: 'Пустая планка', note: 'Без лазерного блока' },
    'm4a1x:rail:peq': { name: 'Лазер PEQ-15', note: 'Резко повышает точность от бедра' },
    'm4a1x:mag:standard': { name: 'Магазин 30 патр.', note: 'Стандарт STANAG 5.56' },
    'm4a1x:mag:extended': { name: 'Расширенный 45 патр.', note: '+50% боекомплекта в бою' },
    'm4a1x:mag:fastmag': { name: 'Быстрый 25 патр.', note: 'Ускоренная перезарядка' },
    'm4a1x:stock:standard': { name: 'Стандартный приклад', note: 'Телескопический боевой приклад' },
    'm4a1x:stock:heavy': { name: 'Тяжёлый приклад', note: 'Максимум стабильности отдачи' },
    'm4a1x:stock:cqb': { name: 'Лёгкий CQB приклад', note: 'Быстрее прицеливание и шаг' },
    'm870:optic:none': { name: 'Мушка дробовика', note: 'Классическая круглая мушка' },
    'm870:optic:holo': { name: 'EOTech Голограф.', note: 'Широкий обзор вблизи' },
    'm870:optic:reddot': { name: 'Комп. коллиматор', note: 'Чёткая центральная точка' },
    'm870:muzzle:none': { name: 'Стандартный срез', note: 'Открытая осыпь дроби' },
    'm870:muzzle:suppressor': { name: 'Глушитель 12 калибр', note: 'Снижает грохот и вспышку' },
    'm870:muzzle:choke': { name: 'Чок-сужение', note: 'Кучная дробь · выше дальность' },
    'm870:muzzle:bayonet': { name: 'Тактический штык', note: '[F] ближний бой · 100 урона' },
    'm870:barrel:standard': { name: 'Ствол 20" Стандарт', note: 'Стабильная кучность дроби' },
    'm870:barrel:breacher': { name: 'Короткий штурмовой', note: 'Быстрая помпа и манёвренность' },
    'm870:underbarrel:none': { name: 'Деревянное цевьё', note: 'Классический хват помпы' },
    'm870:underbarrel:vertical_grip': { name: 'Вертик. рукоять', note: 'Гасит отдачу дробовика' },
    'm870:rail:none': { name: 'Пустая планка', note: 'Без лазера' },
    'm870:rail:peq': { name: 'Лазер PEQ-15', note: 'Чёткий фокус вблизи' },
    'm870:mag:standard': { name: 'Трубка на 8 патр.', note: 'Стандарт 12 калибра' },
    'm870:mag:extended': { name: 'Трубка на 10 патр.', note: '+2 доп. патрона' },
    'g18:optic:none': { name: 'Тритиевый прицел', note: 'Светящиеся заводские метки' },
    'g18:optic:reddot': { name: 'Мини-коллиматор', note: 'Быстрый контроль 9 мм' },
    'g18:muzzle:none': { name: 'Стандартный срез', note: 'Компактный выход' },
    'g18:muzzle:suppressor': { name: 'Глушитель 9 мм', note: 'Тихий выстрел для скрытности' },
    'g18:muzzle:compensator': { name: 'Компенсатор', note: 'Гасит подброс ствола очередью' },
    'g18:barrel:standard': { name: 'Стандартный ствол', note: 'Компактный ствол 9x19 мм' },
    'g18:barrel:threaded': { name: 'Удлинённый ствол', note: 'Выше скорость и дальность' },
    'g18:underbarrel:none': { name: 'Пустая планка', note: 'Стандартная рамка' },
    'g18:underbarrel:laser': { name: 'Компактный лазер', note: 'Точнее стрельба в движении' },
    'g18:mag:standard': { name: 'Магазин 20 патр.', note: 'Стандартный магазин' },
    'g18:mag:extended': { name: 'Расширенный 33 патр.', note: 'Большой запас для автоогня' },
  },
  sectors: {
    A: { name: 'АЛЬФА', label: 'Передовой штаб и база' },
    B: { name: 'БРАВО', label: 'Контейнерный двор и ангары' },
    C: { name: 'ЧАРЛИ', label: 'Центральный городской базар' },
    D: { name: 'ДЕЛЬТА', label: 'НПЗ и топливные баки' },
    E: { name: 'ЭХО', label: 'Радиовысота и радар' },
    F: { name: 'ФОКСТРОТ', label: 'Блокпост и плацдарм' },
  },
  mp: {
    publicRoomCode: 'ОБЩАЯ',
    lobbyBadge: 'ЛОББИ',
    lobbyTitle: 'ОБЩЕЕ ЛОББИ',
    lobbyPlayersLabel: 'ЧИСЛО ИГРОКОВ',
    lobbyWaitingSlot: 'Ожидание...',
    lobbyWaitingMore: 'Сбор игроков ({count}/{target})',
    lobbyStarting: 'Запуск игры...',
    lobbyLeave: 'ВЫЙТИ ИЗ ЛОББИ',
    errors: {
      noBrowser: 'Браузерная среда недоступна',
      cdnTimeout: 'Истекло время загрузки сетевого модуля',
      cdnFailed: 'Не удалось загрузить сетевой модуль',
      connectionError: 'Ошибка подключения',
      publicJoinFailed: 'Не удалось войти в общую комнату',
      privateCreateFailed: 'Не удалось создать комнату. Попробуйте снова.',
      invalidCode: 'Введите корректный код комнаты (напр. A7K9M2)',
      signalDisconnected: 'Потеряна связь с сигнальным сервером',
      roomTimeout: 'Комната не найдена или не отвечает',
      hostDisconnected: 'Соединение с хостом разорвано',
      joinFailed: 'Не удалось войти в комнату',
      peerUnavailable: 'Активная комната с таким кодом не найдена',
      networkError: 'Ошибка сетевого соединения',
      nicknameRequired: 'Введите никнейм для мультиплеера',
      nicknameTooShort: 'Никнейм должен содержать минимум 2 символа',
    },
  },
};

export const TRANSLATIONS: Record<LanguageCode, TranslationBundle> = {
  az: AZ,
  tr: TR,
  en: EN,
  ru: RU,
};

export const LOCAL_PLAYER_LABELS: readonly string[] = [
  AZ.hud.you,
  TR.hud.you,
  EN.hud.you,
  RU.hud.you,
];

export const PUBLIC_ROOM_CODES: readonly string[] = [
  AZ.mp.publicRoomCode,
  TR.mp.publicRoomCode,
  EN.mp.publicRoomCode,
  RU.mp.publicRoomCode,
];

export function resolveLanguage(raw: unknown): LanguageCode {
  if (raw === 'az' || raw === 'tr' || raw === 'en' || raw === 'ru') return raw;
  return DEFAULT_LANGUAGE;
}

export function getTranslations(lang: LanguageCode): TranslationBundle {
  return TRANSLATIONS[resolveLanguage(lang)];
}

export function loadSavedLanguage(): LanguageCode {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return DEFAULT_LANGUAGE;
    return resolveLanguage(window.localStorage.getItem(LANGUAGE_STORAGE_KEY));
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function saveLanguage(lang: LanguageCode): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, resolveLanguage(lang));
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

export function syncDocumentLanguage(lang: LanguageCode): void {
  if (typeof document === 'undefined') return;
  const code = resolveLanguage(lang);
  const t = TRANSLATIONS[code];
  document.documentElement.lang = code;
  document.title = t.meta.title;
  const setMeta = (selector: string, content: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute('content', content);
  };
  setMeta('meta[name="description"]', t.meta.description);
  setMeta('meta[property="og:title"]', t.meta.title);
  setMeta('meta[property="og:description"]', t.meta.description);
}

export function getAttachmentText(
  lang: LanguageCode,
  weaponId: WeaponId,
  att: Pick<AttachmentDef, 'slot' | 'id' | 'name' | 'shortNote'>
): LocalizedTextPair {
  const key = `${weaponId}:${att.slot}:${att.id}`;
  return getTranslations(lang).attachments[key] ?? { name: att.name, note: att.shortNote };
}

export function getCamoText(lang: LanguageCode, camoId: CamoId, fallbackName = '', fallbackNote = ''): LocalizedTextPair {
  return getTranslations(lang).camos[camoId] ?? { name: fallbackName, note: fallbackNote };
}

export function getSectorText(lang: LanguageCode, id: string, fallbackName = '', fallbackLabel = ''): { name: string; label: string } {
  const t = getTranslations(lang);
  const rec = t.sectors[id as keyof TranslationBundle['sectors']];
  return rec ?? { name: fallbackName, label: fallbackLabel };
}

export function formatLocalizedEffectTags(
  lang: LanguageCode,
  def: AttachmentDef
): { text: string; positive: boolean }[] {
  const tg = getTranslations(lang).tags;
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
  if (m.suppressed) tags.push({ text: tg.suppressed, positive: true });
  if (m.bayonetDamage) tags.push({ text: `[F] ${tg.bayonet} ${m.bayonetDamage}`, positive: true });
  if (m.hasLaser) tags.push({ text: tg.laser, positive: true });
  if (m.damageMul) pct(m.damageMul, true, tg.damage);
  if (m.rangeMul) pct(m.rangeMul, true, tg.range);
  if (m.recoilPitchMul) pct(m.recoilPitchMul, false, tg.recoilPitch);
  if (m.recoilYawMul) pct(m.recoilYawMul, false, tg.recoilYaw);
  if (m.adsSpreadMul) pct(m.adsSpreadMul, false, tg.adsSpread);
  if (m.hipSpreadMul) pct(m.hipSpreadMul, false, tg.hipSpread);
  if (m.moveSpreadMul) pct(m.moveSpreadMul, false, tg.moveSpread);
  if (m.reloadTimeMul) pct(m.reloadTimeMul, false, tg.reload);
  if (m.rpmMul) pct(m.rpmMul, true, tg.rpm);
  if (m.magSizeAdd) {
    tags.push({
      text: `${m.magSizeAdd > 0 ? '+' : ''}${m.magSizeAdd} ${tg.bullets}`,
      positive: m.magSizeAdd > 0,
    });
  }
  if (m.flashScale && m.flashScale <= 0.35) tags.push({ text: tg.lowFlash, positive: true });
  if (m.adsFovOverride && m.adsFovOverride <= 32) tags.push({ text: tg.zoom4x, positive: true });
  if (m.mobilityDelta) {
    tags.push({
      text: `${m.mobilityDelta > 0 ? '+' : ''}${m.mobilityDelta} ${tg.mobility}`,
      positive: m.mobilityDelta > 0,
    });
  }
  return tags.slice(0, 4);
}

export function localizeStatLabel(lang: LanguageCode, key: StatBarItem['key']): string {
  return getTranslations(lang).stats[key];
}

export function formatLocalizedRoomCode(lang: LanguageCode, roomCode: string): string {
  if (!roomCode) return '';
  if (PUBLIC_ROOM_CODES.includes(roomCode)) return getTranslations(lang).mp.publicRoomCode;
  return roomCode;
}

export function isLocalKillerLabel(label: string): boolean {
  return LOCAL_PLAYER_LABELS.includes(label);
}

const HQ_ROOM_LABELS: Record<string, Record<LanguageCode, string>> = {
  'atrium-south': { az: 'Cənub Giriş Zalı', tr: 'Güney Giriş Holü', en: 'South Entry Hall', ru: 'Южный вестибюль' },
  'central-hub': { az: 'Mərkəzi Dəhliz', tr: 'Merkez Koridor', en: 'Central Corridor', ru: 'Центральный коридор' },
  'west-armory': { az: 'Qərb Silah Anbarı', tr: 'Batı Silah Deposu', en: 'West Armory', ru: 'Западная оружейная' },
  'west-munitions': { az: 'Qərb Sursat Bölməsi', tr: 'Batı Mühimmat Bölümü', en: 'West Munitions', ru: 'Западный склад БП' },
  'east-briefing': { az: 'Şərq Brifinq Otağı', tr: 'Doğu Brifing Odası', en: 'East Briefing Room', ru: 'Восточный брифинг' },
  'east-command': { az: 'Şərq Komanda Mərkəzi', tr: 'Doğu Komuta Merkezi', en: 'East Command', ru: 'Восточный штаб' },
  'nw-server': { az: 'Şimal-Qərb Server Otağı', tr: 'Kuzeybatı Sunucu Odası', en: 'NW Server Room', ru: 'СЗ серверная' },
  'north-stairwell': { az: 'Şimal Pilləkən Zalı', tr: 'Kuzey Merdiven Holü', en: 'North Stairwell', ru: 'Северная лестница' },
  'ne-vault': { az: 'Şimal-Şərq Xəzinə Otağı', tr: 'Kuzeydoğu Kasa Odası', en: 'NE Vault Room', ru: 'СВ хранилище' },
  'west-depot-s': { az: 'Qərb Depo (Sursat)', tr: 'Batı Depo (Mühimmat)', en: 'West Depot (Ammo)', ru: 'Западный склад (БП)' },
  'west-depot-n': { az: 'Qərb Logistika Depo', tr: 'Batı Lojistik Deposu', en: 'West Logistics Depot', ru: 'Западная логистика' },
  'east-hangar-s': { az: 'Şərq Anqar (Zirehli)', tr: 'Doğu Hangar (Zırhlı)', en: 'East Hangar (Armor)', ru: 'Восточный ангар (техн.)' },
  'east-hangar-n': { az: 'Şərq Texniki Anqar', tr: 'Doğu Teknik Hangar', en: 'East Tech Hangar', ru: 'Восточный тех. ангар' },
  '2f-south-overwatch': { az: 'Ön Müşahidə Zalı', tr: 'Ön Gözetleme Salonu', en: 'South Overwatch', ru: 'Южный обзор' },
  '2f-west-comms': { az: 'Qərb Rabitə', tr: 'Batı Muhabere', en: 'West Comms', ru: 'Западная связь' },
  '2f-east-ops': { az: 'Şərq Qərargah', tr: 'Doğu Karargâh', en: 'East Ops', ru: 'Восточный штаб' },
  '2f-north-sniper': { az: 'Şimal Snayper Zalı', tr: 'Kuzey Keskin Nişancı', en: 'North Sniper Hall', ru: 'Северная позиция' },
};

const HQ_SPECIAL_LABELS = {
  westTerrace: { az: 'HQ 2F: Qərb Depo Terrası', tr: 'HQ 2K: Batı Depo Terası', en: 'HQ 2F: West Depot Terrace', ru: 'Штаб 2Э: Зап. терраса' },
  eastTerrace: { az: 'HQ 2F: Şərq Anqar Terrası', tr: 'HQ 2K: Doğu Hangar Terası', en: 'HQ 2F: East Hangar Terrace', ru: 'Штаб 2Э: Вост. терраса' },
  secondFloor: { az: 'HQ: 2-ci Mərtəbə', tr: 'HQ: 2. Kat', en: 'HQ: 2nd Floor', ru: 'Штаб: 2-й этаж' },
  sectorPrefix: { az: 'SEKTOR', tr: 'SEKTÖR', en: 'SECTOR', ru: 'СЕКТОР' },
  enemyFallback: { az: 'Düşmən', tr: 'Düşman', en: 'Enemy', ru: 'Враг' },
} as const;

export function getHqRoomLabel(lang: LanguageCode, roomId: string, fallbackName: string, isSecondFloor: boolean): string {
  const code = resolveLanguage(lang);
  const localized = HQ_ROOM_LABELS[roomId]?.[code] ?? fallbackName;
  const floorPrefix = isSecondFloor ? (code === 'tr' ? 'HQ 2K' : code === 'ru' ? 'Штаб 2Э' : 'HQ 2F') : code === 'ru' ? 'Штаб' : 'HQ';
  return `${floorPrefix}: ${localized}`;
}

export function getHqTerraceLabel(lang: LanguageCode, side: 'west' | 'east'): string {
  const code = resolveLanguage(lang);
  return side === 'west' ? HQ_SPECIAL_LABELS.westTerrace[code] : HQ_SPECIAL_LABELS.eastTerrace[code];
}

export function getHqSecondFloorLabel(lang: LanguageCode): string {
  return HQ_SPECIAL_LABELS.secondFloor[resolveLanguage(lang)];
}

export function getSectorCodeLabel(lang: LanguageCode, sectorId: string): string {
  return `${HQ_SPECIAL_LABELS.sectorPrefix[resolveLanguage(lang)]} ${sectorId}`;
}

export function getEnemyFallbackName(lang: LanguageCode): string {
  return HQ_SPECIAL_LABELS.enemyFallback[resolveLanguage(lang)];
}

export function localizeKillFeedEntry(
  lang: LanguageCode,
  item: { killer: string; victim: string; weapon: string }
): { killer: string; victim: string; weapon: string } {
  const t = getTranslations(lang).hud;
  const killer = LOCAL_PLAYER_LABELS.includes(item.killer) ? t.you : item.killer;
  const isAlly =
    item.victim === AZ.hud.ally ||
    item.victim === TR.hud.ally ||
    item.victim === EN.hud.ally ||
    item.victim === RU.hud.ally;
  const victim = isAlly ? t.ally : item.victim;
  const wLower = item.weapon.toLowerCase();
  let weapon = item.weapon;
  if ([AZ.hud.bayonetWeapon, TR.hud.bayonetWeapon, EN.hud.bayonetWeapon, RU.hud.bayonetWeapon].some((s) => s.toLowerCase() === wLower)) {
    weapon = t.bayonetWeapon;
  } else if ([AZ.hud.meleeWeapon, TR.hud.meleeWeapon, EN.hud.meleeWeapon, RU.hud.meleeWeapon].some((s) => s.toLowerCase() === wLower)) {
    weapon = t.meleeWeapon;
  } else if ([AZ.hud.grenadeWeapon, TR.hud.grenadeWeapon, EN.hud.grenadeWeapon, RU.hud.grenadeWeapon].some((s) => s.toLowerCase() === wLower)) {
    weapon = t.grenadeWeapon;
  }
  return { killer, victim, weapon };
}

export function localizeMpError(lang: LanguageCode, raw: string | null): string | null {
  if (!raw) return null;
  const t = getTranslations(lang).mp.errors;
  // Support canonical error keys stored directly OR raw Azerbaijani/English strings
  if (raw in t) return t[raw as MpMessageKey];
  const entries = Object.entries(AZ.mp.errors) as Array<[MpMessageKey, string]>;
  for (const [key, azText] of entries) {
    if (raw === azText) return t[key];
  }
  return raw;
}
