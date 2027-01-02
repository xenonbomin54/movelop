import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, fetchCode, fetchFiles, GitHubError, push } from './github';
import { NEW_FILE_MODE } from './files';
import { type Project, read, write } from './projects';
import { loadSwitches } from './switches';
import { DEVCONTAINER, setupFiles, TERMINAL_PORT } from './terminal/setup';

const NAME = 'Movelop'; // 앱이 만든 Codespace에 붙이는 이름. 다른 곳에서 만든 것은 건드리지 않는다
const MACHINE = 'basicLinux32gb'; // 2코어. 무료 시간이 가장 천천히 준다
const IDLE_MINUTES = 30;
const KEEP_MINUTES = 30 * 24 * 60; // GitHub가 허용하는 가장 긴 기간

const KNOWN = 'codespaces'; // 프로젝트별 Codespace 이름과 마지막으로 쓴 것

type Known = { last?: string; names: Record<string, string> };

// 로그인에 Codespaces 권한이 없다
export class ScopeError extends Error {}

type Codespace = {
  name: string;
  display_name: string | null;
  state: string;
  repository: { id: number };
};

const at = (name: string) => `/user/codespaces/${encodeURIComponent(name)}`;

const loadKnown = async () => (await read<Known>(KNOWN)) ?? { names: {} };

async function remember(project: Project, name: string) {
  const known = await loadKnown();
  await write(KNOWN, { last: name, names: { ...known.names, [project.id]: name } });
}

export const clearCodespaces = () => AsyncStorage.removeItem(KNOWN).catch(() => {});

// 이 프로젝트의 Codespace 이름. 없으면 null
export async function findCodespace(token: string, project: Project) {
  let codespaces: Codespace[];
  try {
    const data = await api(token, `/user/codespaces?per_page=100&_=${Date.now()}`);
    codespaces = data.codespaces;
  } catch (error) {
    if (error instanceof GitHubError && (error.status === 403 || error.status === 404)) {
      throw /rate limit/i.test(error.message) ? error : new ScopeError();
    }
    throw error;
  }
  const found = codespaces.find(
    ({ display_name, state, repository }) =>
      display_name === NAME && String(repository.id) === project.id && state !== 'Deleted',
  );
  if (found) await remember(project, found.name);
  return found?.name ?? null;
}

// 설정 파일이 없거나 예전 것이면 커밋 하나로 올린 뒤 Codespace를 만든다
export async function createCodespace(token: string, project: Project) {
  const { commit, files } = await fetchFiles(token, project);
  const changed = await Promise.all(
    setupFiles.map(async ({ path, text }) => {
      const file = files.find((item) => item.path === path);
      return !file || (await fetchCode(token, project, file.sha)) !== text;
    }),
  );
  const uploads = setupFiles
    .filter((_, index) => changed[index])
    .map((file) => ({ ...file, mode: NEW_FILE_MODE }));
  if (uploads.length > 0) {
    await push(token, project, {
      parent: commit,
      files: uploads,
      message: 'Movelop 터미널 설정',
    });
  }

  const created: Codespace = await api(token, `/repos/${project.fullName}/codespaces`, {
    method: 'POST',
    body: {
      ref: project.branch,
      machine: MACHINE,
      devcontainer_path: DEVCONTAINER,
      display_name: NAME,
      idle_timeout_minutes: IDLE_MINUTES,
      retention_period_minutes: KEEP_MINUTES,
    },
  });
  await remember(project, created.name);
  return created.name;
}

export async function codespaceState(token: string, name: string): Promise<string> {
  return (await api(token, `${at(name)}?_=${Date.now()}`)).state;
}

export const startCodespace = (token: string, name: string) =>
  api(token, `${at(name)}/start`, { method: 'POST' });

export const stopCodespace = (token: string, name: string) =>
  api(token, `${at(name)}/stop`, { method: 'POST' });

// 기다리지 않아도 되게 미리 켜 둔다. 이미 만든 것만 켜고, 안 되면 터미널을 열 때 다시 켠다
export async function wakeCodespace(token: string, project?: Project) {
  if (!(await loadSwitches()).wake) return;
  const known = await loadKnown();
  const name = project ? known.names[project.id] : known.last;
  if (!name) return;
  if (project && known.last !== name) await remember(project, name);
  await startCodespace(token, name);
}

export type Tunnel = { url: string; key: string; portUrl: string; manageKey: string };

// 터미널 포트에 들어가는 주소와 열쇠. 열쇠는 하루짜리이고 이 Codespace에만 통한다.
// GitHub 토큰으로도 들어갈 수 있지만 그러면 토큰이 Codespace 안의 프로그램에까지 전달된다.
// 공개 문서에는 없고 GitHub CLI가 쓰는 방법이다
export async function openTunnel(token: string, name: string): Promise<Tunnel | null> {
  const data = await api(token, `${at(name)}?internal=true&refresh=true&_=${Date.now()}`);
  const tunnel = data.connection?.tunnelProperties;
  if (!tunnel?.connectAccessToken) return null;
  const service = tunnel.serviceUri.replace('global.', `${tunnel.clusterId}.`).replace(/\/$/, '');
  return {
    url: `wss://${name}-${TERMINAL_PORT}.${tunnel.domain}/`,
    key: tunnel.connectAccessToken,
    portUrl: `${service}/tunnels/${tunnel.tunnelId}/ports/${TERMINAL_PORT}?api-version=2023-09-27-preview`,
    manageKey: tunnel.managePortsAccessToken,
  };
}

// 포트가 아직 등록되지 않았을 때 비공개로 등록한다
export const registerPort = ({ portUrl, manageKey }: Tunnel) =>
  fetch(portUrl, {
    method: 'PUT',
    headers: { Authorization: `tunnel ${manageKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ portNumber: TERMINAL_PORT, protocol: 'http' }),
  });

const FREE_CORE_HOURS: Record<string, number> = { free: 120, pro: 180 }; // 요금제별 한 달 무료 코어시간
const CORE_HOUR_PRICE = 0.09;
const CORES = 2;

type Usage = { product: string; sku: string; grossAmount: number };

export type Hours = { left: number; total: number };

// 이번 달 남은 무료 시간. 앱이 만드는 2코어로 쓸 때의 시간이다. 알 수 없으면 null.
// GitHub는 코어 수에 맞춰 값을 매기므로 금액으로 코어시간을 구한다. 몇 시간 늦게 반영된다
export async function hoursLeft(token: string): Promise<Hours | null> {
  const { login, plan } = await api(token, '/user');
  const free = FREE_CORE_HOURS[plan?.name];
  if (!free) return null;
  const now = new Date();
  const { usageItems }: { usageItems: Usage[] } = await api(
    token,
    `/users/${login}/settings/billing/usage?year=${now.getUTCFullYear()}&month=${now.getUTCMonth() + 1}`,
  );
  const cost = usageItems
    .filter(({ product, sku }) => /codespaces/i.test(product) && !/storage/i.test(sku))
    .reduce((sum, { grossAmount }) => sum + grossAmount, 0);
  const left = Math.max(0, Math.floor((free - cost / CORE_HOUR_PRICE) / CORES));
  return { left, total: free / CORES };
}
