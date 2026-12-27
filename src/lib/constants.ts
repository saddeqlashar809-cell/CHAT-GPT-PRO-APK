import type { ModelOption, Plan } from '../types';

export const APP_NAME = 'ChatGPT Pro PK';
export const OWNER_EMAIL = 'saddeqlashar809@gmail.com';

export const EASYPAISA_DEFAULT = {
  accountName: 'Shafiq Ahmad',
  number: '03414229145',
};

export const STARTER_CREDITS = 50;

export const IMAGE_GEN_CREDIT_COST = 8;
export const SEARCH_EXTRA_COST = 1;
export const TTS_CREDIT_COST = 1;
export const TRANSCRIBE_CREDIT_COST = 1;

export const VALIDATION_LIMITS = {
  idPattern: /^[a-zA-Z0-9_-]+$/,
  displayNameMax: 120,
  titleMax: 200,
  messageMax: 100000,
  txIdMin: 3,
  txIdMax: 120,
  proofDataUrlMax: 700000,
  noteMax: 400,
  adminNoteMax: 500,
};

export const DEFAULT_MODELS: ModelOption[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium',
    shortLabel: 'Helium',
    description: 'Balanced speed and intelligence for everyday chat, coding, and files',
    creditCost: 1,
    enabled: true,
    tier: 'standard',
    supportsSearch: true,
    supportsVision: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini Flash Lite',
    shortLabel: 'Flash Lite',
    description: 'Ultra-fast responses for quick Q&A, summaries, and drafting',
    creditCost: 1,
    enabled: true,
    tier: 'standard',
    supportsSearch: true,
    supportsVision: true,
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    shortLabel: '4 Neon',
    description: 'Advanced reasoning for complex coding, math, and technical analysis',
    creditCost: 3,
    enabled: true,
    tier: 'pro',
    supportsSearch: true,
    supportsVision: true,
  },
  {
    id: 'gemini-4-carbon',
    label: 'Gemini 4 Carbon',
    shortLabel: '4 Carbon',
    description: 'Deep reasoning for architecture, debugging, and research synthesis',
    creditCost: 5,
    enabled: true,
    tier: 'pro',
    supportsSearch: true,
    supportsVision: true,
  },
];

export const DEFAULT_PLANS: Array<Omit<Plan, 'updatedAt'>> = [
  {
    id: 'plan-1w',
    name: '1 Week',
    durationDays: 7,
    pricePkr: 200,
    credits: 300,
    description: 'Flexible short-term access for exams, sprints, or quick projects.',
    features: [
      '300 AI credits included',
      'Coding & writing assistant modes',
      'Image & PDF document understanding',
      'Voice input & text-to-speech',
      'Full chat history sync',
    ].join('\n'),
    popular: false,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'plan-1m',
    name: '1 Month',
    durationDays: 30,
    pricePkr: 500,
    credits: 1000,
    description: 'Ideal for students, freelancers, and daily productivity workflows.',
    features: [
      '1,000 AI credits included',
      'Pro reasoning models unlocked',
      'Live web search with citations',
      'Image generation access',
      'Priority EasyPaisa verification',
    ].join('\n'),
    popular: true,
    active: true,
    sortOrder: 2,
  },
  {
    id: 'plan-3m',
    name: '3 Months',
    durationDays: 90,
    pricePkr: 1300,
    credits: 3200,
    description: 'Save Rs. 200 with uninterrupted quarterly access for builders.',
    features: [
      '3,200 AI credits included',
      'All Gemini Pro & Helium models',
      'Unlimited conversation history',
      'Image, PDF & voice suite',
      'Live web search grounding',
    ].join('\n'),
    popular: false,
    active: true,
    sortOrder: 3,
  },
  {
    id: 'plan-6m',
    name: '6 Months',
    durationDays: 180,
    pricePkr: 2500,
    credits: 7000,
    description: 'Designed for researchers, agencies, and heavy everyday usage.',
    features: [
      '7,000 AI credits included',
      'All Pro models & fast streaming',
      'High-volume document & image analysis',
      'Web search, image gen & voice TTS',
      'Dedicated admin support queue',
    ].join('\n'),
    popular: false,
    active: true,
    sortOrder: 4,
  },
  {
    id: 'plan-1y',
    name: '1 Year',
    durationDays: 365,
    pricePkr: 5000,
    credits: 16000,
    description: 'Best annual value — save Rs. 1,000 with massive yearly credit balance.',
    features: [
      '16,000 AI credits included',
      'Full year of Pro feature access',
      'Every coding, writing & research tool',
      'Priority access to new AI models',
      'Comprehensive usage ledger',
    ].join('\n'),
    popular: false,
    active: true,
    sortOrder: 5,
  },
];

export const PROMPT_STARTERS = [
  {
    title: 'Debug or build code',
    prompt: 'Write a clean TypeScript React hook for debounced search with abort controller support and explain how it prevents race conditions.',
    mode: 'code' as const,
  },
  {
    title: 'Draft a clear email',
    prompt: 'Write a polite, concise follow-up email to a freelance client after sending a project proposal three days ago.',
    mode: 'writing' as const,
  },
  {
    title: 'Search current updates',
    prompt: 'Summarize the latest key updates in web development and TypeScript ecosystems with cited sources.',
    mode: 'search' as const,
  },
  {
    title: 'Explain a complex topic',
    prompt: 'Explain how PostgreSQL Row Level Security works with a practical multi-tenant example.',
    mode: 'general' as const,
  },
];

export function formatPkr(amount: number): string {
  return `Rs. ${amount.toLocaleString('en-PK')}`;
}

export function formatDateShort(value: unknown): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  }
  if (!date) return '—';
  return date.toLocaleDateString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(value: unknown): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (typeof value === 'string') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  }
  if (!date) return '—';
  return date.toLocaleString('en-PK', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateSafeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Date.now().toString(36);
  return `${prefix}-${rand}`;
}

export function hasActiveProAccess(user: {
  role?: string;
  proAccess?: boolean;
  proAccessType?: string;
  proExpiresAt?: string;
}): boolean {
  if (user.role === 'admin' || user.proAccessType === 'owner' || user.proAccessType === 'lifetime') {
    return true;
  }
  if (!user.proAccess) return false;
  if (!user.proExpiresAt) return true;
  const expiry = new Date(user.proExpiresAt).getTime();
  return !Number.isNaN(expiry) && expiry > Date.now();
}

export async function compressImageToDataUrl(file: File, maxWidth = 1024, quality = 0.72): Promise<{ dataUrl: string; mimeType: string; base64: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not process image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ dataUrl, mimeType: 'image/jpeg', base64 });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
