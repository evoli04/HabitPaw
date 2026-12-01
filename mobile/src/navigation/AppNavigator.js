import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from '../constants/routes';
import { useAppTheme } from '../hooks/useAppTheme';
import ChangePasswordScreen from '../screens/account/ChangePasswordScreen';
import DeleteAccountScreen from '../screens/account/DeleteAccountScreen';
import EditProfileScreen from '../screens/account/EditProfileScreen';
import ExportDataScreen from '../screens/account/ExportDataScreen';
import AddHabitScreen from '../screens/habits/AddHabitScreen';
import EditHabitScreen from '../screens/habits/EditHabitScreen';
import HabitDetailScreen from '../screens/habits/HabitDetailScreen';
import AiSettingsScreen from '../screens/settings/AiSettingsScreen';
import ShopScreen from '../screens/shop/ShopScreen';
import MainTabNavigator from './MainTabNavigator';

const Stack = createNativeStackNavigator();

export default function AppNavigator() {
  const { colors } = useAppTheme();
  return (
    <Stack.Navigator
      screenOptions={{
        animation: 'fade_from_bottom',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.textPrimary,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name={ROUTES.MAIN_TABS} component={MainTabNavigator} options={{ headerShown: false }} />
      <Stack.Screen name={ROUTES.ADD_HABIT} component={AddHabitScreen} options={{ title: 'Yeni alışkanlık' }} />
      <Stack.Screen name={ROUTES.HABIT_DETAIL} component={HabitDetailScreen} options={{ title: 'Alışkanlık detayı' }} />
      <Stack.Screen name={ROUTES.EDIT_HABIT} component={EditHabitScreen} options={{ title: 'Alışkanlığı düzenle' }} />
      <Stack.Screen name={ROUTES.SHOP} component={ShopScreen} options={{ title: 'Paw Mağazası' }} />
      <Stack.Screen name={ROUTES.AI_SETTINGS} component={AiSettingsScreen} options={{ title: 'Yapay Zeka Ayarları' }} />
      <Stack.Screen name={ROUTES.EDIT_PROFILE} component={EditProfileScreen} options={{ title: 'Profili düzenle' }} />
      <Stack.Screen name={ROUTES.CHANGE_PASSWORD} component={ChangePasswordScreen} options={{ title: 'Şifre değiştir' }} />
      <Stack.Screen name={ROUTES.EXPORT_DATA} component={ExportDataScreen} options={{ title: 'Verilerimi indir' }} />
      <Stack.Screen name={ROUTES.DELETE_ACCOUNT} component={DeleteAccountScreen} options={{ title: 'Hesabı sil' }} />
    </Stack.Navigator>
  );
}
