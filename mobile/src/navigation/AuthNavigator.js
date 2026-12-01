import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from '../constants/routes';
import { useAppTheme } from '../hooks/useAppTheme';
import ForgotPasswordScreen from '../screens/auth/ForgotPasswordScreen';
import LoginScreen from '../screens/auth/LoginScreen';
import RegisterScreen from '../screens/auth/RegisterScreen';
import ResetPasswordScreen from '../screens/auth/ResetPasswordScreen';
import WelcomeScreen from '../screens/auth/WelcomeScreen';
import OnboardingScreen from '../screens/onboarding/OnboardingScreen';

const Stack = createNativeStackNavigator();

export default function AuthNavigator({ showOnboarding = false, onCompleteOnboarding }) {
  const { colors } = useAppTheme();
  return (
    <Stack.Navigator
      initialRouteName={showOnboarding ? ROUTES.ONBOARDING : ROUTES.WELCOME}
      screenOptions={{
        animation: 'fade_from_bottom',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.textPrimary,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen
        name={ROUTES.ONBOARDING}
        component={OnboardingScreen}
        initialParams={{ onCompleteOnboarding }}
        options={{ headerShown: false }}
      />
      <Stack.Screen name={ROUTES.WELCOME} component={WelcomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name={ROUTES.LOGIN} component={LoginScreen} options={{ title: 'Giriş yap' }} />
      <Stack.Screen name={ROUTES.REGISTER} component={RegisterScreen} options={{ title: 'Kayıt ol' }} />
      <Stack.Screen
        name={ROUTES.FORGOT_PASSWORD}
        component={ForgotPasswordScreen}
        options={{ title: 'Şifremi unuttum' }}
      />
      <Stack.Screen
        name={ROUTES.RESET_PASSWORD}
        component={ResetPasswordScreen}
        options={{ title: 'Şifre sıfırla' }}
      />
    </Stack.Navigator>
  );
}
