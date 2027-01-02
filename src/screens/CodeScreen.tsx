import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type FlatList,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Turn } from '../ai/prompt';
import { blockSecret, useAiEdit } from '../ai/useAiEdit';
import { AI_BUTTON, AiButton } from '../components/AiButton';
import {
  AiLimit,
  AiRequest,
  AiResult,
  REQUEST_HEIGHT,
  RESULT_HEIGHT,
} from '../components/AiPanels';
import { CodeEditor, type EditStart } from '../components/CodeEditor';
import {
  CodeLine,
  CodeList,
  colAt,
  isTooWide,
  lineHeight,
  longestOf,
  markOf,
  numberWidthOf,
  widthOf,
} from '../components/CodeList';
import { EditButton, HeaderButton } from '../components/HeaderButton';
import { SelectionLayer } from '../components/SelectionLayer';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { type Draft, isEditable } from '../drafts';
import { bodyOf, type Cursor } from '../editor';
import { fileName, folderName, type RepoFile } from '../files';
import { fetchCode, GitHubError } from '../github';
import { highlight, TAB, type Token } from '../highlight';
import type { Project } from '../projects';
import { extend, selectAt, selectedText, type Selection } from '../selection';
import { Presence } from '../motion';
import { useTextSize } from '../textSize';
import { colors } from '../theme';
import { useBack } from './useBack';

const MAX_SIZE = 1_000_000;
const MAX_EDIT_SIZE = 500_000;
const SYMLINK = '120000';

// 코드 한 줄. AI가 고친 결과를 볼 때는 더한 줄과 지운 줄도 들어간다
type Row = { label: string; tokens: Token[]; kind?: 'add' | 'remove' };

type Props = {
  token: string;
  project: Project;
  file: RepoFile;
  draft?: Draft;
  changes: number;
  created?: boolean; // 방금 만든 파일이라 바로 고치기 시작한다
  onSave: (base: string, text: string) => void;
  onFinish?: (text: string) => void; // 수정을 마쳤다
  onAi: () => void; // 파일이나 프로젝트 전체를 맡기는 창
  onAnswer: (turn: Turn) => void;
  onAiSettings: () => void;
  onChanges: () => void;
  onBack: () => void;
  onExpired: () => void;
};

export function CodeScreen({
  token,
  project,
  file,
  draft,
  changes,
  created = false,
  onSave,
  onFinish,
  onAi,
  onAnswer,
  onAiSettings,
  onChanges,
  onBack,
  onExpired,
}: Props) {
  const insets = useSafeAreaInsets();
  const [fetched, setFetched] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [original, setOriginal] = useState(created ? '' : null); // 고치기 시작할 때의 내용
  const [start, setStart] = useState<EditStart | undefined>(
    created ? { from: { line: 0, col: 0 }, to: { line: 0, col: 0 } } : undefined,
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [waiting, setWaiting] = useState<Selection | null>(null); // 수정을 마치면 AI에 맡길 곳
  const [dragging, setDragging] = useState(false);
  const { width } = useWindowDimensions();
  useTextSize('code'); // 크기가 바뀌면 줄 번호 칸과 고른 곳을 다시 계산한다
  const view = useRef({ top: 0, left: 0, height: 0 });
  const list = useRef<FlatList<Row>>(null);

  const base = draft?.base ?? fetched;
  const unreadable = !!draft?.base64; // PC에서 이어받은, 글이 아닌 파일
  const code = unreadable ? null : (draft?.text ?? fetched);
  const needed = code === null && !unreadable;

  useEffect(() => {
    if (!needed) return;
    let active = true;
    const load = async () => {
      if (file.size > MAX_SIZE) return setMessage('파일이 너무 커서 열 수 없어요');
      try {
        const source = await fetchCode(token, project, file.sha);
        if (!active) return;
        if (source.includes('\0')) setMessage('코드 파일이 아니라서 열 수 없어요');
        else setFetched(source);
      } catch (error) {
        if (!active) return;
        if (error instanceof GitHubError && error.status === 401) onExpired();
        else setMessage('파일을 불러오지 못했어요');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [needed, token, project, file, onExpired]);

  const cancel = () => {
    if (original === null || base === null) return;
    const discard = () => {
      onSave(base, original);
      setOriginal(null);
    };
    Alert.alert('수정을 취소할까요?', '이번에 고친 내용이 사라져요.', [
      { text: '계속 수정', style: 'cancel' },
      { text: '수정 취소', style: 'destructive', onPress: discard },
    ]);
  };


  const editing = original !== null;
  const lines = useMemo(() => {
    if (code === null || editing) return null;
    const all = highlight(file.path, code);
    return all.length > 1 && all[all.length - 1].length === 0 ? all.slice(0, -1) : all;
  }, [file.path, code, editing]);
  const numberWidth = numberWidthOf(lines?.length ?? 0);
  const firstLine = Math.round(view.current.top / lineHeight());
  const codeLeft = numberWidth + 7;
  const source = useMemo(() => (code ?? '').split('\n'), [code]);

  const ai = useAiEdit({
    token,
    path: file.path,
    code,
    lines: source,
    onAnswer,
    onSettings: onAiSettings,
    onExpired,
  });
  const { asking, suggestion } = ai;
  const asked = asking?.selection;

  // 고친 내용이 저장되면 열려 있던 요청이 닫혀서, 저장된 다음에 연다
  useEffect(() => {
    if (editing || !waiting) return;
    setWaiting(null);
    ai.open(waiting);
  }, [editing, waiting]);
  const reviewing = asking !== null || suggestion !== null;

  const rows = useMemo(() => {
    const plain: Row[] = (lines ?? []).map((tokens, index) => ({
      label: String(index + 1),
      tokens,
    }));
    if (!suggestion) return plain;
    const { at, text, lines: changed } = suggestion;
    const after = highlight(file.path, text);
    const shown = changed.map(({ kind, old, new: next }): Row => {
      if (kind === 'same') return plain[at + old];
      return kind === 'remove'
        ? { ...plain[at + old], label: '−', kind }
        : { label: '+', tokens: after[at + next], kind };
    });
    const removed = changed.filter(({ kind }) => kind !== 'add').length;
    return [...plain.slice(0, at), ...shown, ...plain.slice(at + removed)];
  }, [lines, suggestion, file.path]);
  const longest = useMemo(() => longestOf(rows.map((row) => row.tokens)), [rows]);

  const panel = asked
    ? {
        after: asked.to.line,
        height: REQUEST_HEIGHT,
        element: (
          <AiRequest
            initial={asking.request}
            waiting={ai.busy ? '답을 준비하고 있어요' : null}
            onChange={ai.type}
            onSend={ai.send}
            onStop={ai.stop}
          />
        ),
      }
    : suggestion
      ? {
          after: suggestion.at + suggestion.lines.length - 1,
          height: RESULT_HEIGHT,
          element: (
            <AiResult
              summary={suggestion.summary}
              onCancel={ai.close}
              onApply={() => {
                if (base !== null) onSave(base, suggestion.text);
              }}
            />
          ),
        }
      : undefined;

  // 입력칸이나 결과가 키보드나 화면 끝에 가리면 보이는 데까지만 밀어 올린다
  const bottom = panel && (panel.after + 1) * lineHeight() + panel.height;
  const reveal = () => {
    const { top, height } = view.current;
    if (height && bottom && bottom + 8 > top + height) {
      list.current?.scrollToOffset({ offset: bottom + 8 - height, animated: false });
    }
  };
  useEffect(reveal, [panel?.after, panel?.height]);

  const leave = reviewing ? ai.close : onBack;
  useBack(original !== null ? cancel : selection ? () => setSelection(null) : leave);

  const canEdit = () => {
    if (code === null || base === null) return false;
    if (file.size > MAX_EDIT_SIZE) {
      Alert.alert('고칠 수 없는 파일이에요', '파일이 너무 커요.');
    } else if (file.mode === SYMLINK || (!draft && !isEditable(base, file.size))) {
      Alert.alert('고칠 수 없는 파일이에요', 'UTF-8로 저장된 글자 파일만 고칠 수 있어요.');
    } else if (isTooWide(longest) || code.includes(TAB)) {
      Alert.alert('고칠 수 없는 파일이에요', '한 줄이 너무 길거나 특수한 빈칸이 있어요.');
    } else {
      return true;
    }
    return false;
  };

  const edit = (from?: EditStart) => {
    if (!canEdit()) return;
    ai.close();
    setStart(from);
    setSelection(null);
    setOriginal(code);
  };

  const askAi = () => {
    if (!selection || !canEdit()) return;
    setSelection(null);
    ai.open(selection);
  };

  const hold = (line: number, pageX: number) => {
    const body = bodyOf(source[line]);
    const x = pageX + view.current.left - codeLeft;
    const onCode = pageX >= numberWidth && x < widthOf(body);
    // 가장 가까운 글자 사이가 아니라 누른 글자 자체를 찾는다
    const near = colAt(body, x);
    const col = widthOf(body.slice(0, near)) > x ? near - 1 : near;
    setSelection(selectAt(source, line, onCode ? Math.max(col, 0) : null));
  };

  const move = (end: 'from' | 'to', at: Cursor) =>
    setSelection((now) => now && extend(source, now, end, at));

  const copy = () => {
    if (selection) Clipboard.setStringAsync(selectedText(source, selection)).catch(() => {});
    setSelection(null);
  };

  const paste = async () => {
    const copied = await Clipboard.getStringAsync().catch(() => '');
    if (selection && copied) edit({ from: selection.from, to: selection.to, paste: copied });
  };

  // 줄 전체에 칠하는 곳. AI에 요청할 때는 글자 일부만 골랐어도 그 줄들을 고친다
  const picked = asked ?? (selection?.whole ? selection : null);
  const isPicked = (line: number) =>
    picked !== null && line >= picked.from.line && line <= picked.to.line;

  const markedOn = (line: number) =>
    selection && !selection.whole ? markOf(source, selection, line) : undefined;

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      {editing && base !== null ? (
        <CodeEditor
          path={file.path}
          title={fileName(file.path)}
          text={original}
          firstLine={firstLine}
          start={start}
          onChange={(text) => onSave(base, text)}
          onCancel={(changed) => (changed ? cancel() : setOriginal(null))}
          onDone={(text, line) => {
            view.current = { top: line * lineHeight(), left: 0, height: 0 };
            onSave(base, text);
            setOriginal(null);
            onFinish?.(text);
          }}
          onAi={(text, line, picked) => {
            if (blockSecret(file.path)) return;
            view.current = { top: line * lineHeight(), left: 0, height: 0 };
            onSave(base, text);
            setOriginal(null);
            setWaiting(picked);
          }}
        />
      ) : (
        <>
          <WorkHeader
            title={fileName(file.path)}
            subtitle={folderName(file.path)}
            onBack={leave}
          >
            {lines && <EditButton onPress={() => edit()} />}
            {changes > 0 && <HeaderButton label={`변경 ${changes}`} onPress={onChanges} />}
          </WorkHeader>
          {lines ? (
            <KeyboardAvoidingView
              automaticOffset
              behavior="padding"
              enabled={asking !== null}
              style={styles.list}
            >
              <CodeList
                listRef={list}
                data={rows}
                panel={panel}
                longest={longest}
                numberWidth={numberWidth}
                firstLine={firstLine}
                paddingBottom={insets.bottom + 24 + AI_BUTTON}
                extraData={[selection, asked]}
                locked={dragging}
                onTop={(y) => {
                  view.current.top = Math.max(y, 0);
                }}
                onLeft={(x) => {
                  view.current.left = Math.max(x, 0);
                }}
                onHeight={(height) => {
                  view.current.height = height;
                  reveal();
                }}
                header={
                  selection ? (
                    <SelectionLayer
                      lines={source}
                      selection={selection}
                      codeLeft={codeLeft}
                      view={() => {
                        const { top, left, height } = view.current;
                        return { top, left, width, height: height - insets.bottom };
                      }}
                      onMove={move}
                      onDragging={setDragging}
                      onCopy={copy}
                      onPaste={paste}
                      onEdit={() => edit({ from: selection.from, to: selection.to })}
                      onAi={askAi}
                    />
                  ) : undefined
                }
                renderItem={(row, index, pin) => (
                  <Pressable
                    accessibilityLabel={`${row.kind ? KINDS[row.kind].name : `${row.label}번째 줄`} ${row.tokens.map(({ text }) => text).join('')}`}
                    onPress={() => (asking ? ai.close() : setSelection(null))}
                    onLongPress={
                      reviewing ? undefined : (event) => hold(index, event.nativeEvent.pageX)
                    }
                  >
                    <CodeLine
                      label={row.label}
                      labelColor={row.kind && KINDS[row.kind].label}
                      tokens={row.tokens}
                      numberWidth={numberWidth}
                      pin={pin}
                      background={
                        row.kind
                          ? KINDS[row.kind].field
                          : isPicked(index)
                            ? colors.activeLine
                            : undefined
                      }
                      marked={markedOn(index)}
                    />
                  </Pressable>
                )}
              />
            </KeyboardAvoidingView>
          ) : message || unreadable ? (
            <Text style={styles.message}>{message || '코드 파일이 아니라서 열 수 없어요'}</Text>
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.sub} />
          )}
          {lines && !reviewing && !selection && <AiButton onPress={onAi} />}
        </>
      )}
      <Presence>
        {ai.limited && (
          <Sheet onClose={ai.closeLimit}>
            <AiLimit onAddKey={ai.addKey} onClose={ai.closeLimit} />
          </Sheet>
        )}
      </Presence>
    </View>
  );
}

const KINDS = {
  add: { name: '더한 줄', label: colors.added, field: colors.addedField },
  remove: { name: '지운 줄', label: colors.danger, field: colors.removedField },
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { flex: 1 },
  message: {
    marginTop: 60,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 60 },
});
