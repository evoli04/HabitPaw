export type BadgeCategory = 'start' | 'streak' | 'completions' | 'shop';

export interface BadgeDefinition {
  id: string;
  name: string;
  description: string;
  /** Ionicons glyph name; the client renders it, no artwork is served. */
  icon: string;
  category: BadgeCategory;
  /** How to earn it — shown on locked badges. */
  hint: string;
}

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 365] as const;
export const COMPLETION_MILESTONES = [10, 50, 100, 500] as const;

/** Fixed order: the badges grid renders them exactly like this. */
export const BADGE_CATALOG: readonly BadgeDefinition[] = [
  {
    id: 'first_habit',
    name: 'İlk Adım',
    description: 'İlk alışkanlığını oluşturdun',
    icon: 'footsteps',
    category: 'start',
    hint: 'İlk alışkanlığını oluştur',
  },
  {
    id: 'first_completion',
    name: 'İlk Tamamlama',
    description: 'İlk alışkanlığını tamamladın',
    icon: 'checkmark-circle',
    category: 'start',
    hint: 'Bir alışkanlığı tamamla',
  },
  {
    id: 'first_perfect_day',
    name: 'Mükemmel Gün',
    description: 'Bir günün bütün alışkanlıklarını tamamladın',
    icon: 'star',
    category: 'start',
    hint: 'Bir günün bütün alışkanlıklarını tamamla',
  },
  {
    id: 'streak_3',
    name: '3 Günlük Seri',
    description: '3 gün üst üste',
    icon: 'flame',
    category: 'streak',
    hint: '3 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_7',
    name: 'Haftalık Seri',
    description: '7 gün üst üste',
    icon: 'flame',
    category: 'streak',
    hint: '7 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_14',
    name: 'İki Haftalık Seri',
    description: '14 gün üst üste',
    icon: 'flame',
    category: 'streak',
    hint: '14 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_30',
    name: 'Aylık Seri',
    description: '30 gün üst üste',
    icon: 'bonfire',
    category: 'streak',
    hint: '30 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_50',
    name: '50 Günlük Seri',
    description: '50 gün üst üste',
    icon: 'bonfire',
    category: 'streak',
    hint: '50 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_100',
    name: '100 Günlük Seri',
    description: '100 gün üst üste',
    icon: 'trophy',
    category: 'streak',
    hint: '100 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'streak_365',
    name: 'Yıllık Seri',
    description: '365 gün üst üste',
    icon: 'ribbon',
    category: 'streak',
    hint: '365 gün üst üste en az bir alışkanlık tamamla',
  },
  {
    id: 'completions_10',
    name: '10 Tamamlama',
    description: 'Toplam 10 alışkanlık tamamladın',
    icon: 'paw',
    category: 'completions',
    hint: 'Toplam 10 tamamlamaya ulaş',
  },
  {
    id: 'completions_50',
    name: '50 Tamamlama',
    description: 'Toplam 50 alışkanlık tamamladın',
    icon: 'paw',
    category: 'completions',
    hint: 'Toplam 50 tamamlamaya ulaş',
  },
  {
    id: 'completions_100',
    name: '100 Tamamlama',
    description: 'Toplam 100 alışkanlık tamamladın',
    icon: 'medal',
    category: 'completions',
    hint: 'Toplam 100 tamamlamaya ulaş',
  },
  {
    id: 'completions_500',
    name: '500 Tamamlama',
    description: 'Toplam 500 alışkanlık tamamladın',
    icon: 'medal',
    category: 'completions',
    hint: 'Toplam 500 tamamlamaya ulaş',
  },
  {
    id: 'first_purchase',
    name: 'İlk Alışveriş',
    description: 'Mağazadan ilk alışverişini yaptın',
    icon: 'bag-handle',
    category: 'shop',
    hint: 'Mağazadan bir şey satın al',
  },
];

const BY_ID = new Map(BADGE_CATALOG.map((badge) => [badge.id, badge]));

export function findBadge(id: string): BadgeDefinition | undefined {
  return BY_ID.get(id);
}

export function isBadgeId(id: string): boolean {
  return BY_ID.has(id);
}

export function streakBadgeId(days: number): string {
  return `streak_${days}`;
}

export function completionsBadgeId(count: number): string {
  return `completions_${count}`;
}

/** Streak badges whose threshold `days` has reached. */
export function streakBadgesFor(days: number): string[] {
  return STREAK_MILESTONES.filter((n) => days >= n).map(streakBadgeId);
}

/** Completion-count badges whose threshold `count` has reached. */
export function completionBadgesFor(count: number): string[] {
  return COMPLETION_MILESTONES.filter((n) => count >= n).map(
    completionsBadgeId,
  );
}
