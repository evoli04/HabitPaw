import { apiRequest } from './apiClient';

export function getProgress(range = 'week') {
  const safeRange = range === 'month' ? 'month' : 'week';
  return apiRequest(`/progress?range=${encodeURIComponent(safeRange)}`);
}
