import type {
  AudioSettings,
  MissionState,
  WorldBuildingDef,
  WorldHiddenSiteDef,
  WorldLandmark,
  WorldNpcDef,
  WorldTargetDef,
  WorldVehicleDef,
} from '../engine/types';

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.75,
  environmentVolume: 0.85,
  vehicleVolume: 0.8,
  characterVolume: 0.85,
  weaponsVolume: 0.8,
  muted: false,
};

/**
 * Single authoritative registry of all discoverable world landmarks.
 * Both 3D procedural builders, terrain pad smoothing, minimap, and tactical map read from this list.
 */
export const WORLD_LANDMARKS: WorldLandmark[] = [
  {
    id: 'outpost-alpha',
    nameEn: 'Frontier Outpost',
    nameAr: 'نقطة الحدود',
    x: 10,
    z: -14,
    kind: 'outpost',
  },
  {
    id: 'lakeside-dock',
    nameEn: 'Crystal Lake Pier',
    nameAr: 'رصيف البحيرة',
    x: -74,
    z: -56,
    kind: 'dock',
  },
  {
    id: 'pine-cabin',
    nameEn: 'Pinewood Cabin',
    nameAr: 'كوخ غابة الصنوبر',
    x: -92,
    z: 62,
    kind: 'cabin',
  },
  {
    id: 'desert-camp',
    nameEn: 'Sunstone Oasis',
    nameAr: 'واحة الصخور الصحراوية',
    x: 128,
    z: 86,
    kind: 'desert_camp',
  },
  {
    id: 'horizon-village',
    nameEn: 'Horizon Village',
    nameAr: 'قرية الأفق',
    x: -44,
    z: 34,
    kind: 'village',
  },
  {
    id: 'horizon-garage',
    nameEn: 'Horizon Garage',
    nameAr: 'مرآب القرية',
    x: -26,
    z: 26,
    kind: 'garage',
  },
  {
    id: 'summit-beacon',
    nameEn: 'North Peak Beacon',
    nameAr: 'منارة القمة الشمالية',
    x: 18,
    z: -148,
    kind: 'beacon',
  },
  {
    id: 'horizon-gas-station',
    nameEn: 'Horizon Fuel Station',
    nameAr: 'محطة وقود الأفق',
    x: 32,
    z: 74,
    kind: 'gas_station',
  },
  {
    id: 'horizon-farmland',
    nameEn: 'Horizon Rural Farm',
    nameAr: 'مزرعة الأفق الريفية',
    x: -54,
    z: 108,
    kind: 'farm',
  },
];

/**
 * Hidden exploration relics / ruins across mountains, deep forest, and outer desert.
 * Only shown on tactical map after discovery; tracks real collectible rewards.
 */
export const WORLD_HIDDEN_SITES: WorldHiddenSiteDef[] = [
  {
    id: 'hidden-waterfall-ruin',
    nameAr: 'أطلال الشلال المخفية',
    nameEn: 'Hidden Cascade Ruins',
    descriptionAr: 'آثار حجرية قديمة تطل على البحيرة الكريستالية في الشمال الغربي.',
    x: -134,
    z: -92,
    rewardMoney: 200,
  },
  {
    id: 'hidden-forest-shrine',
    nameAr: 'مزار الغابة القديم',
    nameEn: 'Ancient Forest Shrine',
    descriptionAr: 'نصب خشبي وحجري مخفي في أعماق غابة الصنوبر الغربية.',
    x: -138,
    z: 28,
    rewardMoney: 200,
  },
  {
    id: 'hidden-desert-monolith',
    nameAr: 'مسلة الكثبان الصحراوية',
    nameEn: 'Ancient Dune Monolith',
    descriptionAr: 'مسلة أثرية صامدة وسط الكثبان الذهبية في أقصى الجنوب الشرقي.',
    x: 168,
    z: 126,
    rewardMoney: 250,
  },
];

/**
 * Exact 3D building footprints derived from proceduralProps placements so the Tactical Map matches 3D positions 1:1.
 */
export const WORLD_BUILDINGS: WorldBuildingDef[] = [
  { id: 'bld-outpost-cabin', nameAr: 'كوخ نقطة الحدود', x: 16, z: -16, w: 6.0, h: 5.0, color: '#cbd5e1' },
  { id: 'bld-outpost-tower', nameAr: 'برج المراقبة', x: 20, z: -22, w: 3.4, h: 3.4, color: '#94a3b8' },
  { id: 'bld-village-hall', nameAr: 'قاعة القرية', x: -44, z: 23, w: 8.6, h: 7.6, color: '#e2e8f0' },
  { id: 'bld-horizon-garage', nameAr: 'مرآب القرية', x: -26, z: 26, w: 7.6, h: 6.4, color: '#facc15' },
  { id: 'bld-cottage-1', nameAr: 'منزل القرية الغربي', x: -56, z: 36, w: 5.0, h: 4.5, color: '#d6c8b4' },
  { id: 'bld-cottage-2', nameAr: 'منزل القرية الشرقي', x: -33, z: 41, w: 5.0, h: 4.5, color: '#d6c8b4' },
  { id: 'bld-cottage-3', nameAr: 'منزل القرية الجنوبي الغربي', x: -54, z: 48, w: 4.8, h: 4.4, color: '#d6c8b4' },
  { id: 'bld-cottage-4', nameAr: 'منزل القرية الجنوبي الشرقي', x: -35, z: 50, w: 4.8, h: 4.4, color: '#d6c8b4' },
  { id: 'bld-pine-cabin', nameAr: 'كوخ غابة الصنوبر', x: -92, z: 62, w: 5.6, h: 4.6, color: '#9a7148' },
  { id: 'bld-desert-oasis', nameAr: 'بيت واحة الصحراء', x: 128, z: 86, w: 5.2, h: 4.5, color: '#e7d5b5' },
  { id: 'bld-gas-canopy', nameAr: 'محطة وقود الأفق', x: 31, z: 74, w: 9.0, h: 6.5, color: '#f97316' },
  { id: 'bld-gas-kiosk', nameAr: 'متجر المحطة', x: 37.5, z: 74, w: 4.5, h: 5.2, color: '#e2e8f0' },
  { id: 'bld-farm-house', nameAr: 'بيت المزرعة', x: -58, z: 103, w: 5.6, h: 4.8, color: '#d6b48c' },
  { id: 'bld-farm-barn', nameAr: 'حظيرة المزرعة', x: -49, z: 113, w: 7.4, h: 6.0, color: '#b91c1c' },
];

export const WORLD_VEHICLES: WorldVehicleDef[] = [
  {
    id: 'rover-outpost',
    kind: 'offroad_4x4',
    nameAr: 'سيارة الاستكشاف 4×4',
    nameEn: 'Frontier 4x4',
    x: 6.2,
    z: -5.5,
    yaw: -0.35,
    color: 0xd97706,
    maxSpeed: 23,
  },
  {
    id: 'pickup-village',
    kind: 'pickup',
    nameAr: 'شاحنة القرية',
    nameEn: 'Horizon Pickup',
    x: -32,
    z: 30.5,
    yaw: 1.25,
    color: 0x0284c7,
    maxSpeed: 19,
  },
  {
    id: 'buggy-oasis',
    kind: 'buggy',
    nameAr: 'مركبة الصحراء السريعة',
    nameEn: 'Sandstone Buggy',
    x: 117,
    z: 80,
    yaw: -2.1,
    color: 0x4d7c0f,
    maxSpeed: 27,
  },
  {
    id: 'pickup-farmland',
    kind: 'pickup',
    nameAr: 'شاحنة المزرعة الريفية',
    nameEn: 'Farm Utility Pickup',
    x: -44,
    z: 103.5,
    yaw: -0.95,
    color: 0x15803d,
    maxSpeed: 18,
  },
];

/**
 * Interactive Low-Poly shooting range targets set cleanly east of Frontier Outpost.
 */
export const WORLD_TARGETS: WorldTargetDef[] = [
  { id: 'target-range-1', x: 25, z: -4, kind: 'bullseye', labelAr: 'هدف قريب 1' },
  { id: 'target-range-2', x: 29, z: -7, kind: 'bullseye', labelAr: 'هدف متوسط 2' },
  { id: 'target-range-3', x: 33, z: -3, kind: 'crate', labelAr: 'صندوق تدريب 3' },
  { id: 'target-range-4', x: 36, z: -9, kind: 'bullseye', labelAr: 'هدف بعيد 4' },
  { id: 'target-range-5', x: 27, z: 3, kind: 'crate', labelAr: 'صندوق تدريب 5' },
  { id: 'target-range-6', x: 39, z: -2, kind: 'bullseye', labelAr: 'هدف احترافي 6' },
];

export const WORLD_NPCS: WorldNpcDef[] = [
  {
    id: 'npc-tariq',
    nameAr: 'الحارس طارق',
    nameEn: 'Ranger Tariq',
    roleAr: 'حارس نقطة الحدود',
    locationAr: 'نقطة الحدود الشرقية',
    coatColor: 0x1d4ed8,
    hatColor: 0x78350f,
    policy: 'patrol',
    waypoints: [
      [11, -12],
      [19, -14],
      [16, -21],
    ],
    speed: 1.5,
    lines: [
      {
        ar: 'أهلاً بك في FX: LOST HORIZON! المنطقة آمنة، ويمكنك ركوب سيارة الدفع الرباعي لاستكشاف القرية أو الاتجاه جنوبًا نحو محطة الوقود.',
        en: 'Welcome to FX: LOST HORIZON! Take the 4x4 to explore Horizon Village or drive south to the Fuel Station.',
      },
      {
        ar: 'منارة القمة الشمالية تقع خلف الجبال، وهناك 3 مواقع أثرية مخفية تنتظر من يكتشفها.',
        en: 'The North Peak Beacon sits above the ridge, and 3 hidden sites await discovery.',
      },
    ],
  },
  {
    id: 'npc-layla',
    nameAr: 'التاجرة ليلى',
    nameEn: 'Merchant Layla',
    roleAr: 'بائعة سوق القرية',
    locationAr: 'سوق قرية الأفق',
    coatColor: 0x9333ea,
    hatColor: 0xf59e0b,
    policy: 'stall_pace',
    waypoints: [
      [-47, 36.2],
      [-41, 36.8],
    ],
    speed: 1.2,
    lines: [
      {
        ar: 'مرحبًا بك في سوق قرية الأفق! يمكنك الدخول إلى قاعة القرية المفتوحة لتفقد خريطة الاستكشاف.',
        en: 'Welcome to the Horizon Village market! Walk inside the open Village Hall nearby.',
      },
      {
        ar: 'نشتري منتجات مزرعة الأفق في الجنوب الغربي، ونرحب بالمستكشفين كل صباح.',
        en: 'We trade produce from the Rural Farm to the southwest every morning.',
      },
    ],
    missionId: 'visit-village',
  },
  {
    id: 'npc-sami',
    nameAr: 'الميكانيكي سامي',
    nameEn: 'Mechanic Sami',
    roleAr: 'فني المركبات',
    locationAr: 'ساحة مرآب القرية',
    coatColor: 0x0f766e,
    hatColor: 0x334155,
    policy: 'garage_loop',
    waypoints: [
      [-34, 29],
      [-37, 25],
      [-31, 24],
      [-30, 30],
    ],
    speed: 1.85,
    lines: [
      {
        ar: 'جهزت لك شاحنة القرية عند المدخل! اقترب منها واضغط F أو زر الركوب للانطلاق.',
        en: 'The Horizon Pickup is tuned and ready outside! Press F or the vehicle button to drive.',
      },
      {
        ar: 'تذكر أن الطريق السريع جنوبًا يمر بمحاذاة محطة وقود الأفق إذا أردت فحص سيارتك.',
        en: 'The highway heading south passes right alongside the Horizon Fuel Station.',
      },
    ],
  },
  {
    id: 'npc-noura',
    nameAr: 'المرشدة نورا',
    nameEn: 'Guide Noura',
    roleAr: 'دليلة البحيرات والغابات',
    locationAr: 'المدخل الشمالي للقرية',
    coatColor: 0xbe123c,
    hatColor: 0xfef3c7,
    policy: 'trail_stroll',
    waypoints: [
      [-51, 28],
      [-57, 19],
      [-49, 32],
    ],
    speed: 1.45,
    lines: [
      {
        ar: 'البحيرة الكريستالية شمال غرب القرية هادئة جدًا، وخلفها على المرتفع توجد أطلال الشلال المخفية.',
        en: 'Crystal Lake lies northwest of the village, with ancient waterfall ruins hidden on the far cliff.',
      },
      {
        ar: 'في قلب غابة الصنوبر غربًا يختبئ مزار الغابة القديم لمن يحب الاستكشاف سيرًا.',
        en: 'Deep inside the western pine forest hides an Ancient Forest Shrine.',
      },
    ],
  },
  {
    id: 'npc-khaled',
    nameAr: 'رئيس المرآب خالد',
    nameEn: 'Garage Chief Khaled',
    roleAr: 'كبير الميكانيكيين',
    locationAr: 'داخل مرآب قرية الأفق',
    coatColor: 0xb45309,
    hatColor: 0x1e293b,
    policy: 'garage_work',
    waypoints: [[-24.2, 27.6]],
    speed: 0,
    seatYaw: 1.5,
    lines: [
      {
        ar: 'مرحبًا بك في مرآب الأفق! تفاعل مع طاولة العمل خلفي لبدء مهمة جمع 3 قطع غيار داخل القرية.',
        en: 'Welcome to Horizon Garage! Check the workbench behind me to start collecting 3 spare parts.',
      },
      {
        ar: 'عند إحضار القطع الثلاث ستحصل على مكافأة $500 مباشرة!',
        en: 'Bring all 3 parts back here to earn a $500 reward!',
      },
    ],
  },
  {
    id: 'npc-omar',
    nameAr: 'القروي عمر',
    nameEn: 'Villager Omar',
    roleAr: 'من سكان قرية الأفق',
    locationAr: 'ساحة البئر بالقرية',
    coatColor: 0x15803d,
    hatColor: 0xd6d3d1,
    policy: 'plaza_wander',
    waypoints: [
      [-49, 39],
      [-42, 46],
      [-37, 41],
      [-45, 36.5],
    ],
    speed: 1.35,
    lines: [
      {
        ar: 'تعيش قريتنا بهدوء بين البئر والسوق وقاعة القرية، وعند حلول الليل تسمع أصوات الصراصير حول الحقول.',
        en: 'Our village thrives around the stone well and market stalls, with quiet crickets at night.',
      },
    ],
  },
  {
    id: 'npc-amina',
    nameAr: 'الجدة أمينة',
    nameEn: 'Elder Amina',
    roleAr: 'راوية قصص القرية',
    locationAr: 'مقعد ساحة قرية الأفق',
    coatColor: 0x7c2d12,
    hatColor: 0xfde68a,
    policy: 'bench_sit',
    waypoints: [[-47.2, 31.4]],
    speed: 0,
    seatYaw: 0.45,
    lines: [
      {
        ar: 'أجلس هنا كل يوم أراقب المسافرين. إن زرت المزرعة الريفية جنوبًا أو واحة الصحراء شرقًا فستكتشف جمال هذه الأرض.',
        en: 'I sit here each day watching travelers pass. Visit the southern farm and eastern oasis!',
      },
      {
        ar: 'يُقال إن هناك مسلة قديمة مدفونة بين الكثبان بعد واحة الصخور الصحراوية.',
        en: 'Legend speaks of an ancient monolith deep in the dunes beyond Sunstone Oasis.',
      },
    ],
  },
  {
    id: 'npc-hassan',
    nameAr: 'المشرف حسن',
    nameEn: 'Attendant Hassan',
    roleAr: 'مسؤول محطة الوقود',
    locationAr: 'محطة وقود الأفق (الطريق السريع)',
    coatColor: 0xea580c,
    hatColor: 0x0f172a,
    policy: 'station_work',
    waypoints: [
      [34.8, 72.2],
      [34.8, 76.0],
    ],
    speed: 1.05,
    lines: [
      {
        ar: 'أهلاً بك في محطة وقود الأفق! يمكنك استخدام مضخات الوقود لصيانة المركبات وفحص ضغط الإطارات مجانًا.',
        en: 'Welcome to Horizon Fuel Station! Use the pumps anytime for complimentary vehicle servicing.',
      },
      {
        ar: 'اتجه غربًا عبر الطريق الترابي من هنا إذا أردت زيارة مزرعة الأفق الريفية.',
        en: 'Follow the dirt branch west from the highway to reach Horizon Rural Farm.',
      },
    ],
    missionId: 'visit-gas-station',
  },
  {
    id: 'npc-salem',
    nameAr: 'المزارع سالم',
    nameEn: 'Farmer Salem',
    roleAr: 'صاحب مزرعة الأفق',
    locationAr: 'مزرعة الأفق الريفية',
    coatColor: 0x4d7c0f,
    hatColor: 0xd97706,
    policy: 'farm_work',
    waypoints: [
      [-55.5, 107.2],
      [-51.8, 108.5],
      [-54.5, 113.0],
    ],
    speed: 1.25,
    lines: [
      {
        ar: 'حياك الله في مزرعة الأفق! الطاحونة الهوائية تدور طوال اليوم لتسقية المحاصيل، والشاحنة الخضراء جاهزة لخدمتك.',
        en: 'Welcome to Horizon Farm! Our windmill keeps the crops irrigated and the green pickup is parked by the barn.',
      },
    ],
    missionId: 'visit-farmland',
  },
];

export const INITIAL_MISSIONS: MissionState[] = [
  {
    id: 'visit-village',
    titleAr: 'استكشاف قرية الأفق',
    titleEn: 'Explore Horizon Village',
    descriptionAr: 'توجّه جنوب غرب نقطة البداية وتحدث مع التاجرة ليلى أو تفحّص قاعة القرية.',
    targetX: -44,
    targetZ: 34,
    completed: false,
  },
  {
    id: 'drive-vehicle',
    titleAr: 'قيادة مركبة استكشاف',
    titleEn: 'Drive an Expedition Vehicle',
    descriptionAr: 'اقترب من أي سيارة واضغط زر الدخول (F أو زر السيارة) للقيادة.',
    targetX: 6.2,
    targetZ: -5.5,
    completed: false,
  },
  {
    id: 'visit-gas-station',
    titleAr: 'زيارة محطة وقود الأفق',
    titleEn: 'Visit Horizon Fuel Station',
    descriptionAr: 'قد سيارتك جنوبًا على الطريق الأسفلتي وتوقف عند محطة الوقود لخدمة المركبة.',
    targetX: 32,
    targetZ: 74,
    completed: false,
  },
  {
    id: 'visit-farmland',
    titleAr: 'اكتشاف المزرعة الريفية',
    titleEn: 'Explore Horizon Rural Farm',
    descriptionAr: 'اتبع الطريق الترابي جنوب غرب القرية لزيارة المزرعة والطاحونة والتحدث مع سالم.',
    targetX: -54,
    targetZ: 108,
    completed: false,
  },
  {
    id: 'reach-beacon',
    titleAr: 'تفعيل منارة القمة الشمالية',
    titleEn: 'Activate North Peak Beacon',
    descriptionAr: 'اصعد نحو القمم الشمالية وفعل منارة القمة.',
    targetX: 18,
    targetZ: -148,
    completed: false,
  },
  {
    id: 'explore-oasis',
    titleAr: 'اكتشاف واحة الصخور الصحراوية',
    titleEn: 'Discover Sunstone Oasis',
    descriptionAr: 'اتجه إلى الصحراء الذهبية في الجنوب الشرقي.',
    targetX: 128,
    targetZ: 86,
    completed: false,
  },
  {
    id: 'discover-hidden-sites',
    titleAr: 'العثور على المواقع المخفية (0/3)',
    titleEn: 'Discover Hidden Sites (0/3)',
    descriptionAr: 'ابحث عن المواقع الأثرية الثلاثة المخفية في الشمال والغابة والصحراء.',
    targetX: -134,
    targetZ: -92,
    completed: false,
  },
];
