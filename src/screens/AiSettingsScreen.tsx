import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PROVIDERS, type ProviderId } from '../ai/providers';
import { type Choice, hasFree, loadChoice, loadConnected, saveChoice } from '../ai/settings';
import { CheckIcon } from '../components/Icons';
import { KeySheet } from '../components/KeySheet';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { Presence } from '../motion';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

type State = { choice: Choice | null; connected: ProviderId[] };

export function AiSettingsScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const [state, setState] = useState<State | null>(null);
  const [opened, setOpened] = useState<ProviderId | null>(null);
  useBack(onBack);

  const load = useCallback(async () => {
    const [choice, connected] = await Promise.all([loadChoice(), loadConnected()]);
    setState({ choice, connected });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const choose = async (choice: Choice) => {
    await saveChoice(choice);
    await load();
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title="AI 설정" subtitle="" onBack={onBack} />
      {state && (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
          {hasFree && (
            <View>
              <Text style={styles.section}>무료</Text>
              <Row
                name="무료 AI"
                detail="NVIDIA"
                selected={state.choice === 'free'}
                onPress={() => choose('free')}
              />
            </View>
          )}
          <View>
            <Text style={styles.section}>내 API 키</Text>
            {PROVIDERS.map(({ id, name }) => {
              const connected = state.connected.includes(id);
              const selected = state.choice === id;
              return (
                <Row
                  key={id}
                  name={name}
                  detail={connected ? '연결됨' : ''}
                  selected={selected}
                  action={connected ? '' : '추가'}
                  // 쓰고 있는 키를 누르면 바꾸거나 지울 수 있다
                  onPress={() => (connected && !selected ? choose(id) : setOpened(id))}
                />
              );
            })}
          </View>
        </ScrollView>
      )}
      <Presence>
        {opened && (
          <KeySheet
            id={opened}
            connected={state?.connected.includes(opened) ?? false}
            onSaved={() => {
              setOpened(null);
              choose(opened);
            }}
            onRemoved={() => {
              setOpened(null);
              load();
            }}
            onClose={() => setOpened(null)}
          />
        )}
      </Presence>
    </View>
  );
}

type RowProps = {
  name: string;
  detail: string;
  selected: boolean;
  action?: string;
  onPress: () => void;
};

const Row = ({ name, detail, selected, action, onPress }: RowProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected }}
    style={[styles.row, !!detail && styles.tall]}
    onPress={onPress}
  >
    <View style={styles.text}>
      <Text style={styles.name}>{name}</Text>
      {!!detail && <Text style={styles.detail}>{detail}</Text>}
    </View>
    {selected && <CheckIcon color={colors.navy} />}
    {!!action && <Text style={styles.action}>{action}</Text>}
  </Pressable>
);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { paddingTop: 24, paddingHorizontal: gutter, gap: 20 },
  section: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.sub },
  row: {
    height: 56,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  tall: { height: 70 },
  text: { flex: 1 },
  name: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  detail: { fontSize: 14, lineHeight: 18, color: colors.sub },
  action: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.navy },
});
