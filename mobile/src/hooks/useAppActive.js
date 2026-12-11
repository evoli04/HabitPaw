import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** True while the app is in the foreground; false once it is backgrounded or inactive. */
export function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active');

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setActive(state === 'active');
    });
    setActive(AppState.currentState === 'active');
    return () => subscription.remove();
  }, []);

  return active;
}
