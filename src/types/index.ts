export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'suspended';
export type ProAccessType = 'none' | 'subscription' | 'temporary' | 'lifetime' | 'owner';
export type ChatMode = 'general' | 'code' | 'writing' | 'search' | 'image';
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export type CreditTxType =
  | 'usage'
  | 'subscription'
  | 'admin_grant'
  | 'admin_deduct'
  | 'special_access'
  | 'starter';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  credits: number;
  unlimitedCredits: boolean;
  proAccess: boolean;
  proAccessType: ProAccessType;
  proExpiresAt?: string;
  activePlanId: string;
  activePlanName: string;
  theme: 'dark' | 'light';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ModelOption {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  creditCost: number;
  enabled: boolean;
  tier: 'standard' | 'pro';
  supportsSearch: boolean;
  supportsVision: boolean;
}

export interface Conversation {
  id: string;
  userId: string;
  title: string;
  model: string;
  mode: ChatMode;
  messageCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroundingSource {
  url: string;
  title?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  model: string;
  attachmentName?: string;
  attachmentMimeType?: string;
  imageDataUrl?: string;
  creditsUsed: number;
  sourcesJson?: string;
  createdAt?: unknown;
}

export interface Plan {
  id: string;
  name: string;
  durationDays: number;
  pricePkr: number;
  credits: number;
  description: string;
  features: string; // newline-separated list for clean Firestore storage
  popular: boolean;
  active: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

export interface Subscription {
  id: string;
  userId: string;
  userEmail: string;
  planId: string;
  planName: string;
  pricePkr: number;
  creditsGranted: number;
  status: 'active' | 'expired' | 'cancelled';
  paymentRequestId?: string;
  startsAt: string;
  expiresAt: string;
  createdAt?: unknown;
}

export interface PaymentRequest {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  planId: string;
  planName: string;
  amountPkr: number;
  creditsToGrant: number;
  durationDays: number;
  transactionId: string;
  senderNumber?: string;
  hasProof: boolean;
  proofFileName?: string;
  status: PaymentStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentProof {
  id: string;
  userId: string;
  dataUrl: string;
  mimeType: string;
  createdAt?: unknown;
}

export interface CreditTransaction {
  id: string;
  userId: string;
  userEmail: string;
  type: CreditTxType;
  amount: number;
  balanceAfter: number;
  description: string;
  createdAt?: unknown;
}

export interface SpecialAccess {
  id: string;
  userId: string;
  userEmail: string;
  accessType: 'lifetime' | 'temporary' | 'owner';
  unlimitedCredits: boolean;
  customCredits: number;
  expiresAt?: string;
  note?: string;
  active: boolean;
  grantedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UsageLog {
  id: string;
  userId: string;
  userEmail: string;
  feature: 'chat' | 'code' | 'writing' | 'search' | 'image' | 'vision' | 'document' | 'transcribe' | 'tts';
  model: string;
  creditsUsed: number;
  createdAt?: unknown;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppConfig {
  id: string;
  modelsJson: string;
  easyPaisaName: string;
  easyPaisaNumber: string;
  starterCredits: number;
  updatedAt?: unknown;
}

export type ActiveView = 'chat' | 'plans' | 'profile' | 'admin';
