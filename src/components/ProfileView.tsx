import React, { useEffect, useState } from 'react';
import { sendPasswordResetEmail, signOut } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Loader2,
  LogOut,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatDateShort, formatDateTime, hasActiveProAccess } from '../lib/constants';
import {
  listUserNotifications,
  listUserUsageLogs,
  markNotificationRead,
  updateUserPreferences,
} from '../lib/db';
import type { NotificationItem, UsageLog, UserProfile } from '../types';

interface ProfileViewProps {
  profile: UserProfile;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
  onProfileUpdated: (name: string) => void;
  onNotificationsChanged: () => Promise<void>;
}

export function ProfileView({
  profile,
  theme,
  onToggleTheme,
  onBack,
  onProfileUpdated,
  onNotificationsChanged,
}: ProfileViewProps) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);
  const [loading, setLoading] = useState(true);

  const isPro = hasActiveProAccess(profile);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const [notifs, logs] = await Promise.all([
          listUserNotifications(profile.uid),
          listUserUsageLogs(profile.uid),
        ]);
        setNotifications(notifs);
        setUsageLogs(logs);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [profile.uid]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    setMessage(null);
    try {
      await updateUserPreferences(profile.uid, { displayName: displayName.trim() });
      onProfileUpdated(displayName.trim());
      setMessage('Profile updated.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordReset = async () => {
    try {
      await sendPasswordResetEmail(auth, profile.email);
      setResetSent(true);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not send reset email.');
    }
  };

  const handleMarkRead = async (id: string) => {
    await markNotificationRead(id);
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await onNotificationsChanged();
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  return (
    <div className="min-h-screen bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3]">
      <header className="h-14 px-4 sm:px-6 border-b border-neutral-200 dark:border-[#242424] flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to chat</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="flex items-center gap-2 text-sm text-red-600 dark:text-red-400 hover:underline cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Log out</span>
        </button>
      </header>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {/* Account Overview */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-6 pb-8 border-b border-neutral-200 dark:border-[#262626]">
          <div className="flex items-center gap-4">
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-full object-cover"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-neutral-200 dark:bg-[#262626] flex items-center justify-center">
                <UserIcon className="w-7 h-7 text-neutral-500" />
              </div>
            )}
            <div>
              <h1 className="text-2xl font-semibold">{profile.displayName}</h1>
              <p className="text-sm text-neutral-500">{profile.email}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 mt-1">
                <span>{profile.activePlanName}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{profile.role}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {profile.unlimitedCredits ? 'Unlimited credits' : `${profile.credits.toLocaleString()} credits`}
                </span>
                {isPro && profile.proAccessType === 'owner' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#10a37f]">Lifetime Owner Access</span>
                  </>
                )}
                {profile.proExpiresAt && profile.proAccessType !== 'lifetime' && profile.proAccessType !== 'owner' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Expires {formatDateShort(profile.proExpiresAt)}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            className="h-10 px-4 rounded-xl border border-neutral-300 dark:border-[#333333] hover:bg-neutral-100 dark:hover:bg-[#242424] text-sm font-medium flex items-center gap-2 self-start sm:self-center cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
        </section>

        {/* Edit Profile & Security */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <form onSubmit={handleSaveName} className="space-y-4">
            <h2 className="text-base font-semibold">Profile settings</h2>
            <div>
              <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1.5">
                Display name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={120}
                className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] text-sm focus:outline-none focus:border-[#10a37f]"
              />
            </div>
            {message && <p className="text-xs text-[#10a37f]">{message}</p>}
            <button
              type="submit"
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save changes</span>
            </button>
          </form>

          <div className="space-y-4">
            <h2 className="text-base font-semibold">Password & security</h2>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Send a password reset link to your registered email address if you signed up with email and password.
            </p>
            {resetSent ? (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Reset link sent to {profile.email}.</span>
              </p>
            ) : (
              <button
                type="button"
                onClick={handlePasswordReset}
                className="h-10 px-5 rounded-xl border border-neutral-300 dark:border-[#333333] hover:bg-neutral-100 dark:hover:bg-[#242424] text-sm font-medium cursor-pointer"
              >
                Send password reset email
              </button>
            )}
          </div>
        </section>

        {/* Notifications */}
        <section>
          <h2 className="text-base font-semibold mb-4 flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#10a37f]" />
            <span>Notifications</span>
          </h2>
          {loading ? (
            <div className="h-20 rounded-xl bg-neutral-100 dark:bg-[#212121] animate-pulse" />
          ) : notifications.length === 0 ? (
            <p className="text-sm text-neutral-500 py-5 border-y border-neutral-200 dark:border-[#262626]">
              No notifications yet.
            </p>
          ) : (
            <div className="divide-y divide-neutral-200 dark:divide-[#262626] border border-neutral-200 dark:border-[#2a2a2a] rounded-xl overflow-hidden">
              {notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 flex items-start justify-between gap-4 ${
                    !n.read ? 'bg-neutral-50 dark:bg-[#1f1f1f]' : ''
                  }`}
                >
                  <div>
                    <p className="text-sm font-medium">
                      {n.title}
                      {!n.read && (
                        <span className="ml-2 text-[11px] font-medium text-[#10a37f]">New</span>
                      )}
                    </p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{n.message}</p>
                    <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="text-xs text-[#10a37f] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Usage */}
        <section>
          <h2 className="text-base font-semibold mb-4">Recent AI usage</h2>
          {usageLogs.length === 0 ? (
            <p className="text-sm text-neutral-500 py-5 border-y border-neutral-200 dark:border-[#262626]">
              No AI requests logged yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Feature</th>
                    <th className="px-4 py-3 font-medium">Model</th>
                    <th className="px-4 py-3 font-medium text-right">Credits</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                  {usageLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-xs capitalize">{log.feature}</td>
                      <td className="px-4 py-3 text-xs font-mono text-neutral-500">{log.model}</td>
                      <td className="px-4 py-3 text-xs font-mono tabular-nums text-right">
                        {log.creditsUsed}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
