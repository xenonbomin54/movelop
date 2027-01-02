import { useMemo } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CodeLine, CodeList, lineHeight, longestOf, numberWidthOf } from '../components/CodeList';
import { HeaderButton } from '../components/HeaderButton';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { type DiffLine, hunksOf } from '../diff';
import type { Draft } from '../drafts';
import { fileName, folderName } from '../files';
import { highlight } from '../highlight';
import { useTextSize } from '../textSize';
import { colors } from '../theme';
import { useBack } from './useBack';

// onRestore가 없으면 보기만 한다
type Props = { draft: Draft; onRestore?: () => void; onBack: () => void };

export function DiffScreen({ draft, onRestore, onBack }: Props) {
  const insets = useSafeAreaInsets();
  useBack(onBack);

  // 묶음 사이에는 null을 넣어 한 줄 띄운다
  const size = useTextSize('code');
  const { rows, longest, numberWidth } = useMemo(() => {
    if (draft.base64) return { rows: [], longest: 0, numberWidth: 0 };
    const before = highlight(draft.path, draft.base);
    const after = highlight(draft.path, draft.text);
    const lines = hunksOf(draft.base, draft.text).flatMap((hunk, index) => {
      const shown = hunk.map((line: DiffLine) => ({
        ...line,
        tokens: line.kind === 'remove' ? before[line.old] : after[line.new],
      }));
      return index === 0 ? shown : [null, ...shown];
    });
    return {
      rows: lines,
      longest: longestOf(lines.map((line) => line?.tokens ?? [])),
      numberWidth: numberWidthOf(after.length),
    };
  }, [draft, size]);

  const added = !draft.sha;
  const label = added ? '파일 삭제' : '원본 복원';
  const restore = () =>
    Alert.alert(
      added ? '추가한 파일을 삭제할까요?' : '원본으로 되돌릴까요?',
      added ? '이 파일에 쓴 내용이 모두 사라져요.' : '이 파일에서 고친 내용이 모두 사라져요.',
      [
        { text: '취소', style: 'cancel' },
        { text: label, style: 'destructive', onPress: onRestore },
      ],
    );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader
        title={fileName(draft.path)}
        subtitle={folderName(draft.path)}
        onBack={onBack}
      >
        {onRestore && <HeaderButton label={label} color={colors.danger} onPress={restore} />}
      </WorkHeader>
      {draft.base64 ? (
        <Text style={styles.message}>코드 파일이 아니라서 볼 수 없어요</Text>
      ) : (
        <CodeList
          data={rows}
          longest={longest}
          numberWidth={numberWidth}
          firstLine={0}
          paddingBottom={insets.bottom + 24}
          renderItem={(row, _index, pin) =>
            row ? (
              <CodeLine
                label={row.kind === 'add' ? '+' : row.kind === 'remove' ? '−' : String(row.new + 1)}
                labelColor={
                  row.kind === 'add'
                    ? colors.added
                    : row.kind === 'remove'
                      ? colors.danger
                      : undefined
                }
                background={
                  row.kind === 'add'
                    ? colors.addedField
                    : row.kind === 'remove'
                      ? colors.removedField
                      : undefined
                }
                tokens={row.tokens}
                numberWidth={numberWidth}
                pin={pin}
              />
            ) : (
              <View style={{ height: lineHeight() }} />
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  message: { marginTop: 60, fontSize: 16, lineHeight: 22, textAlign: 'center', color: colors.sub },
});
