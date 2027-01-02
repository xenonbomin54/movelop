import { memo } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { FileNode } from '../files';
import { useTurn } from '../motion';
import { colors, gutter } from '../theme';
import { FileIcon } from './FileIcon';
import { FolderIcon, TreeChevronIcon } from './Icons';
import { Text } from './Text';

const INDENT = 24;

type Props = {
  file: FileNode;
  open: boolean;
  mark?: 'changed' | 'added';
  onPress: (file: FileNode) => void;
};

export const FileRow = memo(function FileRow({ file, open, mark, onPress }: Props) {
  const turn = useTurn(open);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={file.folder ? `${file.name} 폴더` : file.name}
      accessibilityState={file.folder ? { expanded: open } : undefined}
      style={[styles.row, { paddingLeft: gutter + file.depth * INDENT }]}
      onPress={() => onPress(file)}
    >
      {Array.from({ length: file.depth }, (_, level) => (
        <View key={level} style={[styles.guide, { left: gutter + 8 + level * INDENT }]} />
      ))}
      <View style={[styles.divider, { left: gutter + file.depth * INDENT }]} />
      {mark && !file.folder && (
        <View style={[styles.changedRow, { left: gutter + file.depth * INDENT + 16 }]} />
      )}
      <Animated.View style={[styles.chevron, turn]}>
        {file.folder && <TreeChevronIcon />}
      </Animated.View>
      <View style={styles.icon}>{file.folder ? <FolderIcon /> : <FileIcon name={file.name} />}</View>
      <Text
        style={[styles.name, file.folder && styles.folder, mark && !file.folder && styles.changed]}
        numberOfLines={1}
      >
        {file.name}
      </Text>
      {mark &&
        (file.folder ? (
          <View style={styles.dot} />
        ) : (
          <View style={styles.tag}>
            <Text style={styles.tagText}>{mark === 'added' ? '추가됨' : '수정됨'}</Text>
          </View>
        ))}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { height: 38, paddingRight: gutter, flexDirection: 'row', alignItems: 'center', gap: 8 },
  guide: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.guide },
  divider: {
    position: 'absolute',
    right: gutter,
    bottom: 0,
    height: 1,
    backgroundColor: colors.line,
  },
  chevron: { width: 16 },
  icon: { width: 28, alignItems: 'center' },
  name: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.text },
  folder: { fontWeight: '600' },
  changed: { fontWeight: '600', color: colors.navy },
  changedRow: {
    position: 'absolute',
    top: 2,
    right: gutter - 8,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.changedField,
  },
  dot: { width: 8, height: 8, marginRight: 6, borderRadius: 4, backgroundColor: colors.navy },
  tag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: colors.navy,
  },
  tagText: { fontSize: 10, lineHeight: 14, fontWeight: '500', color: '#FFFFFF' },
});
