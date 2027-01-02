import { type ComponentType, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, View } from 'react-native';
import { bodyOf, type Cursor } from '../editor';
import type { Selection } from '../selection';
import { colors } from '../theme';
import { colAt, lineHeight, widthOf } from './CodeList';
import { AiIcon, CopyIcon, CutIcon, EditIcon, PasteIcon } from './Icons';

const GRAB = 44; // 손잡이를 잡을 수 있는 폭
const BUTTON = 44;
const MENU_HEIGHT = 48;

export type Visible = { top: number; left: number; width: number; height: number };

type Props = {
  lines: string[];
  selection: Pick<Selection, 'from' | 'to'>;
  codeLeft: number; // 코드 글자가 시작하는 위치
  view: () => Visible; // 지금 보이는 범위
  onMove: (end: 'from' | 'to', at: Cursor) => void;
  onDragging: (dragging: boolean) => void;
  onCopy: () => void;
  onPaste: () => void;
  // 보기에서는 수정, 고치는 중에는 잘라내기가 메뉴에 나온다
  onEdit?: () => void;
  onAi?: () => void;
  onCut?: () => void;
};

// 고른 범위의 양 끝 손잡이와 메뉴. 코드 목록 안에서 같이 스크롤된다
export function SelectionLayer({
  lines,
  selection: { from, to },
  codeLeft,
  view,
  onMove,
  onDragging,
  onCopy,
  onPaste,
  onEdit,
  onAi,
  onCut,
}: Props) {
  const [dragging, setDragging] = useState(false);
  const menuWidth = BUTTON * (2 + [onEdit, onAi, onCut].filter(Boolean).length) + 10;
  const xOf = ({ line, col }: Cursor) => codeLeft + widthOf(bodyOf(lines[line]).slice(0, col));

  const move = (end: 'from' | 'to', x: number, y: number) => {
    const line = Math.min(Math.max(Math.floor(y / lineHeight()), 0), lines.length - 1);
    onMove(end, { line, col: colAt(bodyOf(lines[line]), x - codeLeft) });
  };
  const drag = (value: boolean) => {
    setDragging(value);
    onDragging(value);
  };

  return (
    <>
      <Handle end="from" x={xOf(from)} y={from.line * lineHeight()} onMove={move} onDragging={drag} />
      <Handle end="to" x={xOf(to)} y={to.line * lineHeight()} onMove={move} onDragging={drag} />
      {!dragging && (
        <View
          style={[
            styles.menu,
            { width: menuWidth },
            menuPlace(xOf(to), from.line, to.line, view(), menuWidth),
          ]}
        >
          <MenuButton label="복사" Icon={CopyIcon} onPress={onCopy} />
          <MenuButton label="붙여넣기" Icon={PasteIcon} onPress={onPaste} />
          {onEdit && <MenuButton label="수정" Icon={EditIcon} onPress={onEdit} />}
          {onCut && <MenuButton label="잘라내기" Icon={CutIcon} onPress={onCut} />}
          {onAi && (
            <MenuButton label="AI에게 요청" Icon={AiIcon} color={colors.navy} onPress={onAi} />
          )}
        </View>
      )}
    </>
  );
}

// 고른 곳 바로 아래에 둔다. 자리가 없으면 위로, 위에도 없으면 화면 가운데로 옮긴다
function menuPlace(x: number, first: number, last: number, view: Visible, width: number) {
  const clamp = (value: number, min: number, max: number) => Math.max(Math.min(value, max), min);
  const below = (last + 1) * lineHeight() + 16 - view.top;
  const above = first * lineHeight() - 16 - MENU_HEIGHT - view.top;
  const fits = (y: number) => y >= 8 && y + MENU_HEIGHT <= view.height - 8;
  const y = fits(below) ? below : fits(above) ? above : (view.height - MENU_HEIGHT) / 2;
  const left = clamp(x - view.left - width / 2, 16, view.width - 16 - width);
  return { left: left + view.left, top: y + view.top };
}

type HandleProps = {
  end: 'from' | 'to';
  x: number;
  y: number;
  onMove: (end: 'from' | 'to', x: number, y: number) => void;
  onDragging: (dragging: boolean) => void;
};

function Handle(props: HandleProps) {
  const latest = useRef(props);
  latest.current = props;
  const grabbed = useRef({ x: 0, y: 0 });
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const { x, y, onDragging } = latest.current;
        grabbed.current = { x, y: y + lineHeight() / 2 };
        onDragging(true);
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const { end, onMove } = latest.current;
        onMove(end, grabbed.current.x + dx, grabbed.current.y + dy);
      },
      onPanResponderRelease: () => latest.current.onDragging(false),
      onPanResponderTerminate: () => latest.current.onDragging(false),
    }),
  );
  const { end, x, y } = props;

  return (
    <View
      {...responder.panHandlers}
      accessibilityLabel={end === 'from' ? '선택 시작' : '선택 끝'}
      style={[styles.handle, { left: x - GRAB / 2, top: y - 14, height: lineHeight() + 28 }]}
    >
      <View style={[styles.bar, { height: lineHeight() }]} />
      <View style={[styles.knob, end === 'from' ? styles.knobTop : styles.knobBottom]} />
    </View>
  );
}

type MenuButtonProps = {
  label: string;
  Icon: ComponentType<{ color?: string }>;
  color?: string;
  onPress: () => void;
};

const MenuButton = ({ label, Icon, color, onPress }: MenuButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    style={styles.menuButton}
    onPress={onPress}
  >
    <Icon color={color} />
  </Pressable>
);

const styles = StyleSheet.create({
  handle: { position: 'absolute', width: GRAB },
  bar: {
    position: 'absolute',
    top: 14,
    left: GRAB / 2 - 1,
    width: 2,
    backgroundColor: colors.navy,
  },
  knob: {
    position: 'absolute',
    left: GRAB / 2 - 5,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.navy,
  },
  knobTop: { top: 5 },
  knobBottom: { bottom: 5 },
  menu: {
    position: 'absolute',
    height: MENU_HEIGHT,
    padding: 4,
    flexDirection: 'row',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 8px 28px rgba(10, 20, 60, 0.14)',
  },
  menuButton: { flex: 1, height: 38, alignItems: 'center', justifyContent: 'center' },
});
