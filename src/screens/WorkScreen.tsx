import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useAiFiles } from '../ai/useAiFiles';
import { AiFilesSheet } from '../components/AiFilesSheet';
import { CommitSheet } from '../components/CommitSheet';
import { ConflictSheet } from '../components/ConflictSheet';
import { HandoffSheet } from '../components/HandoffSheet';
import { Sheet } from '../components/Sheet';
import { TerminalSheet } from '../components/TerminalSheet';
import { createCodespace, findCodespace, ScopeError, wakeCodespace } from '../codespaces';
import { commitDrafts, commitToNewBranch, PathTakenError, type Result, settle } from '../commit';
import type { Side } from '../diff';
import { type Draft, loadDrafts, removeDraft, saveDraft } from '../drafts';
import { NEW_FILE_MODE, type RepoFile } from '../files';
import { type FileList, GitHubError } from '../github';
import { loadBranch, useHandoff } from '../handoff/useHandoff';
import { mediaKind } from '../media';
import { Presence, Screen } from '../motion';
import type { Project } from '../projects';
import { ChangesScreen } from './ChangesScreen';
import { CodeScreen } from './CodeScreen';
import { ConflictScreen } from './ConflictScreen';
import { DiffScreen } from './DiffScreen';
import { FilesScreen } from './FilesScreen';
import { MediaScreen } from './MediaScreen';
import { TerminalScreen } from './TerminalScreen';

type Props = {
  token: string;
  project: Project;
  onAiSettings: () => void;
  onBack: () => void;
  onExpired: () => void;
  onLogin: () => void; // 권한을 더 받으려고 다시 로그인한다
};

// asCode는 SVG를 이미지가 아니라 코드로 열었다는 뜻
type Opened = { file: RepoFile; commit: string; created?: boolean; asCode?: boolean };

// 한 프로젝트의 작업 화면 묶음. 새로 연 화면을 앞 화면 위에 겹쳐서 돌아왔을 때 스크롤이 그대로 있다
export function WorkScreen({ token, project: opening, onAiSettings, onBack, onExpired, onLogin }: Props) {
  const [branch, setBranch] = useState(opening.branch);
  const project = useMemo(() => ({ ...opening, branch }), [opening, branch]);
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [version, setVersion] = useState(0);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'commit' | 'conflict' | null>(null);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState<Result | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const files = useRef<FileList | null>(null);
  const [aiPath, setAiPath] = useState<string | null>(null); // AI가 고친 파일 중 보고 있는 것

  const [terminal, setTerminal] = useState<string | null>(null); // 열어 둔 Codespace 이름
  const [asking, setAsking] = useState(false); // 터미널을 만들지 묻는 창
  const [preparing, setPreparing] = useState(false);

  useEffect(() => {
    if (!opening.local) wakeCodespace(token, opening).catch(() => {});
  }, [token, opening]);

  useEffect(() => {
    const load = async () => {
      const [saved, taken] = await Promise.all([
        loadDrafts(opening.id).catch(() => []),
        loadBranch(opening.id),
      ]);
      // 이어받은 것을 모두 올렸으면 다시 기본 브랜치를 본다
      if (saved.length > 0 && taken) setBranch(taken);
      setDrafts(saved);
    };
    load();
  }, [opening.id]);

  const open = useCallback((file: RepoFile, commit: string) => setOpened({ file, commit }), []);
  const showChanges = useCallback(() => setChangesOpen(true), []);
  const list = drafts ?? [];

  const take = useCallback((next: Draft[], on?: string) => {
    setDrafts(next);
    if (on) setBranch(on);
  }, []);
  const handoff = useHandoff({
    token,
    project,
    drafts,
    editing: !!opened,
    idle: !opened && !changesOpen && !sheet && !terminal && !asking && !busy,
    onTake: take,
    onExpired,
  });
  const { update } = handoff;
  const keepFiles = useCallback(
    (next: FileList) => {
      files.current = next;
      update(next);
    },
    [update],
  );
  const { env: envFiles, envReady } = handoff;
  const forTerminal = useMemo(
    () => ({ branch, home: opening.branch, drafts: drafts ?? [], env: envReady ? envFiles : null }),
    [branch, opening.branch, drafts, envReady, envFiles],
  );
  const envPaths = useMemo(() => handoff.env.map(({ path }) => path), [handoff.env]);

  const create = (path: string, commit: string) => {
    const gone = list.find((draft) => draft.path === path); // PC에서 지운 자리에 다시 만든다
    const draft: Draft = gone
      ? { ...gone, text: '', deleted: undefined }
      : { path, mode: NEW_FILE_MODE, commit, sha: '', base: '', text: '' };
    saveDraft(project.id, draft);
    setDrafts((now) => sorted([...(now ?? []).filter((other) => other !== gone), draft]));
    const file = { path, folder: false, sha: '', mode: NEW_FILE_MODE, size: 0 };
    setOpened({ file, commit, created: true });
  };

  const restore = (path: string) => {
    removeDraft(project.id, path);
    setDrafts((now) => (now ?? []).filter((draft) => draft.path !== path));
  };

  const env = handoff.env.find(({ path }) => path === opened?.file.path);

  const save = (base: string, text: string) => {
    if (!opened) return;
    const { file, commit } = opened;
    if (env) return handoff.typeEnv(file.path, text);
    const sha = list.find((draft) => draft.path === file.path)?.sha ?? file.sha;
    if (text === base && sha) {
      restore(file.path);
      return;
    }
    setDrafts((now) => {
      const before = (now ?? []).find((draft) => draft.path === file.path);
      const draft = before
        ? { ...before, text }
        : { path: file.path, mode: file.mode, commit, sha: file.sha, base, text };
      saveDraft(project.id, draft);
      return sorted([...(now ?? []).filter((other) => other.path !== file.path), draft]);
    });
  };

  // AI가 고친 파일들을 한 번에 저장한다. 원본과 같아진 파일은 수정 목록에서 뺀다
  const saveAll = (changed: Draft[]) => {
    const same = (draft: Draft) => !!draft.sha && draft.text === draft.base;
    for (const draft of changed) {
      if (same(draft)) removeDraft(project.id, draft.path);
      else saveDraft(project.id, draft);
    }
    const paths = new Set(changed.map((draft) => draft.path));
    setDrafts((now) =>
      sorted([
        ...(now ?? []).filter((draft) => !paths.has(draft.path)),
        ...changed.filter((draft) => !same(draft)),
      ]),
    );
  };

  const ai = useAiFiles({
    token,
    project,
    drafts: list,
    list: () => files.current,
    onApply: saveAll,
    onSettings: onAiSettings,
    onExpired,
  });
  const aiChange = ai.result?.changes.find(({ draft }) => draft.path === aiPath);

  const finish = async (sent: Draft[]) => {
    await Promise.all(sent.map((draft) => removeDraft(project.id, draft.path)));
    setDrafts([]);
    setMessage('');
    setConflict(null);
    setChoosing(false);
    setSheet(null);
    setDiffPath(null);
    setChangesOpen(false);
    setOpened(null);
    setVersion((value) => value + 1);
  };

  const showError = (error: unknown, sent: Draft[]) => {
    const status = error instanceof GitHubError ? error.status : 0;
    const reason = error instanceof Error ? error.message : '';
    const title = '올리지 못했어요';
    if (status === 401) {
      onExpired();
    } else if (error instanceof PathTakenError) {
      Alert.alert(title, `${error.message} 자리에 그 사이 같은 이름의 파일이나 폴더가 생겼어요.`);
    } else if (/workflow/i.test(reason) || (status === 404 && hasWorkflow(sent))) {
      Alert.alert(title, 'GitHub Actions 설정 파일은 앱에서 올릴 수 없어요.');
    } else if (status === 422 && /protect|rule|pull request/i.test(reason)) {
      Alert.alert(title, `${project.branch}에 바로 올리지 못하게 막아둔 레포예요.`, [
        { text: '취소', style: 'cancel' },
        { text: '새 브랜치로 푸시', onPress: () => submitNewBranch(sent) },
      ]);
    } else if ((status === 403 && !/rate limit/i.test(reason)) || status === 404) {
      Alert.alert(title, '이 레포에 올릴 권한이 없어요.');
    } else {
      Alert.alert(title, '고친 내용은 그대로 있어요. 잠시 후 다시 시도해 주세요.');
    }
  };

  const submit = async (sent: Draft[]) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await commitDrafts(token, project, sent, message.trim());
      if (result.clashes.length > 0) {
        setConflict(result);
        setChoosing(false);
        setSheet('conflict');
      } else {
        await finish(sent);
      }
    } catch (error) {
      showError(error, sent);
    }
    setBusy(false);
  };

  const submitNewBranch = async (sent: Draft[]) => {
    setBusy(true);
    try {
      const parent = (conflict?.clashes[0]?.draft ?? sent[0]).commit;
      const branch = await commitToNewBranch(token, project, sent, message.trim(), parent);
      await finish(sent);
      Alert.alert('새 브랜치에 올렸어요', `${branch}\nGitHub에서 ${project.branch}에 합쳐 주세요.`);
    } catch (error) {
      showError(error, sent);
    }
    setBusy(false);
  };

  // 고른 결과를 새로 올라온 내용 위의 수정으로 바꿔 저장한 뒤 다시 올린다
  const submitChoices = async (sides: Side[][]) => {
    if (!conflict || busy) return;
    const paths = conflict.clashes.map((clash) => clash.draft.path);
    const next = list.filter((draft) => !paths.includes(draft.path));
    conflict.clashes.forEach((clash, index) => {
      const draft = settle(clash, sides[index]);
      if (draft) {
        saveDraft(project.id, draft);
        next.push(draft);
      } else {
        removeDraft(project.id, paths[index]);
      }
    });
    setDrafts(sorted(next));
    await submit(next);
  };

  const openTerminal = async () => {
    if (preparing) return;
    setPreparing(true);
    try {
      const name = await findCodespace(token, project);
      if (name) setTerminal(name);
      else setAsking(true);
    } catch (error) {
      if (error instanceof ScopeError) {
        Alert.alert('다시 로그인해 주세요', '터미널을 쓰려면 Codespaces 권한이 필요해요.', [
          { text: '취소', style: 'cancel' },
          { text: '로그인', onPress: onLogin },
        ]);
      } else if (error instanceof GitHubError && error.status === 401) onExpired();
      else Alert.alert('터미널을 열지 못했어요', '잠시 후 다시 시도해 주세요.');
    }
    setPreparing(false);
  };

  const createTerminal = async () => {
    if (preparing) return;
    setPreparing(true);
    try {
      const name = await createCodespace(token, project);
      setAsking(false);
      setTerminal(name);
    } catch (error) {
      const status = error instanceof GitHubError ? error.status : 0;
      const reason = error instanceof Error ? error.message : '';
      const title = '터미널을 만들지 못했어요';
      if (status === 401) onExpired();
      else if (/billing|spending|quota|payment/i.test(reason) || status === 402) {
        Alert.alert(title, 'GitHub Codespaces 무료 사용량을 다 썼어요.');
      } else if (/protect|rule|pull request/i.test(reason)) {
        Alert.alert(title, `${project.branch}에 바로 올리지 못하게 막아둔 레포예요.`);
      } else if ((status === 403 && !/rate limit/i.test(reason)) || status === 404) {
        Alert.alert(title, '이 레포에서 터미널을 만들 권한이 없어요.');
      } else Alert.alert(title, '잠시 후 다시 시도해 주세요.');
    }
    setVersion((value) => value + 1); // 설정 커밋이 올라갔을 수 있다
    setPreparing(false);
  };

  const diff = list.find((draft) => draft.path === diffPath);
  const openedDraft: Draft | undefined = useMemo(
    () =>
      env
        ? { path: env.path, mode: NEW_FILE_MODE, commit: '', sha: '', base: env.content, text: env.content }
        : drafts?.find((draft) => draft.path === opened?.file.path),
    [env, drafts, opened?.file.path],
  );
  const found = opened ? mediaKind(opened.file.path) : null;
  // 앱에서 만든 파일은 글자라서 SVG가 아니면 코드로 연다
  const kind = found === 'svg' || opened?.file.sha || openedDraft?.base64 ? found : null;
  const close = () => setOpened(null);

  return (
    <View style={styles.fill}>
      {drafts && (
        <FilesScreen
          token={token}
          project={project}
          drafts={list}
          env={envPaths}
          version={version}
          onList={keepFiles}
          onOpen={open}
          onCreate={create}
          onChanges={showChanges}
          onAi={() => ai.open(null)}
          onTerminal={project.local ? undefined : openTerminal}
          onBack={onBack}
          onExpired={onExpired}
        />
      )}
      <Presence>
        {terminal && (
          <Screen>
            <TerminalScreen
              token={token}
              project={project}
              files={forTerminal}
              name={terminal}
              onBack={() => setTerminal(null)}
              onGone={() => {
                setTerminal(null);
                setAsking(true);
              }}
              onExpired={onExpired}
            />
          </Screen>
        )}
      </Presence>
      <Presence>
        {opened && drafts && (
          <Screen>
            {kind && !opened.asCode && !opened.created ? (
              <MediaScreen
                token={token}
                project={project}
                file={opened.file}
                kind={kind}
                draft={openedDraft}
                changes={list.length}
                onCode={() => setOpened({ ...opened, asCode: true })}
                onChanges={showChanges}
                onBack={close}
                onExpired={onExpired}
              />
            ) : (
              <CodeScreen
                token={token}
                project={project}
                file={opened.file}
                draft={openedDraft}
                changes={list.length}
                created={opened.created}
                onSave={save}
                onFinish={env && ((text) => handoff.uploadEnv(env.path, text))}
                onAi={() => ai.open({ file: opened.file, commit: opened.commit })}
                onAnswer={(turn) =>
                  ai.openAnswer({ file: opened.file, commit: opened.commit }, turn)
                }
                onAiSettings={onAiSettings}
                onChanges={showChanges}
                onBack={opened.asCode ? () => setOpened({ ...opened, asCode: false }) : close}
                onExpired={onExpired}
              />
            )}
          </Screen>
        )}
      </Presence>
      <Presence>
        {changesOpen && (
          <Screen>
            <ChangesScreen
              branch={project.branch}
              drafts={list}
              onOpen={setDiffPath}
              onCommit={project.local ? undefined : () => setSheet('commit')}
              onBack={() => setChangesOpen(false)}
            />
          </Screen>
        )}
      </Presence>
      <Presence>
        {diff && (
          <Screen>
            <DiffScreen
              draft={diff}
              onRestore={() => {
                restore(diff.path);
                setDiffPath(null);
                if (!diff.sha && opened?.file.path === diff.path) setOpened(null);
              }}
              onBack={() => setDiffPath(null)}
            />
          </Screen>
        )}
      </Presence>
      <Presence>
        {choosing && conflict && (
          <Screen>
            <ConflictScreen
              theirsLabel={`${project.branch}의 변경`}
              clashes={conflict.clashes}
              busy={busy}
              onSubmit={submitChoices}
              onBack={() => {
                if (!busy) setChoosing(false);
              }}
            />
          </Screen>
        )}
      </Presence>
      <Presence>
        {handoff.choosing && handoff.overlap && (
          <Screen>
            <ConflictScreen
              mineLabel="폰의 변경"
              theirsLabel="PC의 변경"
              submitLabel="이어받기"
              clashes={handoff.overlap.clashes}
              busy={handoff.busy}
              onSubmit={handoff.submit}
              onBack={handoff.closeChoices}
            />
          </Screen>
        )}
      </Presence>
      <Presence>
        {aiChange && (
          <Screen>
            <DiffScreen
              draft={{ ...aiChange.draft, base: aiChange.before }}
              onBack={() => setAiPath(null)}
            />
          </Screen>
        )}
      </Presence>
      {/* 창이 닫히는 동안 다른 창이 열리면 함께 닫혀서 한 번에 하나만 둔다 */}
      <Presence>
        {sheet ? (
          <Sheet
            onClose={() => {
              if (!busy) setSheet(null);
            }}
          >
            {sheet === 'conflict' && conflict ? (
              <ConflictSheet
                branch={project.branch}
                result={conflict}
                busy={busy}
                onChoose={() => {
                  setSheet(null);
                  setChoosing(true);
                }}
                onNewBranch={() => submitNewBranch(list)}
              />
            ) : (
              <CommitSheet
                branch={project.branch}
                message={message}
                busy={busy}
                onMessage={setMessage}
                onSubmit={() => submit(list)}
                onClose={() => setSheet(null)}
              />
            )}
          </Sheet>
        ) : asking ? (
          <TerminalSheet
            branch={project.branch}
            busy={preparing}
            onCreate={createTerminal}
            onClose={() => setAsking(false)}
          />
        ) : handoff.offer ? (
          <HandoffSheet
            title="PC 작업을 이어받을까요?"
            text={`${handoff.offer.time}에 PC에서 저장했어요.`}
            label="바뀐 파일"
            paths={handoff.offer.paths}
            submitLabel="이어받기"
            busy={handoff.busy}
            onSubmit={handoff.accept}
            onLater={handoff.skip}
          />
        ) : handoff.overlap && !handoff.choosing ? (
          <HandoffSheet
            title="양쪽에서 같은 곳을 고쳤어요"
            text={'PC와 폰에서 같은 줄을 다르게 고쳤어요.\n어느 쪽을 쓸지 골라 주세요. 나머지는 둘 다 남아요.'}
            label="겹친 파일"
            paths={handoff.overlap.clashes.map(({ draft }) => draft.path)}
            submitLabel="직접 고르기"
            busy={handoff.busy}
            onSubmit={handoff.choose}
            onLater={handoff.skip}
          />
        ) : ai.opened && !aiChange ? (
          <AiFilesSheet ai={ai} onOpen={setAiPath} />
        ) : null}
      </Presence>
    </View>
  );
}

const sorted = (drafts: Draft[]) => drafts.sort((a, b) => a.path.localeCompare(b.path));

const hasWorkflow = (drafts: Draft[]) =>
  drafts.some((draft) => draft.path.startsWith('.github/workflows/'));

const styles = StyleSheet.create({ fill: { flex: 1 } });
