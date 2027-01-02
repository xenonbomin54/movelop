import { useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { CodeLine, CodeList, lineHeight, longestOf, numberWidthOf } from '../components/CodeList';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import type { Clash } from '../commit';
import { isConflict, type Side } from '../diff';
import { fileName } from '../files';
import { highlight, type Token } from '../highlight';
import { useTextSize } from '../textSize';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

const CONTEXT = 3;

type Row =
  | { kind: 'file'; name: string }
  | { kind: 'line'; number: number; tokens: Token[] }
  | { kind: 'choice'; side: Side; id: string }
  | { kind: 'option'; side: Side; id: string; number: number; tokens: Token[] }
  | { kind: 'gap' };

type Props = {
  mineLabel?: string;
  theirsLabel: string;
  submitLabel?: string;
  clashes: Clash[];
  busy: boolean;
  onSubmit: (sides: Side[][]) => void;
  onBack: () => void;
};

function rowsOf({ draft, theirs, regions }: Clash, file: number): Row[] {
  const mine = highlight(draft.path, draft.base64 ? '' : draft.text);
  const other = highlight(draft.path, theirs ?? '');
  const rows: Row[] = [];
  let conflict = 0;
  let line = 0; // theirs에서 여기까지 지나온 줄. 겹친 곳마다 다시 맞춘다

  regions.forEach((region, index) => {
    if (isConflict(region)) {
      const id = `${file}:${conflict++}`;
      const option = (side: Side, tokens: Token[][], at: number, count: number) => {
        rows.push({ kind: 'choice', side, id });
        for (let i = 0; i < count; i++) {
          rows.push({ kind: 'option', side, id, number: at + i + 1, tokens: tokens[at + i] });
        }
      };
      option('mine', mine, region.mineAt, region.mine.length);
      option('theirs', other, region.theirsAt, region.theirs.length);
      line = region.theirsAt + region.theirs.length;
      return;
    }
    // 겹치지 않은 부분은 앞뒤 세 줄만 보여준다
    const tokens = highlight(draft.path, region.lines.join('\n'));
    const first = index > 0;
    const last = index < regions.length - 1;
    tokens.forEach((text, i) => {
      const near = (first && i < CONTEXT) || (last && i >= tokens.length - CONTEXT);
      if (near) rows.push({ kind: 'line', number: line + i + 1, tokens: text });
      else if (first && last && i === CONTEXT) rows.push({ kind: 'gap' });
    });
    line += tokens.length;
  });
  return rows;
}

export function ConflictScreen({
  mineLabel = '내 변경',
  theirsLabel,
  submitLabel = '커밋·푸시',
  clashes,
  busy,
  onSubmit,
  onBack,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [sides, setSides] = useState<Record<string, Side>>({});
  useBack(onBack);

  const { rows, longest, total } = useMemo(() => {
    const all = clashes.flatMap((clash, file): Row[] => [
      ...(clashes.length > 1
        ? [{ kind: 'file' as const, name: fileName(clash.draft.path) }]
        : []),
      ...rowsOf(clash, file),
    ]);
    return {
      rows: all,
      longest: longestOf(all.map((row) => ('tokens' in row ? row.tokens : []))),
      total: clashes.reduce((sum, clash) => sum + clash.regions.filter(isConflict).length, 0),
    };
  }, [clashes]);
  useTextSize('code'); // 크기가 바뀌면 줄 번호 칸을 다시 계산한다
  const numberWidth = numberWidthOf(9999);
  const ready = Object.keys(sides).length === total;

  const submit = () =>
    onSubmit(
      clashes.map((clash, file) =>
        clash.regions.filter(isConflict).map((_, index) => sides[`${file}:${index}`]),
      ),
    );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader
        title={clashes.length > 1 ? '직접 고르기' : fileName(clashes[0].draft.path)}
        subtitle={`겹친 곳 ${total}개`}
        onBack={onBack}
      />
      <CodeList
        data={rows}
        extraData={sides}
        longest={longest}
        numberWidth={numberWidth}
        paddingBottom={24}
        renderItem={(row, _index, pin) => {
          if (row.kind === 'gap') return <View style={{ height: lineHeight() }} />;
          if (row.kind === 'line') {
            return (
              <CodeLine
                label={String(row.number)}
                tokens={row.tokens}
                numberWidth={numberWidth}
                pin={pin}
              />
            );
          }
          const pinned = { width, transform: [{ translateX: pin }] };
          if (row.kind === 'file') {
            return (
              <Animated.View style={[styles.file, pinned]}>
                <Text style={styles.label}>{row.name}</Text>
              </Animated.View>
            );
          }
          const selected = sides[row.id] === row.side;
          const background = selected ? colors.changedField : colors.field;
          if (row.kind === 'option') {
            return (
              <CodeLine
                label={String(row.number)}
                tokens={row.tokens}
                numberWidth={numberWidth}
                pin={pin}
                background={background}
              />
            );
          }
          return (
            <View style={{ backgroundColor: background }}>
              <Animated.View style={[styles.choice, pinned]}>
                <Text style={styles.label}>
                  {row.side === 'mine' ? mineLabel : theirsLabel}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  hitSlop={9}
                  disabled={busy}
                  style={[styles.select, selected && styles.selected]}
                  onPress={() => setSides({ ...sides, [row.id]: row.side })}
                >
                  <Text style={[styles.selectLabel, selected && styles.selectedLabel]}>
                    {selected ? '선택됨' : '선택'}
                  </Text>
                </Pressable>
              </Animated.View>
            </View>
          );
        }}
      />
      <View style={[styles.action, { paddingBottom: insets.bottom + 32 }]}>
        <Button
          label={submitLabel}
          width={width - gutter * 2}
          disabled={!ready || busy}
          onPress={submit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  file: { height: 52, paddingHorizontal: 16, justifyContent: 'center' },
  choice: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.text },
  select: {
    width: 64,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  selected: { backgroundColor: colors.navy },
  selectLabel: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.navy },
  selectedLabel: { color: '#FFFFFF' },
  action: { paddingTop: 12, paddingHorizontal: gutter },
});
