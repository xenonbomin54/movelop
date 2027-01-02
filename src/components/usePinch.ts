import { useRef, useState } from 'react';
import { type NativeTouchEvent, PanResponder } from 'react-native';
import { setTextSize, type TextKind, textSize } from '../textSize';

const spread = ([a, b]: readonly NativeTouchEvent[]) => Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);

// 두 손가락을 벌리고 오므리면 글자 크기를 바꾼다. 그동안 pinching이 참이라 스크롤을 멈출 수 있다.
// onStart에는 두 손가락 가운데의 화면 위치를 준다
export function usePinch(kind: TextKind, onStart?: (pageX: number, pageY: number) => void) {
  const [pinching, setPinching] = useState(false);
  const started = useRef(onStart);
  started.current = onStart;
  const first = useRef<{ size: number; spread: number } | null>(null);

  const [responder] = useState(() => {
    const two = ({ nativeEvent }: { nativeEvent: NativeTouchEvent }) =>
      nativeEvent.touches.length === 2;
    const begin = (touches: readonly NativeTouchEvent[]) => {
      const [a, b] = touches;
      first.current = { size: textSize(kind), spread: Math.max(spread(touches), 1) };
      started.current?.((a.pageX + b.pageX) / 2, (a.pageY + b.pageY) / 2);
    };
    const end = () => {
      first.current = null;
      setPinching(false);
    };
    return PanResponder.create({
      // 먼저 댄 손가락은 줄이나 목록이 잡고 있어서, 두 번째 손가락이 닿으면 가로챈다
      onStartShouldSetPanResponderCapture: two,
      onMoveShouldSetPanResponderCapture: two,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: ({ nativeEvent: { touches } }) => {
        if (touches.length !== 2) return;
        setPinching(true);
        begin(touches);
      },
      onPanResponderMove: ({ nativeEvent: { touches } }) => {
        if (touches.length !== 2) {
          first.current = null; // 손가락을 하나 떼었다 다시 대면 그때부터 다시 잰다
          return;
        }
        if (!first.current) begin(touches);
        else setTextSize(kind, (first.current.size * spread(touches)) / first.current.spread);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  });

  return { pinching, handlers: responder.panHandlers };
}
