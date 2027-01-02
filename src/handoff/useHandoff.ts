import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import type { Side } from '../diff';
import { type Draft, replaceDrafts } from '../drafts';
import { fetchFiles, fetchHead, type FileList, GitHubError } from '../github';
import { formatTime, type Project, read, write } from '../projects';
import { loadSwitches } from '../switches';
import type { Code, EnvFile } from './format';
import { BackupError, type Item, listBackups, loadCode, loadEnv, type Saved, saveEnv } from './server';
import { choose, combine, draftsOf, type PcClash, rebaseLocal, settleLocal } from './take';

// 이 프로젝트에서 마지막으로 이어받은 것. branch는 PC에서 쓰던 브랜치가 기본 브랜치와 다를 때만 있다
type Taken = { code: number; env: boolean; branch?: string };
type Offer = { code: Saved<Code> | null; env: Saved<EnvFile[]> | null; time: string; paths: string[] };
type Overlap = { drafts: Draft[]; clashes: PcClash[]; branch?: string; offer: Offer | null };

const NOTHING: Taken = { code: 0, env: false };
const takenKey = (id: string) => `taken:${id}`;

export const loadBranch = async (id: string) => (await read<Taken>(takenKey(id)))?.branch;

type Props = {
  token: string;
  project: Project;
  drafts: Draft[] | null;
  editing: boolean; // 파일을 열어 두었다. 치는 중인 .env를 바꾸지 않는다
  idle: boolean; // 파일 목록만 열려 있다. 고치는 중에는 묻지 않는다
  onTake: (drafts: Draft[], branch?: string) => void;
  onExpired: () => void;
};

// PC에서 백업한 작업을 확인하고 이어받는다. .env는 폰에 저장하지 않고 열 때마다 받는다
export function useHandoff({ token, project, drafts, editing, idle, onTake, onExpired }: Props) {
  const { id, local } = project;
  const [offer, setOffer] = useState<Offer | null>(null);
  const [overlap, setOverlap] = useState<Overlap | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [env, setEnv] = useState<EnvFile[]>([]);
  const stored = useRef<{ version: number; files: EnvFile[] }>({ version: 0, files: [] });
  const later = useRef(0); // 나중에 받기로 한 코드의 버전. 이 화면을 나갈 때까지 다시 묻지 않는다
  const checking = useRef(false);
  const active = useRef(true);
  const missed = useRef(false); // 다른 화면을 보는 동안 확인이 끝나서 묻지 못했다
  const now = useRef({ drafts, editing, idle });
  now.current = { drafts, editing, idle };

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const keepEnv = useCallback(({ version, value }: Pick<Saved<EnvFile[]>, 'version' | 'value'>) => {
    stored.current = { version, files: value };
    setEnv(value);
  }, []);

  const check = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    try {
      const switches = await loadSwitches();
      if (!switches.env && (local || !switches.code)) return;
      const [items, saved] = await Promise.all([listBackups(token, id), read<Taken>(takenKey(id))]);
      const taken = saved ?? NOTHING;
      const find = (kind: Item['kind']) =>
        switches[kind] ? items.find((item) => item.kind === kind) : undefined; // 설정에서 끈 것은 없는 셈 친다
      const codeItem = find('code');
      const envItem = find('env');
      const newCode = !local && codeItem && codeItem.version !== taken.code;
      const newEnv = envItem && envItem.version !== stored.current.version;
      const [code, loadedEnv] = await Promise.all([
        newCode && codeItem.version !== later.current ? loadCode(token, id) : null,
        newEnv ? loadEnv(token, id) : null,
      ]);
      if (!active.current) return;
      // 한 번 이어받았으면 그 뒤로는 묻지 않고 최신으로 맞춘다
      const open = local || taken.env || envItem?.device === 'phone';
      if (loadedEnv && open && !now.current.editing) keepEnv(loadedEnv);
      if (!now.current.idle) {
        missed.current = true;
        return;
      }
      const askEnv = open || (!code && later.current !== 0) ? null : loadedEnv;
      if (!code && !askEnv) return;
      const times = [code, askEnv].map((item) => (item ? Date.parse(item.updatedAt) : 0));
      setOffer({
        code,
        env: askEnv,
        time: formatTime(Math.max(...times)),
        paths: [...(code?.value.files ?? []), ...(askEnv?.value ?? [])].map(({ path }) => path),
      });
    } catch {
      // 백업을 쓰지 않는 계정이거나 연결이 끊겼다. 다음에 열 때 다시 확인한다
    } finally {
      checking.current = false;
    }
  }, [token, id, local, keepEnv]);

  const ready = drafts !== null;
  useEffect(() => {
    if (!ready) return;
    check();
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active' && now.current.idle) check();
    });
    return () => listener.remove();
  }, [ready, check]);

  useEffect(() => {
    if (!idle || !missed.current) return;
    missed.current = false;
    check();
  }, [idle, check]);

  const finish = async (next: Draft[], taken: Offer | null, branch?: string) => {
    next.sort((a, b) => a.path.localeCompare(b.path));
    await replaceDrafts(id, now.current.drafts ?? [], next);
    if (taken) {
      const before = (await read<Taken>(takenKey(id))) ?? NOTHING;
      await write(takenKey(id), {
        code: taken.code?.version ?? before.code,
        env: before.env || !!taken.env,
        branch: taken.code ? branch : before.branch,
      });
      if (taken.env) keepEnv(taken.env);
    }
    if (!active.current) return;
    setOffer(null);
    setOverlap(null);
    setChoosing(false);
    onTake(next, taken?.code ? branch : project.branch);
  };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      if (error instanceof GitHubError && error.status === 401) onExpired();
      else if (active.current) Alert.alert('이어받지 못했어요', '잠시 후 다시 시도해 주세요.');
    }
    if (active.current) setBusy(false);
  };

  const accept = () =>
    run(async () => {
      if (!offer) return;
      const mine = now.current.drafts ?? [];
      if (!offer.code) return finish(mine, offer, project.branch);
      const code = offer.code.value;
      const branch = await branchOf(token, project, code.branch);
      const head = await fetchFiles(token, { ...project, branch });
      const incoming = await draftsOf(token, project, code, head);
      const result = combine(mine, incoming);
      if (result.clashes.length === 0) return finish(result.drafts, offer, branch);
      setOverlap({ ...result, branch, offer });
      setOffer(null);
    });

  // PC에만 있는 프로젝트를 PC에서 더 고쳤으면 폰의 수정을 새 내용에 맞춘다
  const update = useCallback(
    (list: FileList) => {
      const mine = now.current.drafts ?? [];
      if (!local || mine.every(({ commit }) => commit === list.commit)) return;
      const result = rebaseLocal(id, mine, list);
      if (result.clashes.length > 0) setOverlap({ ...result, offer: null });
      else {
        replaceDrafts(id, mine, result.drafts)
          .then(() => onTake(result.drafts))
          .catch(() => {});
      }
    },
    [id, local, onTake],
  );

  const submit = (sides: Side[][]) =>
    run(async () => {
      if (!overlap) return;
      const chosen = overlap.clashes.map((clash, index) => choose(clash, sides[index]));
      const all = [...overlap.drafts, ...(local ? settleLocal(chosen) : chosen)];
      await finish(all, overlap.offer, overlap.branch);
    });

  const skip = () => {
    if (busy) return;
    const skipped = offer ?? overlap?.offer;
    later.current = skipped?.code?.version ?? -1;
    setOffer(null);
    setOverlap(null);
    setChoosing(false);
  };

  // 고친 .env를 올린다. 그 사이 PC가 저장했으면 이 파일만 바꿔서 다시 올린다
  const upload = async (path: string, text: string) => {
    if (stored.current.files.some((file) => file.path === path && file.content === text)) return;
    try {
      for (let attempt = 1; ; attempt++) {
        const { version, files } = stored.current;
        const next = files.map((file) => (file.path === path ? { path, content: text } : file));
        try {
          keepEnv({ version: await saveEnv(token, id, version, next), value: next });
          return;
        } catch (error) {
          const moved = error instanceof BackupError && error.status === 409;
          if (!moved || attempt === 3) throw error;
          const { version: newer, value } = await loadEnv(token, id);
          const known = value.some((file) => file.path === path);
          stored.current = { version: newer, files: known ? value : [...value, { path, content: '' }] };
        }
      }
    } catch {
      if (!active.current) return;
      Alert.alert('.env를 저장하지 못했어요', '고친 내용이 아직 PC에 전달되지 않았어요.', [
        { text: '닫기', style: 'cancel' },
        { text: '다시 시도', onPress: () => upload(path, text) },
      ]);
    }
  };

  return {
    offer,
    overlap,
    choosing,
    busy,
    env,
    envReady: stored.current.version > 0,
    accept,
    skip,
    update,
    submit,
    choose: () => setChoosing(true),
    closeChoices: () => {
      if (!busy) setChoosing(false);
    },
    typeEnv: (path: string, content: string) =>
      setEnv((files) => files.map((file) => (file.path === path ? { path, content } : file))),
    uploadEnv: upload,
  };
}

// PC에서 쓰던 브랜치가 GitHub에도 있으면 그 브랜치에 이어서 작업한다
async function branchOf(token: string, project: Project, branch: string) {
  if (!branch || branch === project.branch) return project.branch;
  try {
    await fetchHead(token, { ...project, branch });
    return branch;
  } catch (error) {
    if (error instanceof GitHubError && error.status === 404) return project.branch;
    throw error;
  }
}
