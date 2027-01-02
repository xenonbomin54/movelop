import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  LayoutAnimation,
  StyleSheet,
  useWindowDimensions,
  type ViewProps,
} from 'react-native';

// 움직임은 0.3초 안팎. 0.4초를 넘기지 않는다. 코드와 터미널에 입력하는 곳에는 쓰지 않는다
const ENTER = 300;
const LEAVE = 240;
const PRESS = 120;

// 휴대폰에서 동작 줄이기를 켰으면 움직이지 않는다
let still = false;
AccessibilityInfo.isReduceMotionEnabled().then((on) => (still = on), () => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => (still = on));

const run = (value: Animated.Value, toValue: number, duration: number) =>
  Animated.timing(value, {
    toValue,
    duration: still ? 0 : duration,
    easing: Easing.out(Easing.cubic),
    useNativeDriver: true,
  }).start();

const Leaving = createContext(false);

// 안에 있던 것이 없어져도 닫히는 움직임이 끝날 때까지 남겨 둔다
export function Presence({ children }: { children: ReactNode }) {
  const last = useRef<ReactNode>(null);
  const [kept, setKept] = useState(false);
  const shown = !!children;
  if (shown) last.current = children;

  useEffect(() => {
    if (shown) {
      setKept(true);
      return;
    }
    const timer = setTimeout(() => {
      last.current = null;
      setKept(false);
    }, still ? 0 : LEAVE + 40);
    return () => clearTimeout(timer);
  }, [shown]);

  return (
    <Leaving.Provider value={!shown}>{shown || kept ? last.current : null}</Leaving.Provider>
  );
}

// 열리면 0에서 1로, 닫히면 다시 0으로 간다
export function useMotion() {
  const leaving = useContext(Leaving);
  const [value] = useState(() => new Animated.Value(0));
  useEffect(() => {
    run(value, leaving ? 0 : 1, leaving ? LEAVE : ENTER);
  }, [value, leaving]);
  return { value, leaving };
}

// 앞 화면 위에 오른쪽에서 밀려 들어오는 화면
export function Screen({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions();
  const { value, leaving } = useMotion();
  const translateX = value.interpolate({ inputRange: [0, 1], outputRange: [width, 0] });

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { transform: [{ translateX }] }]}
      pointerEvents={leaving ? 'none' : 'auto'}
      accessibilityViewIsModal={!leaving}
    >
      {children}
    </Animated.View>
  );
}

// 처음 나올 때 서서히 나타난다
export function FadeIn({ style, ...props }: ViewProps) {
  const [opacity] = useState(() => new Animated.Value(0));
  useEffect(() => run(opacity, 1, ENTER), [opacity]);
  return <Animated.View {...props} style={[style, { opacity }]} />;
}

// 누르는 동안 살짝 작아진다
export function usePress() {
  const [scale] = useState(() => new Animated.Value(1));
  const onPressIn = useCallback(() => run(scale, 0.95, PRESS), [scale]);
  const onPressOut = useCallback(() => run(scale, 1, PRESS), [scale]);
  return { press: { onPressIn, onPressOut }, pressed: { transform: [{ scale }] } };
}

// 스위치처럼 이미 있는 것을 옮긴다
export const glide = (value: Animated.Value, to: number) => run(value, to, LEAVE);

// 열린 정도에 맞춰 돌린다
export function useTurn(open: boolean) {
  const [value] = useState(() => new Animated.Value(open ? 1 : 0));
  useEffect(() => run(value, open ? 1 : 0, LEAVE), [value, open]);
  return {
    transform: [{ rotate: value.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }],
  };
}

// 바로 다음에 바뀌는 목록의 줄이 서서히 나타나고 옮겨 간다
export function smoothNext() {
  if (still) return;
  const { easeInEaseOut } = LayoutAnimation.Types;
  const { opacity } = LayoutAnimation.Properties;
  LayoutAnimation.configureNext({
    duration: LEAVE,
    create: { type: easeInEaseOut, property: opacity },
    update: { type: easeInEaseOut },
    delete: { type: easeInEaseOut, property: opacity },
  });
}
