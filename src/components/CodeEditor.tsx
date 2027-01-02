import * as Clipboard from 'expo-clipboard';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type FlatList,
  Keyboard,
  Platform,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  bodyOf,
  change,
  cursorAt,
  type Cursor,
  type Doc,
  type Indent,
  indentAdded,
  indentUnit,
  insert,
  move,
  offsetOf,
  openDoc,
  redo,
  shift,
  type Span,
  textOf,
  undo,
  withIndents,
} from '../editor';
import { highlight, TAB, type Token } from '../highlight';
import { extend, selectAt, selectedText, type Selection } from '../selection';
import { useTextSize } from '../textSize';
import { codeFont, colors, gutter } from '../theme';
import { CodeKeys, type Tool } from './CodeKeys';
import {
  CodeLine,
  CodeList,
  colAt,
  columnsOf,
  lineHeight,
  longestOf,
  markOf,
  numberWidthOf,
  type Pin,
  widthFor,
  widthOf,
} from './CodeList';
import { SelectionLayer } from './SelectionLayer';
import { Text } from './Text';

const PAUSE = 400; // 입력을 멈추면 저장하고 파일 전체 색을 다시 입힌다
const RECOLOR_LIMIT = 60_000;
const AROUND = 80; // 입력창이 커서 위아래로 맡는 줄 수
const EDGE = 15; // 커서가 입력창 끝에 이만큼 가까워지면 범위를 다시 잡는다
const NEWLINE = '\n';
// 안드로이드는 기본 선택 메뉴만 따로 끌 수 없다. 터치를 입력창에 넘기지 않고
// 커서와 선택을 앱이 직접 옮겨서 기본 메뉴 대신 앱 메뉴를 쓴다
const OWN_SELECTION = Platform.OS === 'android';

// 파일 일부만 맡은 입력창의 맨 앞에 두는 보이지 않는 글자. 범위를 옮길 때마다 바꿔서,
// 옮기기 전 글자가 늦게 들어오면 알아보고 버린다
const MARKS = ['\u200b', '\u200c', '\u200d', '\u2060'];

const NO_TOKENS: Token[] = [];
const SELECTED = 'rgba(16, 43, 143, 0.2)';

type Window = Span & { mark: string };

function windowAround(lines: string[], line: number, previous?: Window): Window {
  const start = Math.max(line - AROUND, 0);
  const count = Math.min(line + AROUND, lines.length) - start;
  if (count === lines.length) return { start, count, mark: '' };
  const turn = previous?.mark ? MARKS.indexOf(previous.mark) + 1 : 0;
  return { start, count, mark: MARKS[turn % MARKS.length] };
}

const inside = ({ start, count }: Span, { line }: Cursor) => line >= start && line < start + count;

// 다시 색칠한 결과가 전과 같은 줄은 전의 것을 그대로 써서 그 줄을 다시 그리지 않는다
const reuse = (next: Token[][], before: (index: number) => Token[] | undefined) =>
  next.map((tokens, index) => {
    const old = before(index);
    const equal =
      old?.length === tokens.length &&
      old.every(({ text, color, bold }, i) => {
        const token = tokens[i];
        return text === token.text && color === token.color && bold === token.bold;
      });
    return equal ? old : tokens;
  });

type RowProps = {
  line: string;
  index: number;
  tokens: Token[];
  numberWidth: number;
  pin: Pin;
  active: boolean;
  markLeft?: number; // 고른 부분
  markWidth?: number;
  onPress: (line: number, pageX: number) => void;
  onHold?: (line: number, pageX: number) => void;
};

// 글자를 칠 때 바뀐 줄만 다시 그린다
const Row = memo(function Row({
  line,
  index,
  tokens,
  numberWidth,
  pin,
  active,
  markLeft = 0,
  markWidth = 0,
  onPress,
  onHold,
}: RowProps) {
  return (
    <Pressable
      accessibilityLabel={`${index + 1}번째 줄 ${line}`}
      onPress={(event) => onPress(index, event.nativeEvent.pageX)}
      onLongPress={onHold && ((event) => onHold(index, event.nativeEvent.pageX))}
    >
      <CodeLine
        label={String(index + 1)}
        tokens={tokens}
        numberWidth={numberWidth}
        pin={pin}
        background={active ? colors.activeLine : undefined}
        marked={markWidth > 0 ? { left: markLeft, width: markWidth, color: SELECTED } : undefined}
      />
    </Pressable>
  );
});

// 열자마자 키보드를 띄우고 이 범위를 고른다. paste가 있으면 그 자리에 붙여넣는다
export type EditStart = { from: Cursor; to: Cursor; paste?: string };

type Props = {
  path: string;
  title: string;
  text: string;
  firstLine: number;
  onChange: (text: string) => void;
  onCancel: (changed: boolean) => void;
  onDone: (text: string, firstLine: number) => void;
  onAi: (text: string, firstLine: number, selection: Selection) => void;
  start?: EditStart;
};

// 커서 주변 줄들 위에 투명한 입력창을 겹쳐 놓고 고친다. 보이는 글자는 아래의 색 입힌 줄이다.
// 안드로이드에서는 그러면 친 글자가 커서보다 늦게 보여서, 커서가 있는 줄은 입력창이 직접 그린다
export function CodeEditor({ path, title, text, firstLine, onChange, onCancel, onDone, onAi, start }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const size = useTextSize('code');
  const [state, setState] = useState(() => {
    const doc = openDoc(text);
    if (!start) return { doc, window: windowAround(doc.lines, firstLine) };
    const { to } = start;
    const window = windowAround(doc.lines, to.line);
    const from = start.paste !== undefined || inside(window, start.from) ? start.from : to;
    return { doc: { ...doc, from, to }, window };
  });
  const [focused, setFocused] = useState(false);
  const [colored, setColored] = useState(() => ({
    lines: state.doc.lines,
    tokens: highlight(path, text),
  }));
  const [longest, setLongest] = useState(() => longestOf(colored.tokens));
  const [dragging, setDragging] = useState(false); // 선택 손잡이를 끄는 중
  const [jump, setJump] = useState(0); // 코드로 커서를 옮길 때마다 커진다

  const current = useRef(state);
  const waiting = useRef(false); // 옮긴 커서가 입력창에 반영되기를 기다리는 중
  const indents = useRef<Indent[]>([]); // 입력창에 아직 반영되지 않았을 수 있는 들여쓰기
  const input = useRef<TextInputInstance>(null);
  const list = useRef<FlatList<string>>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const view = useRef({ top: firstLine * lineHeight(), left: 0, height: 0 });
  const lineTokens = useRef(new Map<string, Token[]>());

  const { doc, window } = state;
  const numberWidth = numberWidthOf(doc.lines.length);

  const update = (next: Doc, nextWindow: Window, moves: boolean) => {
    const previous = current.current;
    current.current = { doc: next, window: nextWindow };
    if (next.lines !== previous.doc.lines) {
      const line = columnsOf(next.lines[next.to.line]);
      setLongest((value) => Math.max(value, line));
    }
    if (moves) {
      waiting.current = true;
      setJump((value) => value + 1);
    }
    setState(current.current);
  };

  // 버튼으로 바꿨을 때. touched는 바뀐 줄의 이전 범위로, 입력창 밖이면 입력창을 새로 잡는다
  const apply = (next: Doc, touched: Span | null = null) => {
    const { doc: before, window: now } = current.current;
    if (next === before) return;
    indents.current = [];
    const grown = { ...now, count: now.count + next.lines.length - before.lines.length };
    const fits =
      touched === null ||
      (touched.start >= now.start && touched.start + touched.count <= now.start + now.count);
    const keeps = fits && inside(grown, next.to) && inside(grown, next.from);
    update(next, keeps ? grown : windowAround(next.lines, next.to.line, now), true);
  };

  useLayoutEffect(() => {
    if (jump === 0) return;
    const { doc: now, window: at } = current.current;
    const place = (cursor: Cursor) => offsetOf(now, at.start, cursor) + at.mark.length;
    input.current?.setSelection(place(now.from), place(now.to));
    const timer = setTimeout(() => {
      waiting.current = false;
      indents.current = [];
    }, 150);
    return () => clearTimeout(timer);
  }, [jump]);

  const showCursor = useCallback(() => {
    const { lines, to } = current.current.doc;
    const { top, left, height } = view.current;
    if (height === 0) return;
    const y = to.line * lineHeight();
    if (y < top) list.current?.scrollToOffset({ offset: y, animated: false });
    else if (y + lineHeight() * 2 > top + height) {
      list.current?.scrollToOffset({ offset: y + lineHeight() * 2 - height, animated: false });
    }
    const x = widthOf(lines[to.line].slice(0, to.col));
    const space = width - numberWidthOf(lines.length) - 24;
    if (x < left) scroll.current?.scrollTo({ x: Math.max(x - 40, 0), animated: false });
    else if (x > left + space) scroll.current?.scrollTo({ x: x - space + 40, animated: false });
  }, [width]);

  useEffect(() => {
    if (focused && !dragging) showCursor();
  }, [focused, dragging, doc.to, showCursor]);

  // 뒤로 버튼으로 키보드만 내리면 입력 줄도 같이 닫는다
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const listener = Keyboard.addListener('keyboardDidHide', () => input.current?.blur());
    return () => listener.remove();
  }, []);

  const save = useRef(onChange);
  save.current = onChange;
  useEffect(() => {
    if (doc.lines === colored.lines) return;
    const timer = setTimeout(() => {
      const next = doc.lines.join(NEWLINE);
      save.current(next);
      if (next.length <= RECOLOR_LIMIT) {
        setColored({ lines: doc.lines, tokens: reuse(highlight(path, next), shown.current) });
      }
    }, PAUSE);
    return () => clearTimeout(timer);
  }, [doc.lines, colored.lines, path]);

  // 커서가 입력창 끝 가까이 가면 손을 멈췄을 때 범위를 커서 주변으로 옮긴다
  useEffect(() => {
    const { from, to } = doc;
    const end = window.start + window.count;
    const nearTop = window.start > 0 && to.line < window.start + EDGE;
    const nearBottom = end < doc.lines.length && to.line >= end - EDGE;
    if (!focused || (!nearTop && !nearBottom) || from.line !== to.line) return;
    const timer = setTimeout(() => {
      const { doc: now, window: at } = current.current;
      update(now, windowAround(now.lines, now.to.line, at), true);
    }, PAUSE);
    return () => clearTimeout(timer);
  }, [focused, doc, window]);

  const tokensOf = (line: string, index: number) => {
    if (colored.lines[index] === line) return colored.tokens[index];
    const shifted = index - doc.lines.length + colored.lines.length;
    if (colored.lines[shifted] === line) return colored.tokens[shifted];
    const cache = lineTokens.current;
    let tokens = cache.get(line);
    if (!tokens) {
      if (cache.size > 1000) cache.clear();
      tokens = highlight(path, line)[0];
      cache.set(line, tokens);
    }
    return tokens;
  };

  const shown = useRef((_index: number): Token[] | undefined => undefined);
  shown.current = (index) => tokensOf(doc.lines[index], index);

  const codeLeft = numberWidth + 7;
  const selecting = OWN_SELECTION && focused && !same(doc.from, doc.to);
  const native = OWN_SELECTION && focused && !selecting && inside(window, doc.to);

  const press = (line: number, pageX: number) => {
    const { doc: now } = current.current;
    const x = pageX + view.current.left - codeLeft;
    const cursor = { line, col: colAt(bodyOf(now.lines[line]), x) };
    apply({ ...now, from: cursor, to: cursor });
    input.current?.focus();
  };

  const hold = (line: number, pageX: number) => {
    const { doc: now } = current.current;
    const body = bodyOf(now.lines[line]);
    const x = pageX + view.current.left - codeLeft;
    // 가장 가까운 글자 사이가 아니라 누른 글자 자체를 찾는다
    const near = colAt(body, x);
    const col = widthOf(body.slice(0, near)) > x ? near - 1 : near;
    const onCode = x >= 0 && x < widthOf(body);
    const { from, to } = selectAt(now.lines, line, onCode ? Math.max(col, 0) : null);
    apply({ ...now, from, to });
    input.current?.focus();
  };

  const touch = useRef({ press, hold });
  touch.current = { press, hold };
  const onPress = useCallback((line: number, x: number) => touch.current.press(line, x), []);
  const onHold = useCallback((line: number, x: number) => touch.current.hold(line, x), []);

  const drag = (end: 'from' | 'to', at: Cursor) => {
    const { doc: now, window: span } = current.current;
    if (!inside(span, at)) return;
    const { from, to } = extend(now.lines, { from: now.from, to: now.to, whole: false }, end, at);
    if (!same(from, now.from) || !same(to, now.to)) apply({ ...now, from, to });
  };

  const keep = ({ lines, from, to }: Doc) =>
    Clipboard.setStringAsync(selectedText(lines, { from, to, whole: false })).catch(() => {});

  const copy = () => {
    const { doc: now } = current.current;
    keep(now);
    apply({ ...now, from: now.to });
  };

  const cut = () => {
    keep(current.current.doc);
    insertCopied('');
  };

  const type = (raw: string) => {
    const { doc: before, window: now } = current.current;
    if (!raw.startsWith(now.mark)) return; // 입력창이 원래 글자로 되돌아간다
    const received = raw.slice(now.mark.length).replaceAll(TAB, '\t');
    const text = withIndents(received, indents.current);
    const [after, rewrites] = change(before, now, text);
    if (after === before && text === received) return;
    const span = { ...now, count: now.count + after.lines.length - before.lines.length };
    const indent = rewrites ? indentAdded(after, span, text) : null;
    if (indent) indents.current = [...indents.current, indent];
    update(after, span, rewrites || text !== received);
  };

  const paste = async () => {
    const copied = await Clipboard.getStringAsync().catch(() => '');
    if (!copied) return;
    insertCopied(copied);
    input.current?.focus(); // 붙여넣기 허용을 묻는 창이 뜨면 입력창이 닫힌다
  };

  const insertCopied = (copied: string) => {
    const plain = copied.replaceAll(TAB, '\t');
    setLongest((value) => plain.split(NEWLINE).reduce((max, line) => Math.max(max, columnsOf(line)), value));
    const { from, to } = current.current.doc;
    const touched = { start: from.line, count: to.line - from.line + 1 };
    apply(insert(current.current.doc, plain), touched);
  };

  useEffect(() => {
    if (!start) return;
    if (start.paste !== undefined) insertCopied(start.paste);
    else {
      waiting.current = true;
      setJump((value) => value + 1);
    }
    input.current?.focus();
  }, []);

  // 고른 곳이 없으면 커서가 있는 줄을 맡긴다
  const askAi = () => {
    const { lines, from, to } = current.current.doc;
    // 파일 끝의 빈 줄은 코드 보기에 나오지 않는다
    const last = lines.length - (lines.length > 1 && lines[lines.length - 1] === '' ? 2 : 1);
    const end = to.line > last ? { line: last, col: bodyOf(lines[last]).length } : to;
    const whole = same(from, to) || from.line > last;
    const selection = whole ? selectAt(lines, end.line, null) : { from, to: end, whole: false };
    onAi(lines.join(NEWLINE), Math.round(view.current.top / lineHeight()), selection);
  };

  const useTool = (tool: Tool) => {
    const now = current.current.doc;
    if (tool === 'undo') apply(...undo(now));
    else if (tool === 'redo') apply(...redo(now));
    else if (tool === 'indent') apply(shift(now, indentUnit(now.lines), 1));
    else if (tool === 'outdent') apply(shift(now, indentUnit(now.lines), -1));
    else if (tool === 'left') apply(move(now, -1));
    else if (tool === 'right') apply(move(now, 1));
    else if (tool === 'paste') paste();
    else if (tool === 'ai') askAi();
    else input.current?.blur();
  };

  const value = useMemo(
    () => window.mark + textOf(doc, window).replaceAll('\t', TAB),
    [doc, window],
  );

  return (
    <KeyboardAvoidingView automaticOffset behavior="padding" style={styles.editor}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" hitSlop={16} onPress={() => onCancel(current.current.doc.lines.join(NEWLINE) !== text)}>
          <Text style={styles.cancel}>취소</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          hitSlop={16}
          onPress={() =>
            onDone(current.current.doc.lines.join(NEWLINE), Math.round(view.current.top / lineHeight()))
          }
        >
          <Text style={styles.done}>완료</Text>
        </Pressable>
      </View>
      <CodeList
        data={doc.lines}
        extraData={[focused, doc.from, doc.to, colored]}
        locked={dragging}
        longest={longest + 4}
        numberWidth={numberWidth}
        firstLine={firstLine}
        paddingBottom={focused ? lineHeight() : insets.bottom + 24}
        listRef={list}
        scrollRef={scroll}
        onTop={(y) => {
          view.current.top = y;
        }}
        onLeft={(x) => {
          view.current.left = x;
        }}
        onHeight={(height) => {
          view.current.height = height;
          if (focused) showCursor();
        }}
        header={
          <>
            {/* 안드로이드 입력창은 pointerEvents를 무시하고 늘 터치를 받아서 감싼 쪽에서 막는다.
                아이폰은 감싼 쪽에서 막으면 커서가 들어가지 않는다 */}
            <View
              pointerEvents={OWN_SELECTION ? 'none' : 'box-none'}
              style={[
                styles.inputFrame,
                {
                  top: (native ? doc.to.line : window.start) * lineHeight(),
                  left: codeLeft,
                  width: Math.max(width, widthFor(longest + 12)),
                  height: (native ? 1 : window.count) * lineHeight(),
                },
              ]}
            >
              <TextInput
                // 아이폰은 이미 있는 글자에 새 크기를 반영하지 않아 커서가 어긋나서 새로 만든다
                key={OWN_SELECTION ? undefined : size}
                ref={input}
                multiline
                scrollEnabled={false}
                style={[
                  styles.input,
                  {
                    top: native ? (window.start - doc.to.line) * lineHeight() : 0,
                    height: window.count * lineHeight(),
                    fontSize: size,
                    lineHeight: lineHeight(),
                  },
                  // 보이는 상태에서 글자색을 바꾸면 이미 있는 글자에 반영되지 않아서 통째로 숨긴다
                  OWN_SELECTION && styles.native,
                  (!focused || selecting) && styles.hidden,
                ]}
                pointerEvents={focused ? 'auto' : 'none'}
                value={value}
                onChangeText={type}
                onSelectionChange={({ nativeEvent: { selection } }) => {
                  const { doc: now, window: at } = current.current;
                  const from = cursorAt(now, at, selection.start - at.mark.length);
                  const to = cursorAt(now, at, selection.end - at.mark.length);
                  const reached = same(from, now.from) && same(to, now.to);
                  if (reached) waiting.current = false;
                  if (reached || waiting.current) return;
                  current.current = { doc: { ...now, from, to }, window: at };
                  setState(current.current);
                }}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                selectionColor={colors.navy}
                cursorColor={colors.navy}
                selectionHandleColor={colors.navy}
                allowFontScaling={false}
                accessibilityLabel="코드 입력"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                spellCheck={false}
                smartInsertDelete={false}
                underlineColorAndroid="transparent"
              />
            </View>
            {selecting && (
              <SelectionLayer
                lines={doc.lines}
                selection={doc}
                codeLeft={codeLeft}
                view={() => ({ ...view.current, width })}
                onMove={drag}
                onDragging={setDragging}
                onCopy={copy}
                onPaste={paste}
                onCut={cut}
                onAi={askAi}
              />
            )}
          </>
        }
        renderItem={(line, index, pin) => {
          const active = focused && doc.to.line === index;
          const mark = selecting ? markOf(doc.lines, doc, index) : undefined;
          return (
            <Row
              line={line}
              index={index}
              tokens={native && active ? NO_TOKENS : tokensOf(line, index)}
              numberWidth={numberWidth}
              pin={pin}
              active={active}
              markLeft={mark?.left}
              markWidth={mark?.width}
              onPress={onPress}
              onHold={OWN_SELECTION ? onHold : undefined}
            />
          );
        }}
      />
      {focused && (
        <CodeKeys
          onTool={useTool}
          onSymbol={(symbol) => apply(insert(current.current.doc, symbol, true))}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const same = (a: Cursor, b: Cursor) => a.line === b.line && a.col === b.col;

const styles = StyleSheet.create({
  editor: { flex: 1 },
  header: {
    height: 60,
    marginHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  cancel: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.sub },
  title: {
    flex: 1,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    textAlign: 'center',
    color: colors.text,
  },
  done: { fontSize: 16, lineHeight: 22, fontWeight: '500', color: colors.navy },
  inputFrame: { position: 'absolute', overflow: 'hidden' },
  input: {
    position: 'absolute',
    left: 0,
    right: 0,
    // 안드로이드는 'transparent'를 색이 없는 것으로 보고 검게 그린다
    color: 'rgba(255, 255, 255, 0)',
    margin: 0,
    padding: 0,
    paddingTop: 0,
    paddingBottom: 0,
    outlineStyle: 'solid',
    outlineWidth: 0,
    fontFamily: codeFont,
    includeFontPadding: false,
    textAlignVertical: 'top',
  },
  native: { color: colors.text },
  hidden: { opacity: 0 },
});
