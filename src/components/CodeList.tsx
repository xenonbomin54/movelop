import {
  memo,
  type ReactElement,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import {
  Animated,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewInstance,
} from 'react-native';
import { bodyOf, type Cursor } from '../editor';
import { TAB, type Token } from '../highlight';
import { DEFAULT_SIZE, textSize, useTextSize } from '../textSize';
import { codeFont, colors } from '../theme';
import { KoreanRuns } from './KoreanRuns';
import { usePinch } from './usePinch';

// 글자 크기를 바꾸면 줄 높이, 줄 번호, 너비가 같은 비율로 바뀐다
const scaled = (value: number) => (value * textSize('code')) / DEFAULT_SIZE.code;
export const lineHeight = () => Math.round(scaled(24));
export const widthFor = (columns: number) => scaled(columns * 8.5); // 어림한 너비

const MAX_COLUMNS = 1_400; // 한 줄이 아주 긴 파일은 여기서 …로 자른다
export const isTooWide = (columns: number) => columns > MAX_COLUMNS - 24;

export type Pin = Animated.AnimatedInterpolation<number>;

// 한글 같은 넓은 글자는 두 칸으로 센다
export function columnsOf(text: string) {
  let count = 0;
  for (const char of text) count += char === '\t' ? 2 : char.charCodeAt(0) > 0x10ff ? 2 : 1;
  return count;
}

// 크기가 1일 때 글자 하나의 폭. 기기 글꼴마다 달라서 코드를 그릴 때 잰다
const measured = { char: 0.602, tab: 1.204, wide: 1.204 };

// 한글은 프리텐다드로 그리되 입력창이 그리는 너비에 맞춘다. 너비를 재면 다시 그린다
const watchers = new Set<() => void>();
const watchWide = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
const useWide = () => useSyncExternalStore(watchWide, () => measured.wide) * useTextSize('code');

const charWidth = (char: string) =>
  textSize('code') *
  (char === '\t' || char === TAB
    ? measured.tab
    : char.charCodeAt(0) > 0x10ff
      ? measured.wide
      : measured.char);

export function widthOf(text: string) {
  let width = 0;
  for (const char of text) width += charWidth(char);
  return width;
}

// x에서 가장 가까운 글자 사이
export function colAt(text: string, x: number) {
  let col = 0;
  let left = 0;
  for (const char of text) {
    const width = charWidth(char);
    if (left + width / 2 > x) break;
    left += width;
    col += char.length;
  }
  return col;
}

// 고른 범위 가운데 이 줄에 칠할 부분
export function markOf(lines: string[], { from, to }: { from: Cursor; to: Cursor }, line: number) {
  if (line < from.line || line > to.line) return undefined;
  const body = bodyOf(lines[line]);
  const left = line === from.line ? widthOf(body.slice(0, from.col)) : 0;
  const right = line === to.line ? widthOf(body.slice(0, to.col)) : widthOf(body) + 8;
  return { left, width: right - left };
}

const Ruler = ({ char, kind, size }: { char: string; kind: keyof typeof measured; size: number }) => (
  <Text
    style={[styles.ruler, { fontSize: size }]}
    accessible={false}
    allowFontScaling={false}
    onLayout={({ nativeEvent: { layout } }) => {
      if (layout.width === 0) return;
      const whole = layout.width / size;
      const width = kind === 'char' ? whole / 11 : (whole - measured.char) / 10;
      if (measured[kind] === width) return;
      measured[kind] = width;
      if (kind === 'wide') watchers.forEach((watcher) => watcher());
    }}
  >
    {/* 끝의 빈칸은 폭에서 빠질 수 있어서 0을 붙인다 */}
    {`${char.repeat(10)}0`}
  </Text>
);

export const longestOf = (lines: Token[][]) =>
  lines.reduce(
    (max, line) => Math.max(max, line.reduce((sum, token) => sum + columnsOf(token.text), 0)),
    0,
  );

export const numberWidthOf = (count: number) => scaled(Math.max(37, String(count).length * 7 + 15));

type LineProps = {
  label: string;
  tokens: Token[];
  numberWidth: number;
  pin: Pin;
  background?: string;
  labelColor?: string;
  marked?: { left: number; width: number; color?: string }; // 줄 일부에 칠하는 바탕
};

export const CodeLine = memo(function CodeLine({
  label,
  tokens,
  numberWidth,
  pin,
  background = '#FFFFFF',
  labelColor = colors.lineNumber,
  marked,
}: LineProps) {
  const size = useTextSize('code');
  const wide = useWide();
  const height = lineHeight();

  return (
    <View style={[styles.line, { height, backgroundColor: background }]}>
      {marked && (
        <View
          style={[
            styles.marked,
            { left: numberWidth + 7 + marked.left, width: marked.width },
            marked.color !== undefined && { backgroundColor: marked.color },
          ]}
        />
      )}
      <Text
        style={[styles.code, { left: numberWidth + 7, fontSize: size, lineHeight: height }]}
        numberOfLines={1}
        allowFontScaling={false}
      >
        {tokens.map((token, index) => (
          <Text key={index} style={{ color: token.color, fontWeight: token.bold ? '700' : '400' }}>
            <KoreanRuns text={token.text} size={size} bold={token.bold} cell={wide} />
          </Text>
        ))}
      </Text>
      <Animated.View
        style={[
          styles.number,
          { width: numberWidth, backgroundColor: background, transform: [{ translateX: pin }] },
        ]}
      >
        <View style={styles.numberField}>
          <Text
            style={[
              styles.numberText,
              { color: labelColor, fontSize: scaled(11), lineHeight: height },
            ]}
            allowFontScaling={false}
          >
            {label}
          </Text>
        </View>
      </Animated.View>
    </View>
  );
});

// 한 줄 아래에 끼워 넣는 칸. 가로로 밀어도 제자리에 있다
export type Panel = { after: number; height: number; element: ReactElement };

type Props<T> = {
  data: T[];
  longest: number;
  numberWidth: number;
  renderItem: (item: T, index: number, pin: Pin) => ReactElement;
  paddingBottom?: number;
  // 모든 항목이 한 줄 높이일 때만 쓴다
  firstLine?: number;
  extraData?: unknown;
  header?: ReactElement;
  listRef?: Ref<FlatList<T>>;
  scrollRef?: Ref<ScrollViewInstance>;
  onTop?: (y: number) => void;
  onLeft?: (x: number) => void;
  onHeight?: (height: number) => void;
  panel?: Panel;
  locked?: boolean; // 손잡이를 끄는 동안 스크롤을 멈춘다
};

// 가로로 밀어도 줄 번호는 제자리에 있는 코드 목록
export function CodeList<T>({
  data,
  longest,
  numberWidth,
  renderItem,
  paddingBottom,
  firstLine,
  extraData,
  header,
  listRef,
  scrollRef,
  onTop,
  onLeft,
  onHeight,
  panel,
  locked = false,
}: Props<T>) {
  const { width } = useWindowDimensions();
  const scrollX = useRef(new Animated.Value(0)).current;
  const pin = useRef(
    scrollX.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolateLeft: 'clamp' }),
  ).current;
  const contentWidth = Math.max(width, numberWidth + 7 + widthFor(Math.min(longest, MAX_COLUMNS)) + 16);
  const uniform = firstLine !== undefined;

  const size = useTextSize('code');
  const line = lineHeight();
  const frame = useRef<ViewInstance>(null);
  const rows = useRef<FlatList<T>>(null);
  const columns = useRef<ScrollViewInstance>(null);
  useImperativeHandle(listRef, () => rows.current!, []);
  useImperativeHandle(scrollRef, () => columns.current!, []);
  const at = useRef({ top: (firstLine ?? 0) * line, left: 0 });

  // 글자 크기가 바뀌어도 두 손가락 사이에 있던 코드를 그 자리에 둔다
  const held = useRef<{ x: number; y: number; row: number; column: number; extra: number } | null>(
    null,
  );
  const { pinching, handlers } = usePinch('code', (pageX, pageY) => {
    frame.current?.measure((_x, _y, _width, _height, left, top) => {
      const x = pageX - left;
      const y = pageY - top;
      const inList = at.current.top + y;
      const below = panel !== undefined && inList > (panel.after + 1) * line + panel.height;
      const extra = below ? panel.height : 0;
      held.current = {
        x,
        y,
        extra,
        row: (inList - extra) / line,
        column: (at.current.left + x - numberWidth - 7) / size,
      };
    });
  });
  useLayoutEffect(() => {
    if (!held.current) return;
    const { x, y, row, column, extra } = held.current;
    const offset = Math.max(row * line + extra - y, 0);
    rows.current?.scrollToOffset({ offset, animated: false });
    columns.current?.scrollTo({
      x: Math.max(column * size + numberWidth + 7 - x, 0),
      animated: false,
    });
  }, [size]);
  useLayoutEffect(() => {
    if (!pinching) held.current = null;
  }, [pinching]);
  const still = locked || pinching;

  return (
    <View ref={frame} style={styles.frame} collapsable={false} {...handlers}>
      <View style={styles.rulers} pointerEvents="none">
        <Ruler char="0" kind="char" size={size} />
        <Ruler char={TAB} kind="tab" size={size} />
        <Ruler char="가" kind="wide" size={size} />
      </View>
      <Animated.ScrollView
        ref={columns as never}
        horizontal
        scrollEnabled={!still}
        style={styles.scroll}
        directionalLockEnabled
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: true,
          listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
            at.current.left = event.nativeEvent.contentOffset.x;
            onLeft?.(at.current.left);
          },
        })}
      >
        <FlatList
          ref={rows}
          style={{ width: contentWidth }}
          contentContainerStyle={{ paddingBottom }}
          scrollEnabled={!still}
          data={data}
          extraData={[extraData, panel, size]}
          keyExtractor={(_, index) => String(index)}
          getItemLayout={
            uniform
              ? (_, index) => ({
                  length: line + (index === panel?.after ? panel.height : 0),
                  offset: line * index + (panel && index > panel.after ? panel.height : 0),
                  index,
                })
              : undefined
          }
          initialScrollIndex={firstLine ? Math.min(firstLine, data.length - 1) : undefined}
          initialNumToRender={40}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          removeClippedSubviews={false}
          ListHeaderComponent={header}
          // 코드 전체를 덮되 자리는 차지하지 않는다. 높이가 없으면 안드로이드에서 안쪽 입력창이 터치를 못 받는다
          ListHeaderComponentStyle={
            header && [
              styles.header,
              { height: data.length * line, marginBottom: -data.length * line },
            ]
          }
          scrollEventThrottle={16}
          onScroll={(event) => {
            at.current.top = event.nativeEvent.contentOffset.y;
            onTop?.(at.current.top);
          }}
          onLayout={(event) => onHeight?.(event.nativeEvent.layout.height)}
          renderItem={({ item, index }) =>
            index === panel?.after ? (
              <>
                {renderItem(item, index, pin)}
                <Animated.View
                  style={{ width, height: panel.height, transform: [{ translateX: pin }] }}
                >
                  {panel.element}
                </Animated.View>
              </>
            ) : (
              renderItem(item, index, pin)
            )
          }
        />
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, marginTop: 16 },
  scroll: { flex: 1 },
  header: { zIndex: 1, pointerEvents: 'box-none' },
  rulers: { position: 'absolute', alignItems: 'flex-start', opacity: 0 },
  ruler: { fontFamily: codeFont },
  marked: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.activeLine },
  line: { borderBottomWidth: 1, borderBottomColor: colors.codeLine },
  code: {
    position: 'absolute',
    top: 0,
    right: 0,
    fontFamily: codeFont,
    includeFontPadding: false,
    color: colors.text,
  },
  number: { position: 'absolute', top: 0, bottom: 0, left: 0 },
  numberField: { flex: 1, paddingRight: 7, backgroundColor: colors.lineNumberField },
  numberText: { fontFamily: codeFont, textAlign: 'right' },
});
