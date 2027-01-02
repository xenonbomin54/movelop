import { read, write } from './projects';

// 설정에서 켜고 끄는 것. 처음에는 모두 켜져 있다
export type Switches = {
  wake: boolean; // 터미널 미리 켜기
  code: boolean; // PC의 코드 이어받기
  env: boolean; // PC의 .env 이어받기
};

const KEY = 'switches';

export const loadSwitches = async (): Promise<Switches> => ({
  wake: true,
  code: true,
  env: true,
  ...(await read<Partial<Switches>>(KEY)),
});

export const saveSwitches = (next: Switches) => write(KEY, next);
