import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { auth } from './lib/firebase';
import {
  ensureUserProfile,
  fetchAppConfig,
  fetchPlans,
  listUserNotifications,
  updateUserPreferences,
} from './lib/db';
import {
  DEFAULT_MODELS,
  DEFAULT_PLANS,
  EASYPAISA_DEFAULT,
  STARTER_CREDITS,
} from './lib/constants';
import type { ActiveView, ModelOption, Plan, UserProfile } from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthScreen } from './components/AuthScreen';
import { ChatWorkspace } from './components/ChatWorkspace';
import { PlansAndBilling } from './components/PlansAndBilling';
import { ProfileView } from './components/ProfileView';
import { AdminDashboard } from './components/AdminDashboard';
import { BrandMark } from './components/BrandMark';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [view, setView] = useState<ActiveView>('chat');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');

  const [plans, setPlans] = useState<Plan[]>(DEFAULT_PLANS.map((p) => ({ ...p })));
  const [models, setModels] = useState<ModelOption[]>(DEFAULT_MODELS);
  const [easyPaisaName, setEasyPaisaName] = useState(EASYPAISA_DEFAULT.accountName);
  const [easyPaisaNumber, setEasyPaisaNumber] = useState(EASYPAISA_DEFAULT.number);
  const [starterCredits, setStarterCredits] = useState(STARTER_CREDITS);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Sync Tailwind dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const loadConfig = async () => {
    const [loadedPlans, loadedConfig] = await Promise.all([fetchPlans(), fetchAppConfig()]);
    setPlans(loadedPlans);
    setModels(loadedConfig.models);
    setEasyPaisaName(loadedConfig.easyPaisaName);
    setEasyPaisaNumber(loadedConfig.easyPaisaNumber);
    setStarterCredits(loadedConfig.starterCredits);
  };

  const loadUnreadCount = async (uid: string) => {
    try {
      const notifs = await listUserNotifications(uid);
      setUnreadNotifications(notifs.filter((n) => !n.read).length);
    } catch {
      // Non-fatal
    }
  };

  const refreshProfile = async () => {
    if (!authUser) return;
    const p = await ensureUserProfile(authUser);
    setProfile(p);
    await loadUnreadCount(authUser.uid);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      setProfileError(null);
      if (!user) {
        setProfile(null);
        setView('chat');
        setAuthReady(true);
        return;
      }
      try {
        const [userProfile] = await Promise.all([ensureUserProfile(user), loadConfig()]);
        setProfile(userProfile);
        setTheme(userProfile.theme === 'light' ? 'light' : 'dark');
        await loadUnreadCount(user.uid);
      } catch (err) {
        setProfileError(err instanceof Error ? err.message : 'Failed to load user profile.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (profile) {
      setProfile({ ...profile, theme: next });
      try {
        await updateUserPreferences(profile.uid, { theme: next });
      } catch {
        // Preference persistence is non-fatal
      }
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3] gap-4">
        <BrandMark size={38} />
        <div className="flex items-center gap-2 text-sm text-neutral-500">
          <Loader2 className="w-4 h-4 animate-spin text-[#10a37f]" />
          <span>Loading ChatGPT Pro PK...</span>
        </div>
      </div>
    );
  }

  if (!authUser) {
    return (
      <ErrorBoundary>
        <AuthScreen theme={theme} onToggleTheme={handleToggleTheme} />
      </ErrorBoundary>
    );
  }

  if (profileError || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3] p-6">
        <div className="max-w-md w-full border border-neutral-200 dark:border-[#2f2f2f] rounded-2xl p-6">
          <h1 className="text-lg font-semibold mb-2">Unable to load account</h1>
          <p className="text-sm text-neutral-500 mb-4 break-words">
            {profileError || 'Please refresh the page and sign in again.'}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl bg-[#10a37f] text-white text-sm font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {view === 'chat' && (
        <ChatWorkspace
          authUser={authUser}
          profile={profile}
          models={models}
          theme={theme}
          unreadNotifications={unreadNotifications}
          onToggleTheme={handleToggleTheme}
          onNavigate={setView}
          onProfileCreditsChange={(nextCredits) =>
            setProfile((prev) => (prev ? { ...prev, credits: nextCredits } : prev))
          }
          onRefreshProfile={refreshProfile}
        />
      )}

      {view === 'plans' && (
        <PlansAndBilling
          profile={profile}
          plans={plans}
          easyPaisaName={easyPaisaName}
          easyPaisaNumber={easyPaisaNumber}
          onBack={async () => {
            await refreshProfile();
            setView('chat');
          }}
        />
      )}

      {view === 'profile' && (
        <ProfileView
          profile={profile}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onBack={() => setView('chat')}
          onProfileUpdated={(name) =>
            setProfile((prev) => (prev ? { ...prev, displayName: name } : prev))
          }
          onNotificationsChanged={() => loadUnreadCount(authUser.uid)}
        />
      )}

      {view === 'admin' && (
        <AdminDashboard
          profile={profile}
          plans={plans}
          models={models}
          easyPaisaName={easyPaisaName}
          easyPaisaNumber={easyPaisaNumber}
          starterCredits={starterCredits}
          onBack={async () => {
            await refreshProfile();
            setView('chat');
          }}
          onConfigSaved={loadConfig}
        />
      )}
    </ErrorBoundary>
  );
}
