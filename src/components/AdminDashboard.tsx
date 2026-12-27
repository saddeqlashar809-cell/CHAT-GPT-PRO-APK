import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Gift,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  Shield,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import { formatDateShort, formatDateTime, formatPkr } from '../lib/constants';
import {
  adminAdjustCredits,
  adminApprovePayment,
  adminGrantSpecialAccess,
  adminListPaymentRequests,
  adminListSpecialAccess,
  adminListSubscriptions,
  adminListUsageLogs,
  adminListUsers,
  adminRejectPayment,
  adminRevokeSpecialAccess,
  adminSetUserStatus,
  fetchPaymentProof,
  saveAppConfig,
  savePlan,
  seedDefaultPlansIfAdmin,
} from '../lib/db';
import type {
  ModelOption,
  PaymentRequest,
  Plan,
  SpecialAccess,
  Subscription,
  UsageLog,
  UserProfile,
} from '../types';

interface AdminDashboardProps {
  profile: UserProfile;
  plans: Plan[];
  models: ModelOption[];
  easyPaisaName: string;
  easyPaisaNumber: string;
  starterCredits: number;
  onBack: () => void;
  onConfigSaved: () => Promise<void>;
}

type AdminTab = 'overview' | 'payments' | 'users' | 'special' | 'plans' | 'usage';

export function AdminDashboard({
  profile,
  plans,
  models,
  easyPaisaName,
  easyPaisaNumber,
  starterCredits,
  onBack,
  onConfigSaved,
}: AdminDashboardProps) {
  // Server-side Admin Access Code gate (token stored strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [gateLoading, setGateLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envConfigured, setEnvConfigured] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [passcodeSubmitting, setPasscodeSubmitting] = useState(false);
  const [setupNotice, setSetupNotice] = useState<string | null>(null);

  const [tab, setTab] = useState<AdminTab>('overview');
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [payments, setPayments] = useState<PaymentRequest[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [specialList, setSpecialList] = useState<SpecialAccess[]>([]);
  const [usageLogs, setUsageLogs] = useState<UsageLog[]>([]);

  // Search & filter state
  const [userSearch, setUserSearch] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({});
  const [proofUrl, setProofUrl] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Special Free Pro Access form state
  const [specialEmailQuery, setSpecialEmailQuery] = useState('');
  const [specialTarget, setSpecialTarget] = useState<UserProfile | null>(null);
  const [specialType, setSpecialType] = useState<'lifetime' | 'temporary'>('lifetime');
  const [specialUnlimited, setSpecialUnlimited] = useState(true);
  const [specialCredits, setSpecialCredits] = useState(5000);
  const [specialExpiry, setSpecialExpiry] = useState('');
  const [specialNote, setSpecialNote] = useState('');

  // Plan & Model editor state
  const [editablePlans, setEditablePlans] = useState<Plan[]>(plans);
  const [editableModels, setEditableModels] = useState<ModelOption[]>(models);
  const [epName, setEpName] = useState(easyPaisaName);
  const [epNumber, setEpNumber] = useState(easyPaisaNumber);
  const [defaultStarter, setDefaultStarter] = useState(starterCredits);

  useEffect(() => {
    setEditablePlans(plans);
  }, [plans]);
  useEffect(() => {
    setEditableModels(models);
  }, [models]);

  const checkAdminGate = async () => {
    setGateLoading(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/status', {
        headers: {
          Authorization: `Bearer ${idToken}`,
          ...(adminToken ? { 'X-Admin-Session': adminToken } : {}),
        },
      });
      const data = (await res.json()) as {
        needsSetup: boolean;
        envConfigured: boolean;
        unlocked: boolean;
      };
      setNeedsSetup(Boolean(data.needsSetup));
      setEnvConfigured(Boolean(data.envConfigured));
    } catch {
      setPasscodeError('Could not verify admin access status.');
    } finally {
      setGateLoading(false);
    }
  };

  useEffect(() => {
    checkAdminGate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAllAdminData = async () => {
    setLoadingData(true);
    setError(null);
    try {
      const [u, p, s, sp, lg] = await Promise.all([
        adminListUsers(),
        adminListPaymentRequests(),
        adminListSubscriptions(),
        adminListSpecialAccess(),
        adminListUsageLogs(),
      ]);
      setUsers(u);
      setPayments(p);
      setSubscriptions(s);
      setSpecialList(sp);
      setUsageLogs(lg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin records.');
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (adminToken) {
      loadAllAdminData();
    }
  }, [adminToken]);

  const handlePasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeError(null);
    setPasscodeSubmitting(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const endpoint = needsSetup ? '/api/admin/setup-code' : '/api/admin/verify-code';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ code: passcodeInput }),
      });
      const data = (await res.json()) as {
        adminSessionToken?: string;
        notice?: string;
        error?: string;
      };
      if (!res.ok || !data.adminSessionToken) {
        throw new Error(data.error || 'Access code verification failed.');
      }
      if (data.notice) setSetupNotice(data.notice);
      setAdminToken(data.adminSessionToken);
      setPasscodeInput('');
      setNeedsSetup(false);
    } catch (err) {
      setPasscodeError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setPasscodeSubmitting(false);
    }
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const metrics = useMemo(() => {
    const pendingPayments = payments.filter((p) => p.status === 'pending').length;
    const approvedPayments = payments.filter((p) => p.status === 'approved');
    const rejectedPayments = payments.filter((p) => p.status === 'rejected').length;
    const revenue = approvedPayments.reduce((sum, p) => sum + (p.amountPkr || 0), 0);
    const activeSubs = subscriptions.filter((s) => s.status === 'active').length;
    const activeSpecial = specialList.filter((s) => s.active).length;
    const totalCreditsUsed = usageLogs.reduce((sum, l) => sum + (l.creditsUsed || 0), 0);
    return {
      totalUsers: users.length,
      pendingPayments,
      approvedCount: approvedPayments.length,
      rejectedPayments,
      revenue,
      activeSubs,
      activeSpecial,
      totalCreditsUsed,
    };
  }, [users, payments, subscriptions, specialList, usageLogs]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.email.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredPayments = useMemo(() => {
    if (paymentFilter === 'all') return payments;
    return payments.filter((p) => p.status === paymentFilter);
  }, [payments, paymentFilter]);

  const handleApprove = async (req: PaymentRequest) => {
    setBusyId(req.id);
    try {
      await adminApprovePayment({
        request: req,
        adminEmail: profile.email,
        adminNote: adminNotes[req.id] || '',
      });
      notify(`Approved ${req.planName} for ${req.userEmail}`);
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (req: PaymentRequest) => {
    setBusyId(req.id);
    try {
      await adminRejectPayment({
        request: req,
        adminEmail: profile.email,
        adminNote: adminNotes[req.id] || '',
      });
      notify(`Rejected payment from ${req.userEmail}`);
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rejection failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenProof = async (requestId: string) => {
    try {
      const p = await fetchPaymentProof(requestId);
      if (p?.dataUrl) setProofUrl(p.dataUrl);
      else setError('No screenshot uploaded for this request.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load screenshot.');
    }
  };

  const handleAdjustCredits = async (target: UserProfile, delta: number) => {
    setBusyId(target.uid);
    try {
      await adminAdjustCredits({
        targetUser: target,
        delta,
        reason: delta >= 0 ? 'Admin credit top-up' : 'Admin credit deduction',
      });
      notify(`Updated credits for ${target.email} (${delta >= 0 ? '+' : ''}${delta})`);
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credit adjustment failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleSuspend = async (target: UserProfile) => {
    const nextStatus = target.status === 'active' ? 'suspended' : 'active';
    setBusyId(target.uid);
    try {
      await adminSetUserStatus(target.uid, nextStatus);
      notify(`${target.email} is now ${nextStatus}`);
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleLookupSpecialUser = () => {
    const q = specialEmailQuery.trim().toLowerCase();
    const match = users.find((u) => u.email.toLowerCase() === q) ||
      users.find((u) => u.email.toLowerCase().includes(q));
    if (!match) {
      setError(`No registered user found matching "${specialEmailQuery}". Make sure the user has signed in at least once.`);
      setSpecialTarget(null);
      return;
    }
    setError(null);
    setSpecialTarget(match);
  };

  const handleGrantSpecial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!specialTarget) return;
    if (specialType === 'temporary' && !specialExpiry) {
      setError('Please select an expiry date for temporary free Pro access.');
      return;
    }
    setBusyId(specialTarget.uid);
    try {
      await adminGrantSpecialAccess({
        targetUser: specialTarget,
        accessType: specialType,
        unlimitedCredits: specialUnlimited,
        customCredits: specialCredits,
        expiresAt: specialType === 'temporary' ? new Date(specialExpiry).toISOString() : undefined,
        note: specialNote,
        grantedBy: profile.email,
      });
      notify(`Granted ${specialType} free Pro access to ${specialTarget.email}`);
      setSpecialTarget(null);
      setSpecialEmailQuery('');
      setSpecialNote('');
      setSpecialExpiry('');
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to grant special access.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRevokeSpecial = async (item: SpecialAccess) => {
    setBusyId(item.id);
    try {
      await adminRevokeSpecialAccess(item);
      notify(`Revoked special Pro access for ${item.userEmail}`);
      await loadAllAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to revoke access.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePlansAndConfig = async () => {
    setBusyId('config');
    setError(null);
    try {
      for (const p of editablePlans) {
        await savePlan({
          id: p.id,
          name: p.name,
          durationDays: Number(p.durationDays),
          pricePkr: Number(p.pricePkr),
          credits: Number(p.credits),
          description: p.description,
          features: p.features,
          popular: p.popular,
          active: p.active,
          sortOrder: p.sortOrder,
        });
      }
      await saveAppConfig({
        models: editableModels,
        easyPaisaName: epName,
        easyPaisaNumber: epNumber,
        starterCredits: Number(defaultStarter),
      });
      await onConfigSaved();
      notify('Plans, pricing, EasyPaisa account, and AI models saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSeedPlans = async () => {
    setBusyId('seed');
    try {
      await seedDefaultPlansIfAdmin();
      await onConfigSaved();
      notify('Default subscription plans synced to Firestore.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sync default plans.');
    } finally {
      setBusyId(null);
    }
  };

  // Non-admin guard
  if (profile.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3] p-6">
        <div className="max-w-md w-full border border-neutral-200 dark:border-[#2f2f2f] rounded-2xl p-6 text-center">
          <Shield className="w-8 h-8 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-semibold mb-1">Admin access required</h1>
          <p className="text-sm text-neutral-500 mb-5">
            This dashboard is restricted to authorized administrators.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="px-5 py-2 rounded-xl bg-[#10a37f] text-white text-sm font-medium cursor-pointer"
          >
            Back to chat
          </button>
        </div>
      </div>
    );
  }

  // Server-side Admin Access Code Gate
  if (!adminToken) {
    return (
      <div className="min-h-screen flex flex-col bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3]">
        <header className="h-14 px-6 border-b border-neutral-200 dark:border-[#242424] flex items-center">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to chat</span>
          </button>
        </header>

        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-neutral-200 dark:border-[#2f2f2f] bg-neutral-50 dark:bg-[#212121] p-7">
            <div className="w-11 h-11 rounded-xl bg-[#10a37f]/15 text-[#10a37f] flex items-center justify-center mb-4">
              <KeyRound className="w-5 h-5" />
            </div>
            {gateLoading ? (
              <div className="flex items-center gap-2 text-sm text-neutral-500 py-6">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Checking server verification status...</span>
              </div>
            ) : (
              <>
                <h1 className="text-xl font-semibold mb-1.5">
                  {needsSetup ? 'Set your initial admin access code' : 'Enter admin access code'}
                </h1>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed mb-5">
                  {needsSetup
                    ? 'No ADMIN_ACCESS_CODE environment secret is set yet. Claim a strong passcode (6+ characters) for this session, and also add ADMIN_ACCESS_CODE in Settings > Secrets so it persists across deployments.'
                    : envConfigured
                      ? 'Verified against your server-side ADMIN_ACCESS_CODE environment secret.'
                      : 'Enter the admin access code claimed for this server session.'}
                </p>

                {passcodeError && (
                  <div className="mb-4 p-3 rounded-xl border border-red-300/70 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{passcodeError}</span>
                  </div>
                )}

                <form onSubmit={handlePasscodeSubmit} className="space-y-4">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder={needsSetup ? 'Create passcode (min 6 chars)' : 'Enter admin access code'}
                    className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#363636] bg-white dark:bg-[#171717] text-sm focus:outline-none focus:border-[#10a37f]"
                  />
                  <button
                    type="submit"
                    disabled={passcodeSubmitting}
                    className="w-full h-11 rounded-xl bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {passcodeSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{needsSetup ? 'Claim code & unlock dashboard' : 'Unlock dashboard'}</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3]">
      {/* Top Bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-neutral-200 dark:border-[#242424] flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to chat</span>
          </button>
          <span className="text-neutral-300 dark:text-[#333]">/</span>
          <span className="text-sm font-semibold truncate">Admin Dashboard</span>
        </div>

        <button
          type="button"
          onClick={loadAllAdminData}
          disabled={loadingData}
          className="h-9 px-3 rounded-lg border border-neutral-200 dark:border-[#2f2f2f] text-xs font-medium flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-[#242424] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {setupNotice && (
          <div className="p-3 rounded-xl border border-amber-300/70 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs">
            {setupNotice}
          </div>
        )}

        {toast && (
          <div className="p-3 rounded-xl border border-emerald-300/70 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl border border-red-300/70 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Interactive Tab Bar */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-[#212121] border border-neutral-200 dark:border-[#2a2a2a] overflow-x-auto w-fit max-w-full">
          {([
            ['overview', 'Overview'],
            ['payments', `Payments (${metrics.pendingPayments})`],
            ['users', `Users (${metrics.totalUsers})`],
            ['special', 'Special Free Pro'],
            ['plans', 'Plans & Models'],
            ['usage', 'Usage Logs'],
          ] as Array<[AdminTab, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === id
                  ? 'bg-white dark:bg-[#303030] text-neutral-900 dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* --- TAB: OVERVIEW --- */}
        {tab === 'overview' && (
          <div className="space-y-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: 'Total users', value: metrics.totalUsers.toLocaleString() },
                { label: 'Active subscriptions', value: metrics.activeSubs.toLocaleString() },
                { label: 'Pending payments', value: metrics.pendingPayments.toLocaleString() },
                { label: 'Approved revenue', value: formatPkr(metrics.revenue) },
                { label: 'Approved payments', value: metrics.approvedCount.toLocaleString() },
                { label: 'Rejected payments', value: metrics.rejectedPayments.toLocaleString() },
                { label: 'Special free Pro users', value: metrics.activeSpecial.toLocaleString() },
                { label: 'Credits consumed', value: metrics.totalCreditsUsed.toLocaleString() },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="p-5 rounded-xl border border-neutral-200 dark:border-[#2a2a2a] bg-neutral-50/60 dark:bg-[#1e1e1e]"
                >
                  <p className="text-xs text-neutral-500 mb-2">{stat.label}</p>
                  <p className="text-2xl font-semibold font-mono tabular-nums">{stat.value}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-neutral-200 dark:border-[#2a2a2a] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold">Owner Lifetime Free Pro Status</h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  {profile.email} has permanent owner lifetime free Pro access and unlimited credits.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab('special')}
                className="px-4 py-2 rounded-lg bg-[#10a37f] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                Manage special access
              </button>
            </div>
          </div>
        )}

        {/* --- TAB: PAYMENTS --- */}
        {tab === 'payments' && (
          <div className="space-y-4">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-neutral-100 dark:bg-[#212121] w-fit">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setPaymentFilter(st)}
                  className={`px-3 py-1 rounded-md text-xs font-medium capitalize cursor-pointer ${
                    paymentFilter === st
                      ? 'bg-white dark:bg-[#303030] text-neutral-900 dark:text-white shadow-sm'
                      : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            {filteredPayments.length === 0 ? (
              <p className="text-sm text-neutral-500 py-8 text-center border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
                No {paymentFilter === 'all' ? '' : paymentFilter} payment requests found.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredPayments.map((req) => (
                  <div
                    key={req.id}
                    className="p-5 rounded-xl border border-neutral-200 dark:border-[#2a2a2a] bg-neutral-50/40 dark:bg-[#1e1e1e] flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{req.planName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-[#10a37f]">
                          {formatPkr(req.amountPkr)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize text-xs text-neutral-500">{req.status}</span>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400">
                        {req.userName} ({req.userEmail}) · TXN: <span className="font-mono">{req.transactionId}</span>
                        {req.senderNumber ? ` · From: ${req.senderNumber}` : ''}
                      </p>
                      <p className="text-[11px] text-neutral-500 tabular-nums">
                        Submitted {formatDateTime(req.createdAt)} · Grants {req.creditsToGrant.toLocaleString()} credits / {req.durationDays} days
                      </p>
                      {req.adminNote && (
                        <p className="text-xs text-neutral-500 italic">Note: {req.adminNote}</p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenProof(req.id)}
                        className="h-9 px-3 rounded-lg border border-neutral-300 dark:border-[#363636] text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-[#2a2a2a] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Screenshot</span>
                      </button>

                      {req.status === 'pending' && (
                        <>
                          <input
                            type="text"
                            placeholder="Note (optional)"
                            value={adminNotes[req.id] || ''}
                            onChange={(e) =>
                              setAdminNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="h-9 px-3 rounded-lg border border-neutral-300 dark:border-[#363636] bg-white dark:bg-[#171717] text-xs w-44 focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleApprove(req)}
                            className="h-9 px-3.5 rounded-lg bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Approve</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleReject(req)}
                            className="h-9 px-3.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Reject</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* --- TAB: USERS & CREDITS --- */}
        {tab === 'users' && (
          <div className="space-y-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search users by email or name..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-neutral-300 dark:border-[#333333] bg-white dark:bg-[#212121] text-sm focus:outline-none focus:border-[#10a37f]"
              />
            </div>

            <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                  <tr>
                    <th className="px-4 py-3 font-medium">User</th>
                    <th className="px-4 py-3 font-medium">Plan / Access</th>
                    <th className="px-4 py-3 font-medium text-right">Credits</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                  {filteredUsers.map((u) => (
                    <tr key={u.uid}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-xs">{u.displayName}</p>
                        <p className="text-[11px] text-neutral-500">{u.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span>{u.activePlanName}</span>
                        {u.proExpiresAt && u.proAccessType !== 'lifetime' && u.proAccessType !== 'owner' && (
                          <p className="text-[11px] text-neutral-500 tabular-nums">
                            Exp {formatDateShort(u.proExpiresAt)}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-right">
                        {u.unlimitedCredits ? 'Unlimited' : u.credits.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs capitalize">
                        <span
                          className={
                            u.status === 'suspended'
                              ? 'text-red-500 font-medium'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }
                        >
                          {u.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === u.uid}
                            onClick={() => handleAdjustCredits(u, 100)}
                            className="px-2 py-1 rounded border border-neutral-300 dark:border-[#363636] text-[11px] font-mono hover:bg-neutral-100 dark:hover:bg-[#2a2a2a] cursor-pointer"
                          >
                            +100
                          </button>
                          <button
                            type="button"
                            disabled={busyId === u.uid}
                            onClick={() => handleAdjustCredits(u, -100)}
                            className="px-2 py-1 rounded border border-neutral-300 dark:border-[#363636] text-[11px] font-mono hover:bg-neutral-100 dark:hover:bg-[#2a2a2a] cursor-pointer"
                          >
                            -100
                          </button>
                          {u.role !== 'admin' && (
                            <button
                              type="button"
                              disabled={busyId === u.uid}
                              onClick={() => handleToggleSuspend(u)}
                              className="px-2.5 py-1 rounded border border-neutral-300 dark:border-[#363636] text-[11px] hover:bg-neutral-100 dark:hover:bg-[#2a2a2a] cursor-pointer"
                            >
                              {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* --- TAB: SPECIAL FREE PRO ACCESS --- */}
        {tab === 'special' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl border border-neutral-200 dark:border-[#2a2a2a] bg-neutral-50/70 dark:bg-[#1e1e1e] p-6 space-y-5">
              <div>
                <h2 className="text-base font-semibold flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#10a37f]" />
                  <span>Grant Free Pro Access</span>
                </h2>
                <p className="text-xs text-neutral-500 mt-1">
                  Search any registered user by email and grant complimentary lifetime or temporary Pro access with unlimited or custom credits.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="email"
                  value={specialEmailQuery}
                  onChange={(e) => setSpecialEmailQuery(e.target.value)}
                  placeholder="user@example.com"
                  className="flex-1 h-10 px-3 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm focus:outline-none focus:border-[#10a37f]"
                />
                <button
                  type="button"
                  onClick={handleLookupSpecialUser}
                  className="h-10 px-4 rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-medium cursor-pointer"
                >
                  Find
                </button>
              </div>

              {specialTarget && (
                <form onSubmit={handleGrantSpecial} className="space-y-4 pt-3 border-t border-neutral-200 dark:border-[#2f2f2f]">
                  <div className="text-xs">
                    <p className="font-semibold text-sm">{specialTarget.displayName}</p>
                    <p className="text-neutral-500">{specialTarget.email}</p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1.5">Access duration</label>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-neutral-200/70 dark:bg-[#171717]">
                      {(['lifetime', 'temporary'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSpecialType(t)}
                          className={`py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${
                            specialType === t
                              ? 'bg-white dark:bg-[#2c2c2c] shadow-sm'
                              : 'text-neutral-500'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  {specialType === 'temporary' && (
                    <div>
                      <label className="block text-xs font-medium mb-1.5">Expiry date</label>
                      <input
                        type="date"
                        required
                        value={specialExpiry}
                        onChange={(e) => setSpecialExpiry(e.target.value)}
                        className="w-full h-10 px-3 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm"
                      />
                    </div>
                  )}

                  <label className="flex items-center gap-2.5 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={specialUnlimited}
                      onChange={(e) => setSpecialUnlimited(e.target.checked)}
                      className="rounded accent-[#10a37f]"
                    />
                    <span>Assign unlimited credits</span>
                  </label>

                  {!specialUnlimited && (
                    <div>
                      <label className="block text-xs font-medium mb-1.5">Custom credit balance</label>
                      <input
                        type="number"
                        min={0}
                        value={specialCredits}
                        onChange={(e) => setSpecialCredits(Number(e.target.value))}
                        className="w-full h-10 px-3 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm font-mono tabular-nums"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium mb-1.5">Internal note (optional)</label>
                    <input
                      type="text"
                      maxLength={400}
                      value={specialNote}
                      onChange={(e) => setSpecialNote(e.target.value)}
                      placeholder="e.g. Partner, beta tester, family"
                      className="w-full h-10 px-3 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busyId === specialTarget.uid}
                    className="w-full h-10 rounded-xl bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-sm font-medium cursor-pointer"
                  >
                    Grant free Pro access
                  </button>
                </form>
              )}
            </div>

            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Users className="w-4 h-4 text-[#10a37f]" />
                <span>Authorized Free Pro Users ({specialList.filter((s) => s.active).length})</span>
              </h2>
              {specialList.length === 0 ? (
                <p className="text-sm text-neutral-500 py-8 text-center border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
                  No users have been granted special free Pro access yet.
                </p>
              ) : (
                <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                      <tr>
                        <th className="px-4 py-3 font-medium">Email</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium">Credits</th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                      {specialList.map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3">
                            <p className="text-xs font-medium">{item.userEmail}</p>
                            {item.note && <p className="text-[11px] text-neutral-500">{item.note}</p>}
                          </td>
                          <td className="px-4 py-3 text-xs capitalize">
                            {item.accessType}
                            {item.expiresAt && (
                              <p className="text-[11px] text-neutral-500 tabular-nums">
                                Until {formatDateShort(item.expiresAt)}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-mono tabular-nums">
                            {item.unlimitedCredits ? 'Unlimited' : item.customCredits.toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <span className={item.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-neutral-500'}>
                              {item.active ? 'Active' : 'Revoked'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {item.active && item.accessType !== 'owner' && (
                              <button
                                type="button"
                                disabled={busyId === item.id}
                                onClick={() => handleRevokeSpecial(item)}
                                className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* --- TAB: PLANS & MODELS --- */}
        {tab === 'plans' && (
          <div className="space-y-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Subscription pricing & EasyPaisa settings</h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSeedPlans}
                  disabled={busyId === 'seed'}
                  className="h-9 px-3.5 rounded-lg border border-neutral-300 dark:border-[#363636] text-xs font-medium cursor-pointer"
                >
                  Sync defaults
                </button>
                <button
                  type="button"
                  onClick={handleSavePlansAndConfig}
                  disabled={busyId === 'config'}
                  className="h-9 px-4 rounded-lg bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  {busyId === 'config' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save all changes</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5 rounded-xl border border-neutral-200 dark:border-[#2a2a2a]">
              <div>
                <label className="block text-xs text-neutral-500 mb-1">EasyPaisa account name</label>
                <input
                  type="text"
                  value={epName}
                  onChange={(e) => setEpName(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 mb-1">EasyPaisa number</label>
                <input
                  type="text"
                  value={epNumber}
                  onChange={(e) => setEpNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-500 mb-1">Starter credits (new signups)</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={defaultStarter}
                  onChange={(e) => setDefaultStarter(Number(e.target.value))}
                  className="w-full h-10 px-3 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Plan</th>
                    <th className="px-4 py-3 font-medium">Price (PKR)</th>
                    <th className="px-4 py-3 font-medium">Credits</th>
                    <th className="px-4 py-3 font-medium">Days</th>
                    <th className="px-4 py-3 font-medium">Active</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                  {editablePlans.map((p, idx) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-medium text-xs">{p.name}</td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          value={p.pricePkr}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...p, pricePkr: Number(e.target.value) };
                            setEditablePlans(next);
                          }}
                          className="w-28 h-9 px-2.5 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-xs font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          value={p.credits}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...p, credits: Number(e.target.value) };
                            setEditablePlans(next);
                          }}
                          className="w-28 h-9 px-2.5 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-xs font-mono tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs">{p.durationDays}</td>
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={p.active}
                          onChange={(e) => {
                            const next = [...editablePlans];
                            next[idx] = { ...p, active: e.target.checked };
                            setEditablePlans(next);
                          }}
                          className="accent-[#10a37f]"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-base font-semibold mb-3">AI model availability</h3>
              <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
                <table className="w-full text-sm text-left">
                  <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                    <tr>
                      <th className="px-4 py-3 font-medium">Model</th>
                      <th className="px-4 py-3 font-medium">Tier</th>
                      <th className="px-4 py-3 font-medium">Credit cost</th>
                      <th className="px-4 py-3 font-medium">Enabled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                    {editableModels.map((m, idx) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3">
                          <p className="text-xs font-medium">{m.label}</p>
                          <p className="text-[11px] font-mono text-neutral-500">{m.id}</p>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize">{m.tier}</td>
                        <td className="px-4 py-3">
                          <input
                            type="number"
                            min={0}
                            value={m.creditCost}
                            onChange={(e) => {
                              const next = [...editableModels];
                              next[idx] = { ...m, creditCost: Number(e.target.value) };
                              setEditableModels(next);
                            }}
                            className="w-20 h-9 px-2.5 rounded-lg border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-xs font-mono tabular-nums"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={m.enabled}
                            onChange={(e) => {
                              const next = [...editableModels];
                              next[idx] = { ...m, enabled: e.target.checked };
                              setEditableModels(next);
                            }}
                            className="accent-[#10a37f]"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* --- TAB: USAGE LOGS --- */}
        {tab === 'usage' && (
          <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
            <table className="w-full text-sm text-left">
              <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                <tr>
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Feature</th>
                  <th className="px-4 py-3 font-medium">Model</th>
                  <th className="px-4 py-3 font-medium text-right">Credits</th>
                  <th className="px-4 py-3 font-medium">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                {usageLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-3 text-xs">{log.userEmail}</td>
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
      </div>

      {/* Private Screenshot Viewer Modal */}
      {proofUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setProofUrl(null)}
        >
          <div
            className="max-w-2xl w-full bg-white dark:bg-[#212121] rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium">Uploaded EasyPaisa receipt</span>
              <button
                type="button"
                onClick={() => setProofUrl(null)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={proofUrl}
              alt="Payment proof screenshot"
              className="w-full max-h-[75vh] object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
