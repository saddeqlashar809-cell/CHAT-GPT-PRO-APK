import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  increment,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_MODELS,
  DEFAULT_PLANS,
  EASYPAISA_DEFAULT,
  OWNER_EMAIL,
  STARTER_CREDITS,
  VALIDATION_LIMITS,
  generateSafeId,
} from './constants';
import type {
  AppConfig,
  ChatMessage,
  ChatMode,
  Conversation,
  CreditTransaction,
  ModelOption,
  NotificationItem,
  PaymentProof,
  PaymentRequest,
  Plan,
  SpecialAccess,
  Subscription,
  UsageLog,
  UserProfile,
} from '../types';

export function isOwnerEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === OWNER_EMAIL.toLowerCase());
}

// --- User Profile Bootstrap & Management ---
export async function ensureUserProfile(authUser: User): Promise<UserProfile> {
  const path = `users/${authUser.uid}`;
  try {
    const userRef = doc(db, 'users', authUser.uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const existing = snap.data() as UserProfile;
      // Check if temporary Pro access has expired (read-time calculation; admin/owner never expire)
      return existing;
    }

    const owner = authUser.emailVerified && isOwnerEmail(authUser.email);
    const displayName = (authUser.displayName || authUser.email?.split('@')[0] || 'User').slice(
      0,
      VALIDATION_LIMITS.displayNameMax
    );

    const newProfile: UserProfile = {
      uid: authUser.uid,
      email: (authUser.email || '').slice(0, 254),
      displayName,
      ...(authUser.photoURL ? { photoURL: authUser.photoURL.slice(0, 1000) } : {}),
      role: owner ? 'admin' : 'user',
      status: 'active',
      credits: owner ? 999999 : STARTER_CREDITS,
      unlimitedCredits: owner,
      proAccess: owner,
      proAccessType: owner ? 'owner' : 'none',
      activePlanId: owner ? 'owner-lifetime' : 'free',
      activePlanName: owner ? 'Owner Lifetime Pro' : 'Free Starter',
      theme: 'dark',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, newProfile);

    // Record starter credit ledger entry for regular users
    if (!owner) {
      const txId = generateSafeId('tx');
      await setDoc(doc(db, 'credit_transactions', txId), {
        id: txId,
        userId: authUser.uid,
        userEmail: newProfile.email,
        type: 'starter',
        amount: STARTER_CREDITS,
        balanceAfter: STARTER_CREDITS,
        description: 'Welcome starter credits',
        createdAt: serverTimestamp(),
      });
    }

    return newProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<Pick<UserProfile, 'displayName' | 'theme'>>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof updates.displayName === 'string' && updates.displayName.trim().length > 0) {
      clean.displayName = updates.displayName.trim().slice(0, VALIDATION_LIMITS.displayNameMax);
    }
    if (updates.theme === 'dark' || updates.theme === 'light') {
      clean.theme = updates.theme;
    }
    await updateDoc(doc(db, 'users', uid), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Plans & App Config ---
export async function fetchPlans(): Promise<Plan[]> {
  try {
    const snap = await getDocs(query(collection(db, 'plans'), limit(20)));
    if (snap.empty) {
      return DEFAULT_PLANS.map((p) => ({ ...p }));
    }
    return (snap.docs.map((d) => d.data() as Plan)).sort((a, b) => a.sortOrder - b.sortOrder);
  } catch (error) {
    console.warn('Could not load plans from Firestore, using defaults.', error);
    return DEFAULT_PLANS.map((p) => ({ ...p }));
  }
}

export async function seedDefaultPlansIfAdmin(): Promise<void> {
  const batch = writeBatch(db);
  for (const plan of DEFAULT_PLANS) {
    batch.set(doc(db, 'plans', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function savePlan(plan: Omit<Plan, 'updatedAt'>): Promise<void> {
  const path = `plans/${plan.id}`;
  try {
    await setDoc(doc(db, 'plans', plan.id), {
      ...plan,
      name: plan.name.trim().slice(0, 100),
      description: plan.description.trim().slice(0, 300),
      features: plan.features.trim().slice(0, 2000),
      pricePkr: Math.max(0, Math.round(plan.pricePkr)),
      credits: Math.max(0, Math.round(plan.credits)),
      durationDays: Math.max(1, Math.round(plan.durationDays)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchAppConfig(): Promise<{
  models: ModelOption[];
  easyPaisaName: string;
  easyPaisaNumber: string;
  starterCredits: number;
}> {
  try {
    const snap = await getDoc(doc(db, 'app_config', 'settings'));
    if (!snap.exists()) {
      return {
        models: DEFAULT_MODELS,
        easyPaisaName: EASYPAISA_DEFAULT.accountName,
        easyPaisaNumber: EASYPAISA_DEFAULT.number,
        starterCredits: STARTER_CREDITS,
      };
    }
    const data = snap.data() as AppConfig;
    let parsedModels: ModelOption[] = DEFAULT_MODELS;
    try {
      const m = JSON.parse(data.modelsJson);
      if (Array.isArray(m) && m.length > 0) parsedModels = m;
    } catch {
      parsedModels = DEFAULT_MODELS;
    }
    return {
      models: parsedModels,
      easyPaisaName: data.easyPaisaName || EASYPAISA_DEFAULT.accountName,
      easyPaisaNumber: data.easyPaisaNumber || EASYPAISA_DEFAULT.number,
      starterCredits: typeof data.starterCredits === 'number' ? data.starterCredits : STARTER_CREDITS,
    };
  } catch {
    return {
      models: DEFAULT_MODELS,
      easyPaisaName: EASYPAISA_DEFAULT.accountName,
      easyPaisaNumber: EASYPAISA_DEFAULT.number,
      starterCredits: STARTER_CREDITS,
    };
  }
}

export async function saveAppConfig(config: {
  models: ModelOption[];
  easyPaisaName: string;
  easyPaisaNumber: string;
  starterCredits: number;
}): Promise<void> {
  const path = 'app_config/settings';
  try {
    await setDoc(doc(db, 'app_config', 'settings'), {
      id: 'settings',
      modelsJson: JSON.stringify(config.models).slice(0, 10000),
      easyPaisaName: config.easyPaisaName.trim().slice(0, 120),
      easyPaisaNumber: config.easyPaisaNumber.trim().slice(0, 40),
      starterCredits: Math.max(0, Math.round(config.starterCredits)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Conversations & Messages ---
export async function listConversations(userId: string): Promise<Conversation[]> {
  const path = 'conversations';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Conversation);
  } catch (error) {
    // Fallback without orderBy in case index is still building
    try {
      const qFallback = query(collection(db, path), where('userId', '==', userId), limit(60));
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => d.data() as Conversation);
    } catch {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
}

export async function createConversation(
  userId: string,
  title: string,
  model: string,
  mode: ChatMode
): Promise<Conversation> {
  const id = generateSafeId('conv');
  const path = `conversations/${id}`;
  try {
    const conv: Conversation = {
      id,
      userId,
      title: (title.trim() || 'New Chat').slice(0, VALIDATION_LIMITS.titleMax),
      model,
      mode,
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'conversations', id), conv);
    return conv;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateConversationMeta(
  id: string,
  updates: Partial<Pick<Conversation, 'title' | 'model' | 'mode' | 'messageCount'>>
): Promise<void> {
  const path = `conversations/${id}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) clean.title = updates.title.trim().slice(0, VALIDATION_LIMITS.titleMax) || 'New Chat';
    if (updates.model !== undefined) clean.model = updates.model;
    if (updates.mode !== undefined) clean.mode = updates.mode;
    if (updates.messageCount !== undefined) clean.messageCount = updates.messageCount;
    await updateDoc(doc(db, 'conversations', id), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteConversation(id: string): Promise<void> {
  const path = `conversations/${id}`;
  try {
    await deleteDoc(doc(db, 'conversations', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listMessages(conversationId: string, userId: string): Promise<ChatMessage[]> {
  const path = `conversations/${conversationId}/messages`;
  try {
    const q = query(
      collection(db, 'conversations', conversationId, 'messages'),
      where('userId', '==', userId),
      orderBy('createdAt', 'asc'),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ChatMessage);
  } catch (error) {
    try {
      const qFallback = query(
        collection(db, 'conversations', conversationId, 'messages'),
        where('userId', '==', userId),
        limit(120)
      );
      const snap = await getDocs(qFallback);
      return snap.docs.map((d) => d.data() as ChatMessage);
    } catch {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
}

export async function saveMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'>): Promise<ChatMessage> {
  const id = generateSafeId('msg');
  const path = `conversations/${msg.conversationId}/messages/${id}`;
  try {
    const payload: ChatMessage = {
      id,
      conversationId: msg.conversationId,
      userId: msg.userId,
      role: msg.role,
      content: msg.content.slice(0, VALIDATION_LIMITS.messageMax),
      model: msg.model.slice(0, 80),
      creditsUsed: Math.max(0, msg.creditsUsed),
      ...(msg.attachmentName ? { attachmentName: msg.attachmentName.slice(0, 255) } : {}),
      ...(msg.attachmentMimeType ? { attachmentMimeType: msg.attachmentMimeType.slice(0, 120) } : {}),
      ...(msg.imageDataUrl && msg.imageDataUrl.length <= VALIDATION_LIMITS.proofDataUrlMax
        ? { imageDataUrl: msg.imageDataUrl }
        : {}),
      ...(msg.sourcesJson ? { sourcesJson: msg.sourcesJson.slice(0, 20000) } : {}),
      createdAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'conversations', msg.conversationId, 'messages', id), payload);
    batch.update(doc(db, 'conversations', msg.conversationId), {
      messageCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function editUserMessageContent(
  conversationId: string,
  messageId: string,
  content: string
): Promise<void> {
  const path = `conversations/${conversationId}/messages/${messageId}`;
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      content: content.slice(0, VALIDATION_LIMITS.messageMax),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Credit Deduction & Usage Logging ---
export async function recordUsageAndDeductCredits(params: {
  profile: UserProfile;
  feature: UsageLog['feature'];
  model: string;
  cost: number;
  description: string;
}): Promise<number> {
  const { profile, feature, model, cost, description } = params;
  const effectiveCost = profile.unlimitedCredits ? 0 : Math.max(0, cost);
  const newBalance = profile.unlimitedCredits
    ? profile.credits
    : Math.max(0, profile.credits - effectiveCost);

  try {
    const batch = writeBatch(db);
    const logId = generateSafeId('use');
    batch.set(doc(db, 'usage_logs', logId), {
      id: logId,
      userId: profile.uid,
      userEmail: profile.email,
      feature,
      model: model.slice(0, 80),
      creditsUsed: effectiveCost,
      createdAt: serverTimestamp(),
    });

    if (effectiveCost > 0) {
      batch.update(doc(db, 'users', profile.uid), {
        credits: newBalance,
        updatedAt: serverTimestamp(),
      });
      const txId = generateSafeId('tx');
      batch.set(doc(db, 'credit_transactions', txId), {
        id: txId,
        userId: profile.uid,
        userEmail: profile.email,
        type: 'usage',
        amount: -effectiveCost,
        balanceAfter: newBalance,
        description: description.slice(0, 300),
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return newBalance;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${profile.uid}`);
  }
}

export async function listUserCreditTransactions(userId: string): Promise<CreditTransaction[]> {
  const path = 'credit_transactions';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CreditTransaction);
  } catch {
    const qFallback = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(qFallback);
    return snap.docs.map((d) => d.data() as CreditTransaction);
  }
}

export async function listUserUsageLogs(userId: string): Promise<UsageLog[]> {
  const path = 'usage_logs';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UsageLog);
  } catch {
    const qFallback = query(collection(db, path), where('userId', '==', userId), limit(50));
    const snap = await getDocs(qFallback);
    return snap.docs.map((d) => d.data() as UsageLog);
  }
}

// --- EasyPaisa Payment Workflow ---
export async function submitPaymentRequest(params: {
  profile: UserProfile;
  plan: Plan;
  transactionId: string;
  senderNumber: string;
  proofDataUrl: string;
  proofMimeType: string;
  proofFileName: string;
}): Promise<PaymentRequest> {
  const requestId = generateSafeId('pay');
  const path = `payment_requests/${requestId}`;
  try {
    const requestDoc: PaymentRequest = {
      id: requestId,
      userId: params.profile.uid,
      userEmail: params.profile.email,
      userName: params.profile.displayName.slice(0, 120),
      planId: params.plan.id,
      planName: params.plan.name,
      amountPkr: params.plan.pricePkr,
      creditsToGrant: params.plan.credits,
      durationDays: params.plan.durationDays,
      transactionId: params.transactionId.trim().slice(0, VALIDATION_LIMITS.txIdMax),
      senderNumber: params.senderNumber.trim().slice(0, 40),
      hasProof: true,
      proofFileName: params.proofFileName.slice(0, 200),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const proofDoc: PaymentProof = {
      id: requestId,
      userId: params.profile.uid,
      dataUrl: params.proofDataUrl,
      mimeType: params.proofMimeType.slice(0, 64),
      createdAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'payment_requests', requestId), requestDoc);
    batch.set(doc(db, 'payment_proofs', requestId), proofDoc);
    await batch.commit();
    return requestDoc;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listUserPaymentRequests(userId: string): Promise<PaymentRequest[]> {
  const path = 'payment_requests';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PaymentRequest);
  } catch {
    const qFallback = query(collection(db, path), where('userId', '==', userId), limit(30));
    const snap = await getDocs(qFallback);
    return snap.docs.map((d) => d.data() as PaymentRequest);
  }
}

export async function fetchPaymentProof(requestId: string): Promise<PaymentProof | null> {
  const path = `payment_proofs/${requestId}`;
  try {
    const snap = await getDoc(doc(db, 'payment_proofs', requestId));
    return snap.exists() ? (snap.data() as PaymentProof) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listUserNotifications(userId: string): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc'),
      limit(30)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch {
    const qFallback = query(collection(db, path), where('userId', '==', userId), limit(30));
    const snap = await getDocs(qFallback);
    return snap.docs.map((d) => d.data() as NotificationItem);
  }
}

export async function markNotificationRead(id: string): Promise<void> {
  const path = `notifications/${id}`;
  try {
    await updateDoc(doc(db, 'notifications', id), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Admin Operations ---
export async function adminListUsers(): Promise<UserProfile[]> {
  const path = 'users';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListPaymentRequests(): Promise<PaymentRequest[]> {
  const path = 'payment_requests';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as PaymentRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListSubscriptions(): Promise<Subscription[]> {
  const path = 'subscriptions';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as Subscription);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListSpecialAccess(): Promise<SpecialAccess[]> {
  const path = 'special_access';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as SpecialAccess);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminListUsageLogs(): Promise<UsageLog[]> {
  const path = 'usage_logs';
  try {
    const snap = await getDocs(query(collection(db, path), limit(200)));
    return snap.docs.map((d) => d.data() as UsageLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminApprovePayment(params: {
  request: PaymentRequest;
  adminEmail: string;
  adminNote: string;
}): Promise<void> {
  const { request, adminEmail, adminNote } = params;
  const path = `payment_requests/${request.id}`;
  try {
    const userRef = doc(db, 'users', request.userId);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) throw new Error('User profile not found.');
    const userData = userSnap.data() as UserProfile;

    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + request.durationDays * 86400_000);
    const newCredits = userData.credits + request.creditsToGrant;

    const subId = generateSafeId('sub');
    const txId = generateSafeId('tx');
    const notifId = generateSafeId('ntf');
    const nowIso = startsAt.toISOString();

    const batch = writeBatch(db);
    batch.update(doc(db, 'payment_requests', request.id), {
      status: 'approved',
      adminNote: (adminNote.trim() || 'Payment verified and subscription activated.').slice(0, VALIDATION_LIMITS.adminNoteMax),
      reviewedBy: adminEmail.slice(0, 254),
      reviewedAt: nowIso,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'subscriptions', subId), {
      id: subId,
      userId: request.userId,
      userEmail: request.userEmail,
      planId: request.planId,
      planName: request.planName,
      pricePkr: request.amountPkr,
      creditsGranted: request.creditsToGrant,
      status: 'active',
      paymentRequestId: request.id,
      startsAt: nowIso,
      expiresAt: expiresAt.toISOString(),
      createdAt: serverTimestamp(),
    });

    batch.update(userRef, {
      credits: newCredits,
      proAccess: true,
      proAccessType: userData.proAccessType === 'owner' ? 'owner' : userData.proAccessType === 'lifetime' ? 'lifetime' : 'subscription',
      proExpiresAt: expiresAt.toISOString(),
      activePlanId: request.planId,
      activePlanName: request.planName,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'credit_transactions', txId), {
      id: txId,
      userId: request.userId,
      userEmail: request.userEmail,
      type: 'subscription',
      amount: request.creditsToGrant,
      balanceAfter: newCredits,
      description: `${request.planName} plan approved (TXN: ${request.transactionId})`,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: request.userId,
      title: 'Payment approved',
      message: `Your ${request.planName} subscription (${request.creditsToGrant.toLocaleString()} credits) is now active.`,
      type: 'success',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminRejectPayment(params: {
  request: PaymentRequest;
  adminEmail: string;
  adminNote: string;
}): Promise<void> {
  const { request, adminEmail, adminNote } = params;
  const path = `payment_requests/${request.id}`;
  try {
    const notifId = generateSafeId('ntf');
    const cleanNote = (adminNote.trim() || 'Transaction could not be verified. Please recheck your transaction ID and screenshot.').slice(
      0,
      VALIDATION_LIMITS.adminNoteMax
    );
    const batch = writeBatch(db);
    batch.update(doc(db, 'payment_requests', request.id), {
      status: 'rejected',
      adminNote: cleanNote,
      reviewedBy: adminEmail.slice(0, 254),
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: request.userId,
      title: 'Payment rejected',
      message: `Your ${request.planName} payment (TXN: ${request.transactionId}) was rejected: ${cleanNote}`,
      type: 'error',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminAdjustCredits(params: {
  targetUser: UserProfile;
  delta: number;
  reason: string;
}): Promise<number> {
  const { targetUser, delta, reason } = params;
  const path = `users/${targetUser.uid}`;
  try {
    const newBalance = Math.max(0, Math.round(targetUser.credits + delta));
    const actualDelta = newBalance - targetUser.credits;
    const txId = generateSafeId('tx');
    const notifId = generateSafeId('ntf');
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      credits: newBalance,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'credit_transactions', txId), {
      id: txId,
      userId: targetUser.uid,
      userEmail: targetUser.email,
      type: actualDelta >= 0 ? 'admin_grant' : 'admin_deduct',
      amount: actualDelta,
      balanceAfter: newBalance,
      description: (reason.trim() || 'Admin credit adjustment').slice(0, 300),
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: targetUser.uid,
      title: actualDelta >= 0 ? 'Credits added' : 'Credits adjusted',
      message: `${actualDelta >= 0 ? '+' : ''}${actualDelta.toLocaleString()} credits: ${reason.trim() || 'Admin adjustment'}. Balance: ${newBalance.toLocaleString()}.`,
      type: actualDelta >= 0 ? 'success' : 'warning',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return newBalance;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminSetUserStatus(
  uid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const notifId = generateSafeId('ntf');
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: uid,
      title: status === 'suspended' ? 'Account suspended' : 'Account reactivated',
      message:
        status === 'suspended'
          ? 'Your account has been suspended by an administrator.'
          : 'Your account has been reactivated. You can resume using ChatGPT Pro PK.',
      type: status === 'suspended' ? 'error' : 'success',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adminGrantSpecialAccess(params: {
  targetUser: UserProfile;
  accessType: 'lifetime' | 'temporary';
  unlimitedCredits: boolean;
  customCredits: number;
  expiresAt?: string;
  note: string;
  grantedBy: string;
}): Promise<void> {
  const { targetUser, accessType, unlimitedCredits, customCredits, expiresAt, note, grantedBy } =
    params;
  const accessId = targetUser.uid; // One active special access doc per user
  const path = `special_access/${accessId}`;
  try {
    const txId = generateSafeId('tx');
    const notifId = generateSafeId('ntf');
    const nextCredits = unlimitedCredits
      ? Math.max(targetUser.credits, 999999)
      : Math.max(0, Math.round(customCredits));

    const batch = writeBatch(db);
    batch.set(doc(db, 'special_access', accessId), {
      id: accessId,
      userId: targetUser.uid,
      userEmail: targetUser.email,
      accessType,
      unlimitedCredits,
      customCredits: Math.max(0, Math.round(customCredits)),
      ...(expiresAt ? { expiresAt } : {}),
      note: note.trim().slice(0, VALIDATION_LIMITS.noteMax),
      active: true,
      grantedBy: grantedBy.slice(0, 254),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', targetUser.uid), {
      proAccess: true,
      proAccessType: accessType,
      unlimitedCredits,
      credits: nextCredits,
      ...(expiresAt && accessType === 'temporary' ? { proExpiresAt: expiresAt } : {}),
      activePlanId: accessType === 'lifetime' ? 'special-lifetime' : 'special-temp',
      activePlanName: accessType === 'lifetime' ? 'Special Lifetime Pro' : 'Special Free Pro',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'credit_transactions', txId), {
      id: txId,
      userId: targetUser.uid,
      userEmail: targetUser.email,
      type: 'special_access',
      amount: Math.max(0, nextCredits - targetUser.credits),
      balanceAfter: nextCredits,
      description: `Special ${accessType} free Pro access granted${unlimitedCredits ? ' (Unlimited credits)' : ''}`,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: targetUser.uid,
      title: 'Free Pro access granted',
      message:
        accessType === 'lifetime'
          ? 'An administrator has granted you Lifetime Free Pro access.'
          : `An administrator has granted you Free Pro access${expiresAt ? ` until ${new Date(expiresAt).toLocaleDateString('en-PK')}` : ''}.`,
      type: 'success',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function adminRevokeSpecialAccess(access: SpecialAccess): Promise<void> {
  const path = `special_access/${access.id}`;
  try {
    const notifId = generateSafeId('ntf');
    const batch = writeBatch(db);
    batch.update(doc(db, 'special_access', access.id), {
      active: false,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', access.userId), {
      proAccess: false,
      proAccessType: 'none',
      unlimitedCredits: false,
      activePlanId: 'free',
      activePlanName: 'Free Starter',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', notifId), {
      id: notifId,
      userId: access.userId,
      title: 'Special Pro access revoked',
      message: 'Your complimentary Pro access has been revoked by an administrator.',
      type: 'warning',
      read: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
