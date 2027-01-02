import type { ReactNode } from 'react';
import { Animated, Pressable, StyleSheet } from 'react-native';
import { usePress } from '../motion';
import { colors } from '../theme';
import { EditIcon } from './Icons';
import { Text } from './Text';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
type Props = { label: string; onPress: () => void; color?: string; children?: ReactNode };

// 머리글 오른쪽의 작은 버튼. children이 있으면 글자 대신 아이콘을 보여준다
export function HeaderButton({ label, onPress, color = colors.navy, children }: Props) {
  const { press, pressed } = usePress();
  return (
    <AnimatedPressable
      {...press}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
      style={[styles.button, children ? styles.icon : styles.text, pressed]}
      onPress={onPress}
    >
      {children ?? <Text style={[styles.label, { color }]}>{label}</Text>}
    </AnimatedPressable>
  );
}

export const EditButton = ({ onPress }: { onPress: () => void }) => (
  <HeaderButton label="수정" onPress={onPress}>
    <EditIcon />
  </HeaderButton>
);

const styles = StyleSheet.create({
  button: {
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  icon: { width: 40 },
  text: { paddingHorizontal: 14 },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
});
