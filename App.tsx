import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { clearAI, clearSession } from './src/ai/settings';
import { clearCodespaces, wakeCodespace } from './src/codespaces';
import type { User } from './src/github';
import { clearLocal } from './src/handoff/local';
import { clearBackupSession } from './src/handoff/server';
import { PRIVACY, TERMS } from './src/legal';
import { clearMedia } from './src/media';
import { FadeIn, Presence, Screen } from './src/motion';
import { clearCache, type Project } from './src/projects';
import { AiSettingsScreen } from './src/screens/AiSettingsScreen';
import { LegalScreen } from './src/screens/LegalScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MainScreen } from './src/screens/MainScreen';
import { PlanScreen } from './src/screens/PlanScreen';
import { SettingsScreen, type SettingsPage } from './src/screens/SettingsScreen';
import { SplashScreen } from './src/screens/SplashScreen';
import { StartScreen } from './src/screens/StartScreen';
import { WorkScreen } from './src/screens/WorkScreen';
import { clearToken, loadToken, saveToken } from './src/session';
type Stage = 'splash' | 'start' | 'login' | 'main';

export default function App() {
  const [screen, setScreen] = useState<Stage>('splash');
  const [token, setToken] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [settings, setSettings] = useState<{ user: User | null } | null>(null);
  const [page, setPage] = useState<SettingsPage | null>(null); // 설정에서 연 화면
  const [aiOpen, setAiOpen] = useState(false);
  const [fontsLoaded, fontsFailed] = useFonts({
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
  });
  const visible = fontsLoaded || fontsFailed ? screen : 'splash';

  const leaveSplash = useCallback(async () => {
    const saved = await loadToken().catch(() => null);
    if (saved) {
      setToken(saved);
      wakeCodespace(saved).catch(() => {});
    }
    setScreen(saved ? 'main' : 'start');
  }, []);

  const login = useCallback((next: string) => {
    saveToken(next).catch(() => {});
    setToken(next);
    setScreen('main');
  }, []);

  const leave = useCallback(() => {
    clearToken().catch(() => {});
    clearCache();
    clearCodespaces();
    clearMedia();
    clearBackupSession();
    clearLocal();
    setToken('');
    setProject(null);
    setSettings(null);
    setPage(null);
    setAiOpen(false);
    setScreen('start');
  }, []);

  const logout = useCallback(() => {
    clearAI();
    leave();
  }, [leave]);

  const expire = useCallback(() => {
    Alert.alert('다시 로그인해 주세요', 'GitHub 연결이 끊어졌어요.');
    clearSession();
    leave();
  }, [leave]);

  const openSettings = useCallback((user: User | null) => setSettings({ user }), []);

  const openAi = useCallback(() => setAiOpen(true), []);

  const closePage = useCallback(() => setPage(null), []);

  const closeProject = useCallback(() => setProject(null), []);

  // 이미 로그인한 채로 권한만 더 받으러 왔으면 취소했을 때 그대로 돌아간다
  const cancelLogin = useCallback(() => setScreen(token ? 'main' : 'start'), [token]);

  const loginAgain = useCallback(() => {
    setProject(null);
    setScreen('login');
  }, []);

  return (
    <SafeAreaProvider>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
        <StatusBar style={visible === 'splash' ? 'auto' : 'dark'} />
        {visible === 'splash' && <SplashScreen onDone={leaveSplash} />}
        {visible !== 'splash' && (
          <FadeIn key={visible} style={styles.fill}>
            {visible === 'start' && <StartScreen onStart={() => setScreen('login')} />}
            {visible === 'login' && <LoginScreen onLogin={login} onCancel={cancelLogin} />}
            {visible === 'main' && (
              <MainScreen
                token={token}
                onOpen={setProject}
                onSettings={openSettings}
                onExpired={expire}
              />
            )}
          </FadeIn>
        )}
        {/* 돌아왔을 때 스크롤이 그대로 있도록 앞 화면 위에 겹친다 */}
        <Presence>
          {project && (
            <Screen key={project.id}>
              <WorkScreen
                token={token}
                project={project}
                onAiSettings={openAi}
                onBack={closeProject}
                onExpired={expire}
                onLogin={loginAgain}
              />
            </Screen>
          )}
        </Presence>
        <Presence>
          {settings && (
            <Screen>
              <SettingsScreen
                token={token}
                user={settings.user}
                aiOpen={aiOpen}
                onAiSettings={openAi}
                onPage={setPage}
                onLogout={logout}
                onBack={() => setSettings(null)}
              />
            </Screen>
          )}
        </Presence>
        <Presence>
          {page && (
            <Screen>
              {page === 'plan' ? (
                <PlanScreen onBack={closePage} />
              ) : (
                <LegalScreen doc={page === 'terms' ? TERMS : PRIVACY} onBack={closePage} />
              )}
            </Screen>
          )}
        </Presence>
        <Presence>
          {aiOpen && (
            <Screen>
              <AiSettingsScreen onBack={() => setAiOpen(false)} />
            </Screen>
          )}
        </Presence>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
