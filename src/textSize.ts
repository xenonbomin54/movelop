import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

// 두 손가락으로 바꾸는 글자 크기. 코드와 터미널을 따로 기억한다
export type TextKind = 'code' | 'terminal';

export const DEFAULT_SIZE: Record<TextKind, number> = { code: 14, terminal: 13 };
const MIN = 8;
const MAX = 24;

const sizes = { ...DEFAULT_SIZE };
const watchers = new Set<() => void>();
const watch = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};
const keyOf = (kind: TextKind) => `text-size-${kind}`;
const clamp = (size: number) => Math.min(Math.max(Math.round(size), MIN), MAX);

function change(kind: TextKind, size: number) {
  if (sizes[kind] === size) return false;
  sizes[kind] = size;
  watchers.forEach((watcher) => watcher());
  return true;
}

export const textSize = (kind: TextKind) => sizes[kind];

export const useTextSize = (kind: TextKind) => useSyncExternalStore(watch, () => sizes[kind]);

export function setTextSize(kind: TextKind, size: number) {
  const next = clamp(size);
  if (change(kind, next)) AsyncStorage.setItem(keyOf(kind), String(next)).catch(() => {});
}

(['code', 'terminal'] as const).forEach((kind) =>
  AsyncStorage.getItem(keyOf(kind))
    .then((saved) => {
      if (Number(saved)) change(kind, clamp(Number(saved)));
    })
    .catch(() => {}),
);
