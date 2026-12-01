import { NavigationContext } from '@react-navigation/native';
import { useContext, useEffect, useState } from 'react';

// useIsFocused throws outside a navigator; this returns true when there is none.
export function useSafeIsFocused() {
  const navigation = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => (navigation ? navigation.isFocused() : true));

  useEffect(() => {
    if (!navigation) {
      setFocused(true);
      return undefined;
    }
    setFocused(navigation.isFocused());
    const unsubFocus = navigation.addListener('focus', () => setFocused(true));
    const unsubBlur = navigation.addListener('blur', () => setFocused(false));
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [navigation]);

  return navigation ? focused : true;
}
