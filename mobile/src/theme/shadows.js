import { Platform } from 'react-native';
import { lightColors } from './colors';

export function createShadows(colors = lightColors) {
  return {
    card: Platform.select({
      ios: {
        shadowColor: colors.shadow,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.06,
        shadowRadius: 20,
      },
      android: { elevation: 2 },
      default: {},
    }),
  };
}

export const shadows = createShadows(lightColors);
