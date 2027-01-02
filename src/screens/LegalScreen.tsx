import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import type { LegalDoc } from '../legal';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

export function LegalScreen({ doc, onBack }: { doc: LegalDoc; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  useBack(onBack);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title={doc.title} subtitle="" onBack={onBack} />
      <ScrollView contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 40 }]}>
        <Text style={styles.updated}>{doc.updated}</Text>
        {doc.sections.map(({ title, text }) => (
          <View key={title} style={styles.section}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={styles.text}>{text}</Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { paddingTop: 24, paddingHorizontal: gutter, gap: 28 },
  updated: { fontSize: 14, lineHeight: 20, color: colors.sub },
  section: { gap: 8 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, lineHeight: 24, color: colors.text },
});
