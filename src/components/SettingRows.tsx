import { Children, type ReactNode, useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, type ViewInstance } from 'react-native';
import { glide } from '../motion';
import { colors } from '../theme';
import { TreeChevronIcon } from './Icons';
import { Text } from './Text';

// 설정 묶음 하나. 회색 카드 안의 줄은 얇은 선으로 나눈다
export const Section = ({ title, children }: { title?: string; children: ReactNode }) => {
  const rows = Children.toArray(children);
  return (
    <View style={styles.section}>
      {!!title && <Text style={styles.title}>{title}</Text>}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={index} style={index < rows.length - 1 && styles.divided}>
            {row}
          </View>
        ))}
      </View>
    </View>
  );
};

type RowProps = {
  label: string;
  value?: string;
  color?: string;
  valueColor?: string;
  large?: boolean;
  onPress?: (pageY: number) => void; // 줄의 화면 위치를 준다
  plain?: boolean; // 누를 수 있지만 화살표가 없다
};

export function Row({ label, value, color, valueColor, large, onPress, plain }: RowProps) {
  const row = useRef<ViewInstance>(null);
  return (
    <Pressable
      ref={row}
      accessible
      accessibilityRole={onPress ? 'button' : undefined}
      disabled={!onPress}
      style={styles.row}
      onPress={() =>
        row.current?.measure((_x, _y, _width, _height, _pageX, pageY) => onPress?.(pageY))
      }
    >
      <Text style={[styles.label, large && styles.large, color ? { color } : null]}>{label}</Text>
      {!!value && (
        <Text style={[styles.value, valueColor ? { color: valueColor } : null]}>{value}</Text>
      )}
      {onPress && !plain && <TreeChevronIcon />}
    </Pressable>
  );
}

type SwitchRowProps = { label: string; on: boolean; onChange: (on: boolean) => void };

export function SwitchRow({ label, on, onChange }: SwitchRowProps) {
  const [value] = useState(() => new Animated.Value(on ? 1 : 0));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else glide(value, on ? 1 : 0);
  }, [value, on]);

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      style={styles.row}
      onPress={() => onChange(!on)}
    >
      <Text style={styles.label}>{label}</Text>
      <View style={styles.track}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.on, { opacity: value }]} />
        <Animated.View
          style={[
            styles.knob,
            { transform: [{ translateX: value.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }] },
          ]}
        />
      </View>
    </Pressable>
  );
}

// 남은 만큼 차 있는 막대
export const BarRow = ({ label, left, total }: { label: string; left: number; total: number }) => (
  <View style={styles.barRow} accessible accessibilityLabel={`${label}, ${total}시간 중 ${left}시간`}>
    <View style={styles.barText}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{`${left} / ${total}시간`}</Text>
    </View>
    <View style={styles.bar}>
      <View style={[styles.left, { width: `${Math.min(left / total, 1) * 100}%` }]} />
    </View>
  </View>
);

const styles = StyleSheet.create({
  section: { gap: 8 },
  title: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.sub },
  card: { paddingHorizontal: 16, borderRadius: 14, backgroundColor: colors.field },
  divided: { borderBottomWidth: 1, borderBottomColor: colors.line },
  row: { height: 54, flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  large: { fontSize: 18 },
  value: { fontSize: 14, lineHeight: 20, color: colors.sub },
  track: {
    width: 46,
    height: 28,
    padding: 3,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.guide,
  },
  on: { backgroundColor: colors.navy },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  barRow: { paddingTop: 16, paddingBottom: 18, gap: 10 },
  barText: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.guide },
  left: { height: 8, borderRadius: 4, backgroundColor: colors.navy },
});
