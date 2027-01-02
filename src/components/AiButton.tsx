import { LinearGradient } from 'expo-linear-gradient';
import { Animated, Platform, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePress } from '../motion';
import { colors, gutter } from '../theme';
import { AiIcon } from './Icons';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
export const AI_BUTTON = 52;

// 화면 오른쪽 아래에 떠 있는 버튼
export function AiButton({ onPress }: { onPress: () => void }) {
  const insets = useSafeAreaInsets();
  const { press, pressed } = usePress();
  // 안드로이드의 아래쪽 버튼 줄에 붙지 않게 띄운다
  const bottom = Math.max(insets.bottom + (Platform.OS === 'android' ? 16 : 0), 24);

  return (
    <AnimatedPressable
      {...press}
      accessibilityRole="button"
      accessibilityLabel="AI"
      style={[styles.place, { bottom }, pressed]}
      onPress={onPress}
    >
      <LinearGradient
        colors={colors.gradient}
        start={{ x: 0, y: 0.3 }}
        end={{ x: 1, y: 0.7 }}
        style={styles.button}
      >
        <AiIcon color="#FFFFFF" />
      </LinearGradient>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  place: {
    position: 'absolute',
    right: gutter,
    borderRadius: AI_BUTTON / 2,
    boxShadow: '0px 8px 28px rgba(10, 20, 60, 0.14)',
  },
  button: {
    width: AI_BUTTON,
    height: AI_BUTTON,
    borderRadius: AI_BUTTON / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
