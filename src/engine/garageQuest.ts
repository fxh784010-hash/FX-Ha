import type {
  GaragePartSpawn,
  GarageQuestState,
  QuestTargetMarker,
} from './types';

export const GARAGE_POS = {
  x: -26,
  z: 26,
  interactX: -30.2,
  interactZ: 26.2,
};

export const GARAGE_REWARD_MONEY = 500;

export const VILLAGE_SPARE_PARTS: GaragePartSpawn[] = [
  { id: 'part-engine-belt', labelAr: 'سير المحرك', x: -41.5, z: 36.5 },
  { id: 'part-spark-kit', labelAr: 'مجموعة البوجيهات', x: -49.5, z: 32.5 },
  { id: 'part-oil-filter', labelAr: 'فلتر الزيت', x: -38.5, z: 43.5 },
];

export function createInitialGarageQuest(): GarageQuestState {
  return {
    stage: 'visit_garage',
    partsCollected: 0,
    totalParts: VILLAGE_SPARE_PARTS.length,
    collectedPartIds: [],
    rewardMoney: GARAGE_REWARD_MONEY,
  };
}

export function startGarageRepairQuest(state: GarageQuestState): GarageQuestState {
  if (state.stage !== 'visit_garage') return state;
  return {
    ...state,
    stage: 'collect_parts',
    partsCollected: 0,
    collectedPartIds: [],
  };
}

export function collectGarageSparePart(
  state: GarageQuestState,
  partId: string,
): GarageQuestState {
  if (state.stage !== 'collect_parts') return state;
  if (state.collectedPartIds.includes(partId)) return state;
  if (!VILLAGE_SPARE_PARTS.some((p) => p.id === partId)) return state;

  const nextCollected = [...state.collectedPartIds, partId];
  const nextCount = nextCollected.length;
  return {
    ...state,
    partsCollected: nextCount,
    collectedPartIds: nextCollected,
    stage: nextCount >= state.totalParts ? 'return_garage' : 'collect_parts',
  };
}

export function completeGarageRepairQuest(state: GarageQuestState): {
  nextState: GarageQuestState;
  rewardEarned: number;
} {
  if (state.stage !== 'return_garage') {
    return { nextState: state, rewardEarned: 0 };
  }
  return {
    nextState: {
      ...state,
      stage: 'completed',
    },
    rewardEarned: state.rewardMoney,
  };
}

export function getGarageQuestMarkers(state: GarageQuestState): QuestTargetMarker[] {
  if (state.stage === 'visit_garage' || state.stage === 'return_garage') {
    return [
      {
        x: GARAGE_POS.x,
        z: GARAGE_POS.z,
        labelAr: state.stage === 'visit_garage' ? 'المرآب (ابدأ المهمة)' : 'المرآب (سلّم القطع)',
        kind: 'garage',
      },
    ];
  }
  if (state.stage === 'collect_parts') {
    return VILLAGE_SPARE_PARTS.filter((p) => !state.collectedPartIds.includes(p.id)).map((p) => ({
      x: p.x,
      z: p.z,
      labelAr: p.labelAr,
      kind: 'part',
    }));
  }
  return [];
}

export function getGarageQuestPromptText(state: GarageQuestState): {
  titleAr: string;
  subtitleAr: string;
} | null {
  switch (state.stage) {
    case 'visit_garage':
      return {
        titleAr: 'مهمة: زيارة المرآب',
        subtitleAr: 'توجه إلى المرآب في قرية الأفق',
      };
    case 'collect_parts':
      return {
        titleAr: `إصلاح السيارة (${state.partsCollected}/${state.totalParts})`,
        subtitleAr: 'اجمع 3 قطع غيار داخل القرية',
      };
    case 'return_garage':
      return {
        titleAr: 'تم جمع القطع (3/3)',
        subtitleAr: 'عد إلى المرآب لإتمام الإصلاح والحصول على $500',
      };
    case 'completed':
      return null;
  }
}
