import { useEffect, useState } from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import app from '../../app.json';
import { providerOf } from '../ai/providers';
import { loadChoice } from '../ai/settings';
import { type Hours, hoursLeft } from '../codespaces';
import { Menu } from '../components/Menu';
import { BarRow, Row, Section, SwitchRow } from '../components/SettingRows';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import type { User } from '../github';
import { Presence } from '../motion';
import { loadSwitches, saveSwitches, type Switches } from '../switches';
import { setTextSize, type TextKind, useTextSize } from '../textSize';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

export type SettingsPage = 'plan' | 'terms' | 'privacy';

const SIZES: Record<TextKind, number[]> = {
  code: [12, 14, 16, 18, 20],
  terminal: [11, 13, 15, 17, 19],
};

type Props = {
  token: string;
  user: User | null; // 아직 불러오지 못했으면 null
  aiOpen: boolean; // AI 설정에서 돌아오면 고른 AI를 다시 읽는다
  onAiSettings: () => void;
  onPage: (page: SettingsPage) => void;
  onLogout: () => void;
  onBack: () => void;
};

export function SettingsScreen({
  token,
  user,
  aiOpen,
  onAiSettings,
  onPage,
  onLogout,
  onBack,
}: Props) {
  const insets = useSafeAreaInsets();
  const [ai, setAi] = useState('');
  const [hours, setHours] = useState<Hours | null>(null);
  const [switches, setSwitches] = useState<Switches | null>(null);
  const [menu, setMenu] = useState<{ kind: TextKind; y: number } | null>(null);
  const sizes = { code: useTextSize('code'), terminal: useTextSize('terminal') };
  useBack(onBack);

  useEffect(() => {
    if (aiOpen) return;
    let active = true;
    loadChoice().then((choice) => {
      if (!active) return;
      setAi(choice === 'free' ? '무료 AI' : choice ? providerOf(choice).name : '');
    });
    return () => {
      active = false;
    };
  }, [aiOpen]);

  useEffect(() => {
    let active = true;
    loadSwitches().then((next) => active && setSwitches(next));
    hoursLeft(token)
      .then((next) => active && setHours(next))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token]);

  const turn = (name: keyof Switches) => (on: boolean) => {
    if (!switches) return;
    const next = { ...switches, [name]: on };
    setSwitches(next);
    saveSwitches(next);
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title="설정" subtitle="" onBack={onBack} />
      {switches && (
        <ScrollView contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
          <Section title="계정">
            {user && (
              <View style={styles.account}>
                <Image source={{ uri: user.avatarUrl }} style={styles.avatar} />
                <Text style={styles.name} numberOfLines={1}>
                  {user.login}
                </Text>
              </View>
            )}
            <Row label="요금제" value="무료" onPress={() => onPage('plan')} />
          </Section>
          <Section title="AI">
            <Row label="AI 설정" value={ai} onPress={onAiSettings} />
          </Section>
          <Section title="코드">
            <Row
              label="글자 크기"
              value={String(sizes.code)}
              onPress={(y) => setMenu({ kind: 'code', y })}
            />
          </Section>
          <Section title="터미널">
            <Row
              label="글자 크기"
              value={String(sizes.terminal)}
              onPress={(y) => setMenu({ kind: 'terminal', y })}
            />
            <SwitchRow label="미리 켜기" on={switches.wake} onChange={turn('wake')} />
            {hours && <BarRow label="이번 달 남은 시간" left={hours.left} total={hours.total} />}
          </Section>
          <Section title="PC 작업">
            <SwitchRow label="코드 이어받기" on={switches.code} onChange={turn('code')} />
            <SwitchRow label=".env 이어받기" on={switches.env} onChange={turn('env')} />
          </Section>
          <Section title="앱">
            <Row label="버전" value={app.expo.version} />
          </Section>
          <Section title="약관">
            <Row label="이용약관" onPress={() => onPage('terms')} />
            <Row label="개인정보 처리방침" onPress={() => onPage('privacy')} />
          </Section>
          <Section>
            <Row label="로그아웃" color={colors.danger} plain onPress={onLogout} />
          </Section>
        </ScrollView>
      )}
      <Presence>
        {menu && (
          <Menu
            y={menu.y}
            offset={58}
            width={120}
            items={SIZES[menu.kind].map((size) => ({
              label: String(size),
              color: size === sizes[menu.kind] ? colors.navy : undefined,
              onPress: () => setTextSize(menu.kind, size),
            }))}
            onClose={() => setMenu(null)}
          />
        )}
      </Presence>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { paddingTop: 24, paddingHorizontal: gutter, gap: 24 },
  account: { height: 68, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#000000' },
  name: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
});
