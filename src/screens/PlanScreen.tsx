import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hasFree } from '../ai/settings';
import { Row, Section } from '../components/SettingRows';
import { WorkHeader } from '../components/WorkHeader';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

// 횟수와 한도는 server/src/quota.ts와 extension/src/git.ts에 정해져 있다
export function PlanScreen({ onBack }: { onBack: () => void }) {
  const insets = useSafeAreaInsets();
  useBack(onBack);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title="요금제" subtitle="" onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 24 }]}>
        <Section>
          <Row label="무료" value="사용 중" valueColor={colors.navy} large />
          <Row label="백업 파일" value="프로젝트마다 2,000개" />
          <Row label="백업 크기" value="프로젝트마다 4MB" />
          {hasFree && <Row label="무료 AI" value="하루 100번" />}
        </Section>
        <Section>
          <Row label="PRO" value="준비 중" large />
        </Section>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { paddingTop: 24, paddingHorizontal: gutter, gap: 24 },
});
