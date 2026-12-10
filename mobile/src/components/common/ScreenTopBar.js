import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../../hooks/useAppTheme';
import { spacing } from '../../theme/spacing';
import CoinBadge from '../coins/CoinBadge';
import StreakCounter from '../gamification/StreakCounter';

/**
 * Opaque safe-area top bar for main tab screens with a StreakCounter on the left and a right-aligned CoinBadge.
 */
export default function ScreenTopBar() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View style={styles.bar}>
        <View style={styles.leftSlot}>
          <StreakCounter />
        </View>
        <CoinBadge />
      </View>
    </SafeAreaView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    safeArea: {
      backgroundColor: colors.background,
    },
    bar: {
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.xs,
      paddingBottom: spacing.sm,
    },
    leftSlot: {
      flex: 1,
      alignItems: 'flex-start',
    },
  });
