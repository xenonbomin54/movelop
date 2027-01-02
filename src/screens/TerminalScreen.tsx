import * as Clipboard from 'expo-clipboard';
import { type ComponentRef, memo, useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text as NativeText,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { HeaderButton } from '../components/HeaderButton';
import { TerminalIcon } from '../components/Icons';
import { KoreanRuns } from '../components/KoreanRuns';
import { type Special, TerminalKeys } from '../components/TerminalKeys';
import { Text } from '../components/Text';
import { usePinch } from '../components/usePinch';
import { WorkHeader } from '../components/WorkHeader';
import { hoursLeft } from '../codespaces';
import type { Project } from '../projects';
import type { Line } from '../terminal/display';
import type { Files, Placed } from '../terminal/place';
import { Field, type Mods, withMods } from '../terminal/typing';
import { useTerminal } from '../terminal/useTerminal';
import { DEFAULT_SIZE, textSize, useTextSize } from '../textSize';
import { codeFont, colors, gutter } from '../theme';
import { useBack } from './useBack';

const SIDE = 16;
const SAMPLE = 'M'.repeat(20);
const scaled = (value: number) => (value * textSize('terminal')) / DEFAULT_SIZE.terminal;
const lineHeight = () => Math.round(scaled(20));
const koreanSize = () => scaled(15); // 한글은 두 칸을 차지해서 영어(13)와 같은 크기면 사이가 벌어진다
const NO_MODS: Mods = { ctrl: false, alt: false };

type Props = {
  token: string;
  project: Project;
  name: string;
  files: Files;
  onBack: () => void;
  onGone: () => void;
  onExpired: () => void;
};

export function TerminalScreen({ token, project, name, files, onBack, onGone, onExpired }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const told = useRef(false);
  const onOld = () => {
    if (told.current || (files.drafts.length === 0 && !files.env?.length)) return;
    told.current = true;
    Alert.alert(
      '폰에서 고친 내용이 터미널에 없어요',
      '예전에 만든 터미널이라 넣을 수 없어요. GitHub에서 이 Codespace를 지우고 터미널을 다시 열면 돼요. 지우면 터미널에서 푸시하지 않은 작업은 사라져요.',
    );
  };
  const onPlaced = ({ clashes, failed, error }: Placed) => {
    if (error || failed.length > 0) {
      Alert.alert(
        '폰에서 고친 내용을 터미널에 넣지 못했어요',
        error ? '터미널을 닫았다가 다시 열어 주세요.' : failed.join('\n'),
      );
    }
    if (clashes.length === 0) return;
    Alert.alert(
      '터미널에서도 같은 곳을 고쳤어요',
      `${clashes.join('\n')}\n\n폰에 있는 내용으로 바꾸면 터미널에서 고친 내용은 사라져요.`,
      [
        { text: '그대로 두기', style: 'cancel', onPress: () => place({ keep: clashes }) },
        { text: '바꾸기', style: 'destructive', onPress: () => place({ force: clashes }) },
      ],
    );
  };
  const { phase, lines, resize, send, paste, arrow, stop, place, start } = useTerminal({
    token,
    name,
    files,
    onPlaced,
    onOld,
    onExit: onBack,
    onGone,
    onExpired,
  });
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const field = useRef(new Field()).current;
  const [value, setValue] = useState(field.value);
  const list = useRef<FlatList<Line>>(null);
  const bottom = useRef(true); // 맨 아래를 보고 있으면 새 출력을 따라간다
  const [focused, setFocused] = useState(false);
  const [mods, setMods] = useState(NO_MODS);
  const size = useTextSize('terminal');
  const { pinching, handlers } = usePinch('terminal');
  const line = lineHeight();
  const [letterWidth, setLetterWidth] = useState(0); // 크기가 1일 때 글자 하나의 너비
  const letter = letterWidth * size;
  const [height, setHeight] = useState(0);
  const [stopping, setStopping] = useState(false);

  const [hours, setHours] = useState<number | null>(null); // 이번 달 남은 무료 시간

  useBack(onBack);

  useEffect(() => {
    let active = true;
    hoursLeft(token)
      .then((next) => active && setHours(next?.left ?? null))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, phase]);

  useEffect(() => {
    if (!letter || !height || pinching) return;
    const timer = setTimeout(() => {
      resize(Math.floor(height / line), Math.floor((width - SIDE * 2) / letter));
    }, 80); // 키보드가 움직이는 동안에는 기다린다
    return () => clearTimeout(timer);
  }, [letter, line, height, width, pinching, resize]);

  useEffect(() => {
    if (phase === 'on') input.current?.focus();
  }, [phase]);

  useEffect(() => {
    // 안드로이드는 뒤로 버튼으로 키보드만 닫을 수 있다. 아이폰은 외장 키보드를 쓸 때도 이 신호가 온다
    if (Platform.OS !== 'android') return;
    const listener = Keyboard.addListener('keyboardDidHide', () => input.current?.blur());
    return () => listener.remove();
  }, []);

  const follow = () => {
    bottom.current = true;
    list.current?.scrollToEnd({ animated: false });
  };

  // 글자를 바로 보낸다. 커서가 어디로 갈지 모르니 입력창은 비운다
  const press = (text: string) => {
    send(text);
    setValue(field.clear());
    setMods(NO_MODS);
    follow();
  };

  const change = (next: string) => {
    const { erase, text, late } = field.change(next);
    const back = '\x7f'.repeat(erase);
    if (text && (mods.ctrl || mods.alt)) {
      const [first, ...rest] = text;
      press(back + withMods(first, mods) + rest.join(''));
      return;
    }
    if (erase || text) {
      send(back + text);
      follow();
    }
    if (!late) setValue(field.value);
  };

  const special = (key: Special) => {
    if (key === 'esc') press('\x1b');
    else if (key === 'tab') press('\t');
    else press(arrow({ left: 'D', up: 'A', down: 'B', right: 'C' }[key]));
  };

  const pasteText = async () => {
    const text = await Clipboard.getStringAsync().catch(() => '');
    if (!text) return;
    paste(text);
    setValue(field.clear());
    follow();
    input.current?.focus(); // 붙여넣기 허용을 묻는 창이 뜨면 입력창이 닫힌다
  };

  const turnOff = async () => {
    setStopping(true);
    try {
      await stop();
    } catch {
      Alert.alert('터미널을 끄지 못했어요', '잠시 후 다시 시도해 주세요.');
    }
    setStopping(false);
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader
        title="터미널"
        subtitle={project.name}
        note={hours === null ? undefined : `이번 달 ${hours}시간 남음`}
        onBack={onBack}
      >
        {phase === 'on' && (
          <HeaderButton label="끄기" onPress={() => !stopping && turnOff()} />
        )}
      </WorkHeader>
      {/* 글자 하나의 너비를 잰다 */}
      <NativeText
        style={[styles.code, { fontSize: size, lineHeight: line }, styles.sample]}
        allowFontScaling={false}
        accessible={false}
        onLayout={({ nativeEvent }) => setLetterWidth(nativeEvent.layout.width / SAMPLE.length / size)}
      >
        {SAMPLE}
      </NativeText>
      {phase === 'on' && (
        <KeyboardAvoidingView automaticOffset behavior="padding" style={styles.terminal}>
          <View
            style={[styles.output, !focused && { marginBottom: insets.bottom }]}
            onLayout={({ nativeEvent }) => setHeight(nativeEvent.layout.height)}
            {...handlers}
          >
            <FlatList
              ref={list}
              data={lines}
              extraData={size}
              scrollEnabled={!pinching}
              keyExtractor={(_, index) => String(index)}
              getItemLayout={(_, index) => ({ length: line, offset: line * index, index })}
              renderItem={({ item }) => (
                <Pressable accessible={false} onPress={() => input.current?.focus()}>
                  <Row line={item} focused={focused} letter={letter} />
                </Pressable>
              )}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="always"
              scrollEventThrottle={32}
              onScrollBeginDrag={() => {
                bottom.current = false;
              }}
              onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                if (contentOffset.y + layoutMeasurement.height > contentSize.height - line) {
                  bottom.current = true;
                }
              }}
              onContentSizeChange={() => {
                if (bottom.current) list.current?.scrollToEnd({ animated: false });
              }}
              onLayout={() => {
                if (bottom.current) list.current?.scrollToEnd({ animated: false });
              }}
            />
            {lines.length * line < height && (
              <Pressable
                accessibilityLabel="키보드 열기"
                style={[styles.rest, { top: lines.length * line }]}
                onPress={() => input.current?.focus()}
              />
            )}
          </View>
          <TextInput
            ref={input}
            style={styles.input}
            value={value}
            accessibilityLabel="터미널 입력"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            spellCheck={false}
            importantForAutofill="no"
            caretHidden
            submitBehavior="submit"
            returnKeyType="default"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChangeText={change}
            onSubmitEditing={() => press('\r')}
          />
          {focused && (
            <TerminalKeys
              mods={mods}
              onMod={(mod) => {
                setValue(field.clear());
                setMods((now) => ({ ...now, [mod]: !now[mod] }));
              }}
              onSpecial={special}
              onSymbol={(symbol) => press(withMods(symbol, mods))}
              onPaste={pasteText}
              onHide={() => input.current?.blur()}
            />
          )}
        </KeyboardAvoidingView>
      )}
      {phase === 'starting' && (
        <View style={styles.center} accessibilityLiveRegion="polite">
          <View style={styles.waiting}>
            <TerminalIcon color={colors.navy} />
            <Text style={styles.waitingText}>터미널을 켜고 있어요</Text>
          </View>
        </View>
      )}
      {(phase === 'off' || phase === 'failed') && (
        <View style={[styles.stopped, { paddingBottom: insets.bottom + 32 }]}>
          <View style={styles.center}>
            <Text style={styles.title}>
              {phase === 'off' ? '터미널이 꺼져 있어요' : '터미널을 켜지 못했어요'}
            </Text>
            <Text style={styles.guide}>
              {phase === 'off' ? '파일은 그대로 남아 있어요.' : '잠시 후 다시 시도해 주세요.'}
            </Text>
          </View>
          <Button label="다시 켜기" width={width - gutter * 2} onPress={start} />
        </View>
      )}
    </View>
  );
}

type RowProps = { line: Line; focused: boolean; letter: number };

const Row = memo(function Row({ line, focused, letter }: RowProps) {
  const fontSize = useTextSize('terminal');
  const height = lineHeight();

  return (
    <NativeText
      style={[styles.code, { height, fontSize, lineHeight: height }]}
      allowFontScaling={false}
      numberOfLines={1}
      ellipsizeMode="clip"
    >
      {line.spans.map((span, index) => (
        <NativeText
          key={index}
          style={[
            span.color ? { color: span.color } : null,
            span.back ? { backgroundColor: span.back } : null,
            span.bold ? styles.bold : null,
            span.underline ? styles.underline : null,
            span.cursor && focused ? styles.cursor : null,
          ]}
        >
          <KoreanRuns text={span.text} size={koreanSize()} bold={span.bold} cell={letter * 2} />
        </NativeText>
      ))}
    </NativeText>
  );
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  terminal: { flex: 1 },
  output: { flex: 1, marginTop: 16 },
  rest: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  code: {
    paddingHorizontal: SIDE,
    fontFamily: codeFont,
    includeFontPadding: false,
    color: colors.text,
  },
  sample: { position: 'absolute', left: -2000, paddingHorizontal: 0, opacity: 0 },
  bold: { fontWeight: '700' },
  underline: { textDecorationLine: 'underline' },
  cursor: { color: '#FFFFFF', backgroundColor: colors.navy },
  // 키보드만 쓰고 보이지 않는 입력창
  input: {
    position: 'absolute',
    left: SIDE,
    bottom: 0,
    width: 100,
    height: 20,
    padding: 0,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0)',
    zIndex: -1,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  waiting: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  waitingText: { fontSize: 15, lineHeight: 22, fontWeight: '500', color: colors.navy },
  stopped: { flex: 1, paddingHorizontal: gutter },
  title: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    letterSpacing: -0.4,
    color: colors.text,
  },
  guide: { fontSize: 16, lineHeight: 22, color: colors.sub },
});
