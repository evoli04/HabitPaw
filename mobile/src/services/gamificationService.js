import { apiRequest } from './apiClient';

export const getStreak = () => apiRequest('/gamification/streak');

export const getBadges = () => apiRequest('/gamification/badges');

export const markBadgesSeen = (badgeIds) =>
  apiRequest('/gamification/badges/seen', { method: 'POST', body: { badgeIds } });
