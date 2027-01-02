import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { MAX_REQUEST } from '../ai/prompt';
import { FadeIn } from '../motion';
import { colors, gutter, inputFont } from '../theme';
import { Button, SecondaryButton } from './Button';
import { AiIcon, CheckIcon, CloseIcon, SendIcon, StopIcon } from './Icons';
import { SheetTitle } from './Sheet';
import { Text } from './Text';

export const REQUEST_HEIGHT = 89;
export const RESULT_HEIGHT = 60;

type RequestProps = {
  initial: string;
  waiting: string | null; // 답을 기다리는 동안 보여줄 글
  focused?: boolean;
  onChange: (text: string) => void;
  onSend: () => void;
  onStop: () => void;
};

const WAVE = 4; // 빛이 지나가는 폭(글자 수)

// 아이콘부터 마지막 글자까지 빛이 차례로 지나간다
function Waiting({ label }: { label: string }) {
  const [time] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(time, {
        toValue: 1,
        duration: 1600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [time]);

  const length = label.length + 1;
  const glow = (index: number) => {
    const at = (place: number) => (place + WAVE) / (length + WAVE * 2);
    return {
      opacity: time.interpolate({
        inputRange: [at(index - WAVE), at(index), at(index + WAVE)],
        outputRange: [1, 0.25, 1],
        extrapolate: 'clamp',
      }),
    };
  };

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={styles.waiting}
    >
      <Animated.View style={[styles.waitingIcon, glow(0)]}>
        <AiIcon color={colors.navy} />
      </Animated.View>
      {[...label].map((letter, index) => (
        <Animated.View key={index} style={glow(index + 1)}>
          <Text style={styles.waitingText}>{letter === ' ' ? '\u00a0' : letter}</Text>
        </Animated.View>
      ))}
    </View>
  );
}

// 글자는 여기서만 들고 있어서 칠 때마다 코드 목록을 다시 그리지 않는다
export function RequestBox({ initial, waiting, focused = true, onChange, onSend, onStop }: RequestProps) {
  const [text, setText] = useState(initial);
  const empty = !text.trim();

  return (
    <View style={styles.box}>
      {waiting ? (
        <View style={styles.sent}>
          <Text style={styles.sentText} numberOfLines={1}>
            {text.trim().replace(/\s+/g, ' ')}
          </Text>
          <Waiting label={waiting} />
        </View>
      ) : (
        <TextInput
          style={[styles.input, { fontFamily: inputFont(text) }]}
          value={text}
          onChangeText={(next) => {
            setText(next);
            onChange(next);
          }}
          accessibilityLabel="AI에게 할 요청"
          placeholder="고칠 내용이나 궁금한 점"
          placeholderTextColor={colors.placeholder}
          multiline
          autoFocus={focused}
          maxLength={MAX_REQUEST}
        />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={waiting ? '멈추기' : '보내기'}
        disabled={empty}
        hitSlop={8}
        style={[styles.send, empty && styles.disabled]}
        onPress={waiting ? onStop : onSend}
      >
        {waiting ? <StopIcon /> : <SendIcon color="#FFFFFF" />}
      </Pressable>
    </View>
  );
}

export const AiRequest = (props: RequestProps) => (
  <FadeIn style={styles.request}>
    <RequestBox {...props} />
  </FadeIn>
);

type ResultProps = { summary: string; onCancel: () => void; onApply: () => void };

export const AiResult = ({ summary, onCancel, onApply }: ResultProps) => (
  <FadeIn style={styles.result}>
    <ScrollView style={styles.summaryBox} contentContainerStyle={styles.summaryContent}>
      <Text style={styles.summary}>{summary}</Text>
    </ScrollView>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="취소"
      style={[styles.button, styles.cancel]}
      onPress={onCancel}
    >
      <CloseIcon />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="적용" onPress={onApply}>
      <LinearGradient
        colors={colors.gradient}
        start={{ x: 0, y: 0.3 }}
        end={{ x: 1, y: 0.7 }}
        style={styles.button}
      >
        <CheckIcon color="#FFFFFF" />
      </LinearGradient>
    </Pressable>
  </FadeIn>
);

export function AiLimit({ onAddKey, onClose }: { onAddKey: () => void; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const half = (width - gutter * 2 - 8) / 2;

  return (
    <>
      <SheetTitle>무료 AI 한도를 다 썼어요</SheetTitle>
      <Text style={styles.sheetText}>
        {'내 API 키를 추가하면 바로 이어서 쓸 수 있어요.\n입력한 요청은 그대로 있어요.'}
      </Text>
      <View style={styles.actions}>
        <SecondaryButton label="닫기" width={half} onPress={onClose} />
        <Button label="내 키 추가" width={half} onPress={onAddKey} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  request: { height: REQUEST_HEIGHT, paddingVertical: 8, paddingHorizontal: gutter },
  box: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: colors.navy,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  input: {
    flex: 1,
    marginVertical: 8,
    marginLeft: 16,
    marginRight: 48,
    padding: 0,
    paddingTop: 4,
    paddingBottom: 0,
    outlineStyle: 'solid',
    outlineWidth: 0,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'top',
    color: colors.text,
  },
  sent: { flex: 1, marginLeft: 16, marginRight: 48, justifyContent: 'center' },
  sentText: { fontSize: 16, lineHeight: 22, color: colors.sub },
  waiting: { height: 22, flexDirection: 'row', alignItems: 'center' },
  waitingIcon: { marginRight: 6 },
  waitingText: { fontSize: 15, lineHeight: 22, fontWeight: '500', color: colors.navy },
  send: {
    position: 'absolute',
    right: 8,
    bottom: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.navy,
  },
  disabled: { opacity: 0.4 },
  result: {
    height: RESULT_HEIGHT,
    paddingHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
  },
  summaryBox: { flex: 1 },
  summaryContent: { flexGrow: 1, justifyContent: 'center' },
  summary: { fontSize: 14, lineHeight: 20, color: colors.text },
  button: {
    width: 44,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancel: { backgroundColor: colors.field },
  sheetText: { marginTop: 10, fontSize: 16, lineHeight: 24, color: colors.sub },
  actions: { marginTop: 28, flexDirection: 'row', gap: 8 },
});
