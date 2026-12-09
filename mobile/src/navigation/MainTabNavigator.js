import { useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ROUTES } from '../constants/routes';
import HomeScreen from '../screens/home/HomeScreen';
import HabitsScreen from '../screens/habits/HabitsScreen';
import ProgressScreen from '../screens/progress/ProgressScreen';
import ProfileScreen from '../screens/profile/ProfileScreen';
import { useAppTheme } from '../hooks/useAppTheme';
import AiHabitAssistant from '../components/ai/AiHabitAssistant';
import { feedback } from '../services/feedback';
import { layout } from '../theme/spacing';

const Tab = createBottomTabNavigator();

const tabOptions = {
  [ROUTES.HOME]: { label: 'Bugün', icon: 'home-outline', activeIcon: 'home' },
  [ROUTES.HABITS]: { label: 'Alışkanlıklar', icon: 'checkmark-circle-outline', activeIcon: 'checkmark-circle' },
  [ROUTES.PROGRESS]: { label: 'İlerleme', icon: 'stats-chart-outline', activeIcon: 'stats-chart' },
  [ROUTES.PROFILE]: { label: 'Profil', icon: 'person-outline', activeIcon: 'person' },
};

const AI_VISIBLE_TABS = new Set([ROUTES.HOME, ROUTES.HABITS]);

export default function MainTabNavigator() {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState(ROUTES.HOME);
  const lastTabRef = useRef(ROUTES.HOME);
  const showAiAssistant = AI_VISIBLE_TABS.has(activeTab);

  return (
    <>
      <Tab.Navigator
        initialRouteName={ROUTES.HOME}
        screenListeners={({ route }) => ({
          focus: () => {
            if (lastTabRef.current !== route.name) {
              lastTabRef.current = route.name;
              feedback.selection();
            }
            setActiveTab(route.name);
          },
        })}
        screenOptions={({ route }) => {
          const config = tabOptions[route.name];
          return {
            headerShown: false,
            tabBarAccessibilityLabel: config.label,
            tabBarActiveTintColor: colors.primary,
            tabBarInactiveTintColor: colors.tabInactive,
            tabBarStyle: {
              position: 'absolute',
              left: 18,
              right: 18,
              bottom: Math.max(insets.bottom, layout.tabBarBottomGap),
              height: layout.tabBarHeight,
              paddingTop: 10,
              paddingBottom: 10,
              borderTopWidth: 0,
              borderRadius: 28,
              backgroundColor: colors.surface,
              elevation: 8,
              shadowColor: colors.shadow,
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.1,
              shadowRadius: 18,
            },
            tabBarLabel: ({ color }) => (
              <Text
                maxFontSizeMultiplier={1.35}
                numberOfLines={1}
                style={{ color, fontSize: 11, fontWeight: '600' }}
              >
                {config.label}
              </Text>
            ),
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons
                name={focused ? config.activeIcon : config.icon}
                color={color}
                size={focused ? size + 2 : size}
              />
            ),
          };
        }}
      >
        {Object.entries(tabOptions).map(([name, config]) => {
          const components = {
            [ROUTES.HOME]: HomeScreen,
            [ROUTES.HABITS]: HabitsScreen,
            [ROUTES.PROGRESS]: ProgressScreen,
            [ROUTES.PROFILE]: ProfileScreen,
          };
          return <Tab.Screen key={name} name={name} component={components[name]} />;
        })}
      </Tab.Navigator>
      {showAiAssistant ? <AiHabitAssistant /> : null}
    </>
  );
}
