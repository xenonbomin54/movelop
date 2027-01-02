import { useEffect } from 'react';
import {
  Animated,
  BackHandler,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useMotion } from '../motion';
import { colors, gutter } from '../theme';
import { Text } from './Text';

const ITEM_HEIGHT = 44;

export type MenuItem = {
  label: string;
  color?: string;
  onPress: () => void;
};

type Props = {
  y: number;
  offset: number;
  width: number;
  items: MenuItem[];
  onClose: () => void;
};

// y는 누른 버튼의 화면 위치. 아래에 자리가 없으면 버튼 위로 펼친다
export function Menu({ y, offset, width, items, onClose }: Props) {
  const window = useWindowDimensions();
  const { value, leaving } = useMotion();
  const scale = value.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] });
  const height = items.length * ITEM_HEIGHT + 14;
  const below = y + offset;
  const up = below + height > window.height - 40;
  const top = up ? y - height + 3 : below;
  const transformOrigin = up ? 'bottom right' : 'top right';

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={leaving ? 'none' : 'auto'}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityLabel="메뉴 닫기"
        onPress={onClose}
      />
      <Animated.View
        style={[
          styles.menu,
          { top, width, height, opacity: value, transformOrigin, transform: [{ scale }] },
        ]}
      >
        {items.map((item) => (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            style={styles.item}
            onPress={() => {
              onClose();
              item.onPress();
            }}
          >
            <Text style={[styles.label, item.color ? { color: item.color } : null]}>
              {item.label}
            </Text>
          </Pressable>
        ))}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: {
    position: 'absolute',
    right: gutter,
    padding: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 8px 28px rgba(10, 20, 60, 0.14)',
  },
  item: {
    height: ITEM_HEIGHT,
    paddingLeft: 12,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: { fontSize: 15, fontWeight: '500', color: colors.text },
});
