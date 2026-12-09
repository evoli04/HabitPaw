import { Text, View } from 'react-native';
import { useAppTheme } from '../../hooks/useAppTheme';

export default function CoinIcon({ size = 26 }) {
  const { colors } = useAppTheme();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.coinGold,
        borderWidth: Math.max(2, size * 0.08),
        borderColor: colors.coinGoldBorder,
        shadowColor: colors.coinGoldShadow,
        shadowOpacity: 0.35,
        shadowRadius: 5,
        elevation: 4,
      }}
    >
      <Text style={{ fontSize: size * 0.48, color: colors.coinGoldText, fontWeight: '900' }}>🐾</Text>
    </View>
  );
}
