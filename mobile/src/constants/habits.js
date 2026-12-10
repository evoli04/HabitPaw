export const FREQUENCIES = [
  { value: 'daily', label: 'Her gün' },
  { value: 'weekdays', label: 'Hafta içi' },
  { value: 'weekends', label: 'Hafta sonu' },
];

export function getFrequencyLabel(value) {
  return FREQUENCIES.find((item) => item.value === value)?.label ?? value;
}

export const FIRST_HABIT_SUGGESTIONS = [
  'Su iç',
  '10 dk yürüyüş',
  'Kitap oku',
  '5 dk esneme',
  'Erken uyu',
  'Günlük yaz',
];

export const FIRST_HABIT_MAX_LENGTH = 100;

/** AsyncStorage key holding `{ title, frequency }` chosen in onboarding until the user signs in. */
export const PENDING_FIRST_HABIT_KEY = 'habitpaw_pending_first_habit';
