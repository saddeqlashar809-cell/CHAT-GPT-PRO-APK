import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Loader2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  compressImageToDataUrl,
  formatDateShort,
  formatDateTime,
  formatPkr,
  hasActiveProAccess,
} from '../lib/constants';
import {
  fetchPaymentProof,
  listUserCreditTransactions,
  listUserPaymentRequests,
  submitPaymentRequest,
} from '../lib/db';
import type { CreditTransaction, PaymentRequest, Plan, UserProfile } from '../types';

interface PlansAndBillingProps {
  profile: UserProfile;
  plans: Plan[];
  easyPaisaName: string;
  easyPaisaNumber: string;
  onBack: () => void;
}

export function PlansAndBilling({
  profile,
  plans,
  easyPaisaName,
  easyPaisaNumber,
  onBack,
}: PlansAndBillingProps) {
  const activePlans = plans.filter((p) => p.active);
  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [transactionId, setTransactionId] = useState('');
  const [senderNumber, setSenderNumber] = useState('');
  const [proofDataUrl, setProofDataUrl] = useState('');
  const [proofMimeType, setProofMimeType] = useState('image/jpeg');
  const [proofFileName, setProofFileName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [copiedNumber, setCopiedNumber] = useState(false);

  const [requests, setRequests] = useState<PaymentRequest[]>([]);
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [viewingProofUrl, setViewingProofUrl] = useState<string | null>(null);

  const isPro = hasActiveProAccess(profile);

  const loadHistory = async () => {
    setLoadingHistory(true);
    try {
      const [reqs, txs] = await Promise.all([
        listUserPaymentRequests(profile.uid),
        listUserCreditTransactions(profile.uid),
      ]);
      setRequests(reqs);
      setTransactions(txs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load billing history.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.uid]);

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(easyPaisaNumber);
      setCopiedNumber(true);
      setTimeout(() => setCopiedNumber(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleScreenshotUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    if (!file.type.startsWith('image/')) {
      setError('Please upload a valid image screenshot (JPG, PNG, or WebP).');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1024, 0.72);
      if (compressed.dataUrl.length > 680000) {
        const smaller = await compressImageToDataUrl(file, 768, 0.58);
        setProofDataUrl(smaller.dataUrl);
        setProofMimeType(smaller.mimeType);
      } else {
        setProofDataUrl(compressed.dataUrl);
        setProofMimeType(compressed.mimeType);
      }
      setProofFileName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process screenshot.');
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    setError(null);
    setSuccess(null);

    if (transactionId.trim().length < 3) {
      setError('Please enter the EasyPaisa Transaction ID (TID).');
      return;
    }
    if (!proofDataUrl) {
      setError('Please upload a screenshot of your EasyPaisa payment confirmation.');
      return;
    }

    setSubmitting(true);
    try {
      await submitPaymentRequest({
        profile,
        plan: selectedPlan,
        transactionId: transactionId.trim(),
        senderNumber: senderNumber.trim(),
        proofDataUrl,
        proofMimeType,
        proofFileName: proofFileName || 'easypaisa-proof.jpg',
      });
      setSuccess(
        `Payment request submitted for ${selectedPlan.name}. Status is Pending — your subscription and credits will activate only after admin verification.`
      );
      setTransactionId('');
      setSenderNumber('');
      setProofDataUrl('');
      setProofFileName('');
      setSelectedPlan(null);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit payment request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleViewProof = async (reqId: string) => {
    try {
      const proof = await fetchPaymentProof(reqId);
      if (proof?.dataUrl) {
        setViewingProofUrl(proof.dataUrl);
      } else {
        setError('Screenshot not found.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open screenshot.');
    }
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
        <div className="text-xs font-mono tabular-nums text-neutral-500">
          {profile.unlimitedCredits
            ? 'Unlimited credits · Pro active'
            : `${profile.credits.toLocaleString()} credits · ${profile.activePlanName}`}
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Heading & Current Access Summary */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-neutral-200 dark:border-[#262626]">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-balance mb-2">
              Plans & EasyPaisa Billing
            </h1>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-xl">
              Choose a plan and pay securely via EasyPaisa. Every payment screenshot is manually verified by an administrator before activating Pro access and credits.
            </p>
          </div>
          <div className="text-sm space-y-1 md:text-right shrink-0">
            <p className="text-xs text-neutral-500">Current plan</p>
            <p className="font-semibold text-base">
              {profile.activePlanName}
              {isPro ? ' (Active)' : ''}
            </p>
            {profile.proExpiresAt && profile.proAccessType === 'subscription' && (
              <p className="text-xs text-neutral-500 tabular-nums">
                Expires {formatDateShort(profile.proExpiresAt)}
              </p>
            )}
          </div>
        </section>

        {error && (
          <div className="p-3.5 rounded-xl border border-red-300/70 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-sm flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3.5 rounded-xl border border-emerald-300/70 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-sm flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{success}</span>
          </div>
        )}

        {/* Subscription Plans Grid */}
        <section>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {activePlans.map((plan) => {
              const featureLines = plan.features
                .split('\n')
                .map((f) => f.trim())
                .filter(Boolean);
              const isSelected = selectedPlan?.id === plan.id;

              return (
                <div
                  key={plan.id}
                  className={`flex flex-col rounded-2xl border p-6 transition-colors ${
                    isSelected || plan.popular
                      ? 'border-[#10a37f] bg-neutral-50/70 dark:bg-[#1e1e1e]'
                      : 'border-neutral-200 dark:border-[#2a2a2a] bg-white dark:bg-[#1b1b1b]'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 mb-1">
                    <h2 className="text-lg font-semibold">{plan.name}</h2>
                    {plan.popular && (
                      <span className="text-xs font-medium text-[#10a37f]">Most popular</span>
                    )}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mb-4 leading-relaxed">
                    {plan.description}
                  </p>

                  <div className="mb-5">
                    <span className="text-3xl font-semibold font-mono tabular-nums tracking-tight">
                      {formatPkr(plan.pricePkr)}
                    </span>
                    <span className="text-xs text-neutral-500 ml-2 tabular-nums">
                      / {plan.durationDays} days
                    </span>
                  </div>

                  <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300 mb-6 flex-1">
                    {featureLines.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-[#10a37f] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlan(plan);
                      setError(null);
                      setSuccess(null);
                      setTimeout(() => {
                        document.getElementById('easypaisa-checkout')?.scrollIntoView({ behavior: 'smooth' });
                      }, 50);
                    }}
                    className={`w-full h-10 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      isSelected || plan.popular
                        ? 'bg-[#10a37f] hover:bg-[#0d8f6f] text-white'
                        : 'border border-neutral-300 dark:border-[#363636] hover:bg-neutral-100 dark:hover:bg-[#262626] text-neutral-900 dark:text-white'
                    }`}
                  >
                    {isSelected ? 'Selected' : 'Select plan'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* EasyPaisa Payment Workflow */}
        {selectedPlan && (
          <section
            id="easypaisa-checkout"
            className="rounded-2xl border border-neutral-200 dark:border-[#2f2f2f] bg-neutral-50 dark:bg-[#212121] p-6 sm:p-8"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <h2 className="text-xl font-semibold mb-1">
                  Pay with EasyPaisa — {selectedPlan.name} ({formatPkr(selectedPlan.pricePkr)})
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400">
                  Send the exact amount to the EasyPaisa account below, then submit your Transaction ID and payment screenshot for admin verification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlan(null)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                aria-label="Close payment form"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              {/* Step 1: Payment Account Details */}
              <div className="space-y-4">
                <h3 className="text-sm font-semibold">1. Transfer payment</h3>
                <div className="rounded-xl border border-neutral-200 dark:border-[#303030] bg-white dark:bg-[#171717] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-neutral-500">Account Name</span>
                    <span className="text-sm font-semibold">{easyPaisaName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-neutral-500">EasyPaisa Number</span>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono font-semibold tabular-nums">
                        {easyPaisaNumber}
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyNumber}
                        className="text-xs text-[#10a37f] hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        {copiedNumber ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedNumber ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-neutral-500">Amount Due</span>
                    <span className="text-sm font-mono font-semibold tabular-nums text-[#10a37f]">
                      {formatPkr(selectedPlan.pricePkr)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-neutral-500">Credits Upon Approval</span>
                    <span className="text-sm font-mono tabular-nums">
                      {selectedPlan.credits.toLocaleString()} credits
                    </span>
                  </div>
                </div>

                <ol className="text-xs text-neutral-600 dark:text-neutral-400 space-y-2 list-decimal list-inside leading-relaxed">
                  <li>Open your EasyPaisa app and transfer {formatPkr(selectedPlan.pricePkr)}.</li>
                  <li>Copy the Transaction ID (TID) from the confirmation message.</li>
                  <li>Take a clear screenshot of the receipt and upload it on the right.</li>
                  <li>Status remains Pending until verified by the administrator.</li>
                </ol>
              </div>

              {/* Step 2: Verification Submission Form */}
              <form onSubmit={handleSubmitPayment} className="space-y-4">
                <h3 className="text-sm font-semibold">2. Submit verification details</h3>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    EasyPaisa Transaction ID (TID)
                  </label>
                  <input
                    type="text"
                    required
                    value={transactionId}
                    onChange={(e) => setTransactionId(e.target.value)}
                    placeholder="e.g. 28394012567"
                    maxLength={120}
                    className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm font-mono focus:outline-none focus:border-[#10a37f]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Sender Mobile Number (optional)
                  </label>
                  <input
                    type="text"
                    value={senderNumber}
                    onChange={(e) => setSenderNumber(e.target.value)}
                    placeholder="03XX-XXXXXXX"
                    maxLength={40}
                    className="w-full h-11 px-3.5 rounded-xl border border-neutral-300 dark:border-[#353535] bg-white dark:bg-[#171717] text-sm font-mono focus:outline-none focus:border-[#10a37f]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                    Payment Screenshot (private storage)
                  </label>
                  <label className="flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 dark:border-[#3a3a3a] bg-white dark:bg-[#171717] p-5 cursor-pointer hover:border-[#10a37f] transition-colors">
                    {proofDataUrl ? (
                      <div className="w-full flex items-center gap-3">
                        <img
                          src={proofDataUrl}
                          alt="Payment proof preview"
                          className="w-16 h-16 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{proofFileName}</p>
                          <p className="text-[11px] text-[#10a37f] mt-0.5">Ready to submit (click to change)</p>
                        </div>
                      </div>
                    ) : (
                      <div className="text-center">
                        <Upload className="w-5 h-5 text-neutral-400 mx-auto mb-2" />
                        <p className="text-xs font-medium">Upload EasyPaisa receipt image</p>
                        <p className="text-[11px] text-neutral-500 mt-0.5">JPG, PNG, or WebP · automatically compressed</p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleScreenshotUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 rounded-xl bg-[#10a37f] hover:bg-[#0d8f6f] text-white text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Submit for admin verification</span>
                </button>
              </form>
            </div>
          </section>
        )}

        {/* Payment Requests Table */}
        <section>
          <h2 className="text-lg font-semibold mb-4">Your payment submissions</h2>
          {loadingHistory ? (
            <div className="h-24 rounded-xl bg-neutral-100 dark:bg-[#212121] animate-pulse" />
          ) : requests.length === 0 ? (
            <p className="text-sm text-neutral-500 py-6 border-y border-neutral-200 dark:border-[#262626]">
              You have not submitted any EasyPaisa payments yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Plan</th>
                    <th className="px-4 py-3 font-medium">Transaction ID</th>
                    <th className="px-4 py-3 font-medium text-right">Amount</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Proof</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                  {requests.map((req) => (
                    <tr key={req.id} className="hover:bg-neutral-50 dark:hover:bg-[#1e1e1e]/60">
                      <td className="px-4 py-3 font-medium">{req.planName}</td>
                      <td className="px-4 py-3 font-mono text-xs">{req.transactionId}</td>
                      <td className="px-4 py-3 font-mono tabular-nums text-right">
                        {formatPkr(req.amountPkr)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            req.status === 'approved'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : req.status === 'rejected'
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {req.status === 'approved' ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : req.status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          <span className="capitalize">{req.status}</span>
                        </span>
                        {req.adminNote && (
                          <p className="text-[11px] text-neutral-500 mt-0.5 max-w-[220px] truncate">
                            {req.adminNote}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(req.createdAt)}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => handleViewProof(req.id)}
                          className="text-xs text-[#10a37f] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Credit Transactions Ledger */}
        <section>
          <h2 className="text-lg font-semibold mb-4">Credit history</h2>
          {transactions.length === 0 ? (
            <p className="text-sm text-neutral-500 py-6 border-y border-neutral-200 dark:border-[#262626]">
              No credit transactions recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 dark:border-[#2a2a2a] rounded-xl">
              <table className="w-full text-sm text-left">
                <thead className="bg-neutral-50 dark:bg-[#1e1e1e] text-xs text-neutral-500 border-b border-neutral-200 dark:border-[#2a2a2a]">
                  <tr>
                    <th className="px-4 py-3 font-medium">Description</th>
                    <th className="px-4 py-3 font-medium">Type</th>
                    <th className="px-4 py-3 font-medium text-right">Change</th>
                    <th className="px-4 py-3 font-medium text-right">Balance</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200 dark:divide-[#262626]">
                  {transactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="px-4 py-3 text-xs">{tx.description}</td>
                      <td className="px-4 py-3 text-xs text-neutral-500 capitalize">
                        {tx.type.replace('_', ' ')}
                      </td>
                      <td
                        className={`px-4 py-3 font-mono tabular-nums text-xs text-right ${
                          tx.amount >= 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-neutral-600 dark:text-neutral-400'
                        }`}
                      >
                        {tx.amount >= 0 ? `+${tx.amount.toLocaleString()}` : tx.amount.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-xs text-right">
                        {tx.balanceAfter.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-xs text-neutral-500 tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Private Proof Preview Modal */}
      {viewingProofUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setViewingProofUrl(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white dark:bg-[#212121] rounded-2xl p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm font-medium">Payment screenshot</span>
              <button
                type="button"
                onClick={() => setViewingProofUrl(null)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={viewingProofUrl}
              alt="Uploaded EasyPaisa payment screenshot"
              className="w-full max-h-[75vh] object-contain rounded-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
