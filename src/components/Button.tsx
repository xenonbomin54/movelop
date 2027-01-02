import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { usePress } from '../motion';
import { colors } from '../theme';
import { Text } from './Text';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const HEIGHT = 52;

type Props = {
  label: string;
  width: number;
  icon?: ReactNode;
  disabled?: boolean;
  onPress: () => void;
};

// Figma 그라데이션의 기울기를 버튼 너비에 맞춰 시작점과 끝점으로 바꾼다
function gradientPoints(width: number) {
  const gx = 0.968 / width;
  const gy = 0.217 / HEIGHT;
  const length = gx * gx + gy * gy;
  const at = (t: number) => ({
    x: 0.5 + ((t - 0.456) * gx) / length / width,
    y: 0.5 + ((t - 0.456) * gy) / length / HEIGHT,
  });
  return { start: at(0), end: at(1) };
}

export function Button({ label, width, icon, disabled, onPress }: Props) {
  const { press, pressed } = usePress();
  return (
    <AnimatedPressable
      {...press}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[disabled && styles.disabled, pressed]}
    >
      <LinearGradient
        colors={colors.gradient}
        {...gradientPoints(width)}
        style={[styles.button, { width }]}
      >
        {icon}
        <Text style={styles.label}>{label}</Text>
      </LinearGradient>
    </AnimatedPressable>
  );
}

type SecondaryProps = Omit<Props, 'icon'> & { color?: string };

export function SecondaryButton({
  label,
  width,
  color = colors.text,
  disabled,
  onPress,
}: SecondaryProps) {
  const { press, pressed } = usePress();
  return (
    <AnimatedPressable
      {...press}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, styles.secondary, { width }, disabled && styles.disabled, pressed]}
    >
      <Text style={[styles.label, { color }]}>{label}</Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    height: HEIGHT,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondary: { backgroundColor: colors.field },
  disabled: { opacity: 0.4 },
  label: { fontSize: 16, fontWeight: '500', color: '#FFFFFF' },
});
