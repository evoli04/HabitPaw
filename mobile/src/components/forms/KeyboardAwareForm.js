import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing } from '../../theme/spacing';

export function useKeyboardForm() {
  const { height: windowHeight } = useWindowDimensions();
  const scrollViewRef = useRef(null);
  const scrollYRef = useRef(0);
  const fieldRefs = useRef({});
  const activeFieldRef = useRef(null);
  const keyboardHeightRef = useRef(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const scrollFieldIntoView = useCallback(
    (fieldName, kbHeight) => {
      if (!fieldName || kbHeight <= 0) return;
      const inputNode = fieldRefs.current[fieldName];
      const scrollNode = scrollViewRef.current;
      if (!inputNode?.measureInWindow || !scrollNode?.measureInWindow) return;

      requestAnimationFrame(() => {
        inputNode.measureInWindow((_fx, fy, _fw, fh) => {
          if (typeof fy !== 'number' || typeof fh !== 'number') return;
          scrollNode.measureInWindow((_sx, sy, _sw, sh) => {
            if (typeof sy !== 'number' || typeof sh !== 'number') return;
            const visibleBottom = Math.min(sy + sh, windowHeight - kbHeight) - spacing.xl;
            const inputBottom = fy + fh;

            if (inputBottom > visibleBottom) {
              const delta = inputBottom - visibleBottom + spacing.sm;
              scrollNode.scrollTo({
                y: Math.max(0, scrollYRef.current + delta),
                animated: true,
              });
            } else if (fy < sy + spacing.md) {
              const delta = sy + spacing.md - fy;
              scrollNode.scrollTo({
                y: Math.max(0, scrollYRef.current - delta),
                animated: true,
              });
            }
          });
        });
      });
    },
    [windowHeight],
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    let scrollTimer = null;

    const onShow = (event) => {
      const nextHeight = event?.endCoordinates?.height ?? 0;
      keyboardHeightRef.current = nextHeight;
      setKeyboardHeight(nextHeight);
      if (activeFieldRef.current) {
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => {
          scrollFieldIntoView(activeFieldRef.current, nextHeight);
        }, 60);
      }
    };

    const onHide = () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    };

    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);

    return () => {
      if (scrollTimer) clearTimeout(scrollTimer);
      showSub.remove();
      hideSub.remove();
    };
  }, [scrollFieldIntoView]);

  const setFieldRef = useCallback(
    (name) => (node) => {
      if (node) {
        fieldRefs.current[name] = node;
      } else {
        delete fieldRefs.current[name];
      }
    },
    [],
  );

  const focusField = useCallback((name) => {
    fieldRefs.current[name]?.focus?.();
  }, []);

  const handleFieldFocus = useCallback(
    (name) => {
      activeFieldRef.current = name;
      if (keyboardHeightRef.current > 0) {
        setTimeout(() => {
          scrollFieldIntoView(name, keyboardHeightRef.current);
        }, 40);
      }
    },
    [scrollFieldIntoView],
  );

  const getInputProps = useCallback(
    (name, { nextField, onSubmit, returnKeyType } = {}) => ({
      ref: setFieldRef(name),
      onFocus: () => handleFieldFocus(name),
      returnKeyType: returnKeyType ?? (nextField ? 'next' : 'done'),
      submitBehavior: nextField ? 'submit' : 'blurAndSubmit',
      onSubmitEditing: () => {
        if (nextField) {
          focusField(nextField);
        } else {
          onSubmit?.();
        }
      },
    }),
    [focusField, handleFieldFocus, setFieldRef],
  );

  const handleScroll = useCallback((event) => {
    scrollYRef.current = event.nativeEvent.contentOffset.y;
  }, []);

  return {
    scrollViewRef,
    keyboardHeight,
    handleScroll,
    getInputProps,
    focusField,
  };
}

export default function KeyboardAwareForm({
  form,
  children,
  contentContainerStyle,
  keyboardVerticalOffset = 88,
  extraBottomPadding = spacing.lg,
}) {
  const insets = useSafeAreaInsets();
  const baseBottom = Math.max(insets.bottom, spacing.md) + extraBottomPadding;
  const androidKeyboardPad = Platform.OS === 'android' ? form.keyboardHeight : 0;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? keyboardVerticalOffset : 0}
    >
      <ScrollView
        ref={form.scrollViewRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        onScroll={form.handleScroll}
        scrollEventThrottle={16}
        contentContainerStyle={[
          contentContainerStyle,
          { paddingBottom: baseBottom + androidKeyboardPad },
        ]}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
