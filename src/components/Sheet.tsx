import { type ReactNode, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMotion } from '../motion';
import { colors, gutter } from '../theme';
import { Text } from './Text';

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const { value, leaving } = useMotion();
  const [height, setHeight] = useState(window.height);
  const translateY = value.interpolate({ inputRange: [0, 1], outputRange: [height, 0] });

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.dim, { opacity: value }]} />
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={-(insets.bottom + 16)}
        style={styles.fill}
        pointerEvents={leaving ? 'none' : 'auto'}
      >
        <Pressable
          style={[styles.outside, { minHeight: insets.top + 16 }]}
          accessibilityLabel="닫기" onPress={onClose} />
        <Animated.View
          style={[styles.sheet, { paddingBottom: insets.bottom + 32, transform: [{ translateY }] }]}
          onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
        >
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const SheetTitle = ({ children }: { children: ReactNode }) => (
  <Text style={styles.title}>{children}</Text>
);

export const SheetLabel = ({ children }: { children: ReactNode }) => (
  <Text style={styles.label}>{children}</Text>
);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(8, 14, 45, 0.4)' },
  outside: { flex: 1 },
  sheet: {
    flexShrink: 1,
    paddingTop: 28,
    paddingHorizontal: gutter,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.48,
    color: colors.text,
  },
  label: {
    marginTop: 22,
    marginBottom: 8,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
});
