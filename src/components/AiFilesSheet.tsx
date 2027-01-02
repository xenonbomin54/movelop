import { type ComponentRef, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Scope, useAiFiles } from '../ai/useAiFiles';
import { FadeIn } from '../motion';
import { colors, gutter } from '../theme';
import { AiAnswer } from './AiAnswer';
import { AiLimit, RequestBox } from './AiPanels';
import { Button, SecondaryButton } from './Button';
import { ChangeRow } from './ChangeRow';
import { Sheet, SheetTitle } from './Sheet';
import { Text } from './Text';

const SCOPES: { scope: Scope; label: string }[] = [
  { scope: 'file', label: '이 파일' },
  { scope: 'project', label: '프로젝트 전체' },
];

type Props = { ai: ReturnType<typeof useAiFiles>; onOpen: (path: string) => void };

// 동그란 AI 버튼으로 여는 창. 기다리는 중이거나 결과가 있으면 바깥을 눌러도 닫히지 않는다
export function AiFilesSheet({ ai, onOpen }: Props) {
  const { width, height } = useWindowDimensions();
  const half = (width - gutter * 2 - 8) / 2;
  const { opened, waiting, result, talk } = ai;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  if (!opened) return null;

  const close = () => {
    if (ai.limited) ai.closeLimit();
    else if (!waiting && !result) ai.close();
  };

  return (
    <Sheet onClose={close}>
      {ai.limited ? (
        <AiLimit onAddKey={ai.addKey} onClose={ai.closeLimit} />
      ) : (
        <>
          <View style={styles.top}>
            <SheetTitle>AI</SheetTitle>
            {opened.target && (
              <View style={styles.scopes}>
                {SCOPES.map(({ scope, label }) => {
                  const selected = scope === opened.scope;
                  return (
                    <Pressable
                      key={scope}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      disabled={!!waiting || !!result}
                      style={[styles.scope, selected && styles.selected]}
                      onPress={() => ai.setScope(scope)}
                    >
                      <Text style={[styles.scopeText, selected && styles.selectedText]}>{label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
          {result ? (
            <FadeIn style={styles.faded}>
              <ScrollView
                style={[styles.result, { maxHeight: height * 0.55 }]}
                showsVerticalScrollIndicator={false}
              >
                <View style={styles.bubble}>
                  <Text style={styles.request}>{result.request}</Text>
                </View>
                <Text style={styles.summary}>{result.summary}</Text>
                <View style={styles.changes}>
                  {result.changes.map(({ draft, before }, index) => (
                    <ChangeRow
                      key={draft.path}
                      draft={{ ...draft, base: before }}
                      divider={index < result.changes.length - 1}
                      onPress={() => onOpen(draft.path)}
                    />
                  ))}
                </View>
              </ScrollView>
              <View style={styles.actions}>
                <SecondaryButton label="취소" width={half} onPress={ai.cancel} />
                <Button label="적용" width={half} onPress={ai.apply} />
              </View>
            </FadeIn>
          ) : (
            <>
              {talk.length > 0 && (
                <ScrollView
                  ref={list}
                  style={[styles.result, { maxHeight: height * 0.55 }]}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                >
                  {talk.map(({ question, answer }, index) => (
                    <View
                      key={index}
                      style={index > 0 && styles.turn}
                      // 새 답이 오면 그 질문부터 보이게 한다
                      onLayout={({ nativeEvent }) => {
                        if (index > 0 && index === talk.length - 1) {
                          list.current?.scrollTo({ y: nativeEvent.layout.y, animated: false });
                        }
                      }}
                    >
                      <View style={styles.bubble}>
                        <Text style={styles.request}>{question}</Text>
                      </View>
                      <FadeIn>
                        <AiAnswer text={answer} />
                      </FadeIn>
                    </View>
                  ))}
                </ScrollView>
              )}
              <View style={styles.box}>
                <RequestBox
                  key={talk.length}
                  focused={talk.length === 0}
                  initial={ai.request}
                  waiting={waiting}
                  onChange={ai.type}
                  onSend={ai.send}
                  onStop={ai.stop}
                />
              </View>
            </>
          )}
        </>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  top: { height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  scopes: { padding: 3, flexDirection: 'row', borderRadius: 10, backgroundColor: colors.field },
  scope: { height: 32, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 8 },
  selected: { backgroundColor: '#FFFFFF' },
  scopeText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.sub },
  selectedText: { color: colors.navy },
  box: { height: 73, marginTop: 18 },
  faded: { flexShrink: 1 },
  result: { flexShrink: 1, marginTop: 18 },
  turn: { marginTop: 24 },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: '#E8ECF9',
  },
  request: { fontSize: 16, lineHeight: 22, color: colors.text },
  summary: { marginTop: 18, fontSize: 16, lineHeight: 24, color: colors.text },
  changes: { marginTop: 18 },
  actions: { marginTop: 18, flexDirection: 'row', gap: 8 },
});
