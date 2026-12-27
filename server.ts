import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { getApps, initializeApp, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const OWNER_EMAIL = 'saddeqlashar809@gmail.com';
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize Firebase Admin ONLY for zero-IAM ID token verification
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

// Initialize Gemini API clients strictly on the server
const apiKey = process.env.GEMINI_API_KEY || '';
const ai = new GoogleGenAI({
  apiKey,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const audioAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Allowed models
const ALLOWED_CHAT_MODELS = new Set([
  'gemini-helium',
  'gemini-3.5-flash-lite',
  'gemini-4-neon',
  'gemini-4-carbon',
]);

// Ephemeral in-memory secret for signed admin unlock tokens (fallback when env var unset)
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// First-run fallback admin access code hash (only used when process.env.ADMIN_ACCESS_CODE is unset)
let claimedAdminHash: { salt: string; hash: string } | null = null;

function hashPasscode(passcode: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function safeCompareString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminSession(uid: string, email: string): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + 2 * 60 * 60 * 1000; // 2 hours
  const payload = Buffer.from(JSON.stringify({ uid, email, exp: expiresAt })).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyAdminSession(token: string, expectedUid: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', ADMIN_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  if (!safeCompareString(sig, expectedSig)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    return parsed.uid === expectedUid && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

interface AuthedRequest extends Request {
  user?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    req.user = {
      uid: decoded.uid,
      email: decoded.email || '',
      emailVerified: Boolean(decoded.email_verified),
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message:
        'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'The configured Gemini API key was rejected or lacks permission. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('quota') || lower.includes('429')) {
    return {
      status: 429,
      message:
        'API quota reached or this model requires a billing-enabled Gemini API key. Try switching to Gemini Helium or Gemini Flash Lite, or update your key in Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message: 'The selected AI model is currently unavailable. Please choose another model.',
    };
  }
  return {
    status: 500,
    message: raw.length > 260 ? `${raw.slice(0, 260)}...` : raw || 'AI request failed. Please try again.',
  };
}

function buildSystemInstruction(mode: string): string {
  const base =
    'You are ChatGPT Pro PK, a helpful, accurate, and thoughtful AI assistant. Do not claim to be the official OpenAI ChatGPT service. Use clear Markdown formatting with proper code fences and language identifiers when providing code.';
  switch (mode) {
    case 'code':
      return `${base} You are operating in Coding Assistant mode. Write clean, production-quality, well-explained code, catch edge cases, and suggest concise debugging or architecture steps.`;
    case 'writing':
      return `${base} You are operating in Writing Assistant mode. Craft crisp, natural, audience-aware prose, essays, emails, summaries, and edits with strong structure and clarity.`;
    case 'search':
      return `${base} You are operating with live Web Search grounding enabled. Synthesize current, verifiable facts accurately and cite sources clearly.`;
    default:
      return base;
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    adminCodeEnvConfigured: Boolean(process.env.ADMIN_ACCESS_CODE && process.env.ADMIN_ACCESS_CODE.trim().length > 0),
  });
});

// --- Admin Access Code Protection Routes ---
app.get('/api/admin/status', requireAuth, (req: AuthedRequest, res: Response) => {
  const envConfigured = Boolean(
    process.env.ADMIN_ACCESS_CODE && process.env.ADMIN_ACCESS_CODE.trim().length > 0
  );
  const isOwner =
    req.user?.emailVerified && req.user.email.toLowerCase() === OWNER_EMAIL.toLowerCase();
  const tokenHeader = req.headers['x-admin-session'];
  const unlocked =
    typeof tokenHeader === 'string' && req.user
      ? verifyAdminSession(tokenHeader, req.user.uid)
      : false;

  res.json({
    envConfigured,
    claimed: claimedAdminHash !== null,
    needsSetup: !envConfigured && claimedAdminHash === null,
    isOwner,
    unlocked,
  });
});

const AdminCodeSchema = z.object({
  code: z.string().trim().min(6, 'Access code must be at least 6 characters.').max(128),
});

app.post('/api/admin/setup-code', requireAuth, (req: AuthedRequest, res: Response) => {
  const envConfigured = Boolean(
    process.env.ADMIN_ACCESS_CODE && process.env.ADMIN_ACCESS_CODE.trim().length > 0
  );
  if (envConfigured) {
    res.status(409).json({
      error: 'ADMIN_ACCESS_CODE is already configured in environment secrets.',
    });
    return;
  }
  if (claimedAdminHash !== null) {
    res.status(409).json({
      error: 'An admin access code has already been claimed. Please sign in with it.',
    });
    return;
  }
  const isOwner =
    req.user?.emailVerified && req.user.email.toLowerCase() === OWNER_EMAIL.toLowerCase();
  if (!isOwner) {
    res.status(403).json({ error: 'Only the verified workspace owner can set the initial admin code.' });
    return;
  }
  const parsed = AdminCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid access code.' });
    return;
  }
  claimedAdminHash = hashPasscode(parsed.data.code);
  const session = signAdminSession(req.user!.uid, req.user!.email);
  res.json({
    ok: true,
    unlocked: true,
    adminSessionToken: session.token,
    expiresAt: session.expiresAt,
    notice:
      'Admin access code claimed for this server session. Set ADMIN_ACCESS_CODE in Settings > Secrets so it persists across restarts.',
  });
});

app.post('/api/admin/verify-code', requireAuth, (req: AuthedRequest, res: Response) => {
  const parsed = AdminCodeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter your admin access code.' });
    return;
  }

  const envCode = process.env.ADMIN_ACCESS_CODE?.trim();
  let valid = false;

  if (envCode && envCode.length > 0) {
    // Environment variable always takes precedence
    valid = safeCompareString(parsed.data.code, envCode);
  } else if (claimedAdminHash !== null) {
    const candidate = hashPasscode(parsed.data.code, claimedAdminHash.salt);
    valid = safeCompareString(candidate.hash, claimedAdminHash.hash);
  } else {
    res.status(412).json({
      error: 'No admin access code configured yet. Complete the initial setup form first.',
    });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Incorrect admin access code.' });
    return;
  }

  const session = signAdminSession(req.user!.uid, req.user!.email);
  res.json({
    ok: true,
    unlocked: true,
    adminSessionToken: session.token,
    expiresAt: session.expiresAt,
  });
});

// --- AI Streaming Chat Route (text + vision + PDF + web search grounding) ---
const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().max(100000),
  attachment: z
    .object({
      name: z.string().max(255),
      mimeType: z.string().max(120),
      base64: z.string().max(12_000_000),
    })
    .optional(),
});

const ChatRequestSchema = z.object({
  model: z.string().min(1).max(80).default('gemini-helium'),
  mode: z.enum(['general', 'code', 'writing', 'search']).default('general'),
  enableSearch: z.boolean().default(false),
  messages: z.array(ChatMessageSchema).min(1).max(60),
});

app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = ChatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat payload.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI responses.',
    });
    return;
  }

  const { model: requestedModel, mode, enableSearch, messages } = parsed.data;
  const model = ALLOWED_CHAT_MODELS.has(requestedModel) ? requestedModel : 'gemini-helium';

  // Convert messages into stateless Interactions API step array
  const inputSteps: Array<Record<string, unknown>> = [];
  for (const msg of messages) {
    if (msg.role === 'user') {
      const contentBlocks: Array<Record<string, unknown>> = [];
      if (msg.attachment && msg.attachment.base64) {
        const mime = msg.attachment.mimeType;
        if (mime.startsWith('image/')) {
          contentBlocks.push({
            type: 'image',
            mime_type: mime,
            data: msg.attachment.base64,
          });
        } else if (mime === 'application/pdf') {
          contentBlocks.push({
            type: 'document',
            mime_type: 'application/pdf',
            data: msg.attachment.base64,
          });
        } else if (
          mime.startsWith('text/') ||
          mime === 'application/json' ||
          mime === 'application/javascript' ||
          mime === 'text/markdown'
        ) {
          const decodedText = Buffer.from(msg.attachment.base64, 'base64').toString('utf8').slice(0, 50000);
          contentBlocks.push({
            type: 'text',
            text: `Attached file (${msg.attachment.name}):\n\`\`\`\n${decodedText}\n\`\`\``,
          });
        }
      }
      contentBlocks.push({
        type: 'text',
        text: msg.content || 'Please analyze the attached file.',
      });
      inputSteps.push({
        type: 'user_input',
        content: contentBlocks,
      });
    } else {
      inputSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.content }],
      });
    }
  }

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let aborted = false;
  req.on('close', () => {
    aborted = true;
  });

  try {
    const tools = enableSearch || mode === 'search' ? [{ type: 'google_search' as const }] : undefined;

    const stream = await ai.interactions.create({
      model,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      input: inputSteps as any,
      system_instruction: buildSystemInstruction(enableSearch ? 'search' : mode),
      ...(tools ? { tools } : {}),
      stream: true,
      store: false,
    });

    const sourcesByUrl = new Map<string, { url: string; title?: string }>();

    for await (const event of stream) {
      if (aborted) break;
      if (event.event_type === 'step.delta' && event.delta) {
        if (event.delta.type === 'text' && event.delta.text) {
          sendEvent({ type: 'delta', text: event.delta.text });
        }
      } else if (event.event_type === 'interaction.completed' && event.interaction?.steps) {
        for (const step of event.interaction.steps) {
          if (step.type === 'model_output') {
            for (const block of step.content ?? []) {
              if (block.type === 'text') {
                for (const ann of block.annotations ?? []) {
                  if (ann.type === 'url_citation' && ann.url && !sourcesByUrl.has(ann.url)) {
                    sourcesByUrl.set(ann.url, { url: ann.url, title: ann.title });
                  }
                }
              }
            }
          }
        }
      }
    }

    if (!aborted) {
      if (sourcesByUrl.size > 0) {
        sendEvent({ type: 'sources', sources: Array.from(sourcesByUrl.values()) });
      }
      sendEvent({ type: 'done' });
    }
  } catch (err) {
    if (!aborted) {
      const formatted = formatGeminiError(err);
      sendEvent({ type: 'error', status: formatted.status, error: formatted.message });
    }
  } finally {
    res.end();
  }
});

// --- AI Image Generation Route ---
const ImageRequestSchema = z.object({
  prompt: z.string().trim().min(2).max(1500),
  aspectRatio: z
    .enum(['1:1', '4:3', '3:4', '16:9', '9:16'])
    .default('1:1'),
});

app.post('/api/ai/image', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = ImageRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid image prompt.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to generate images.',
    });
    return;
  }
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-3.1-flash-lite-image',
      input: parsed.data.prompt,
      response_format: {
        type: 'image',
        aspect_ratio: parsed.data.aspectRatio,
      },
      store: false,
    });

    const img = interaction.output_image;
    if (!img?.data) {
      res.status(502).json({
        error: 'No image was returned by the image model. Try rephrasing your prompt.',
      });
      return;
    }
    const mimeType = img.mime_type || 'image/png';
    res.json({
      imageDataUrl: `data:${mimeType};base64,${img.data}`,
      mimeType,
      model: 'gemini-3.1-flash-lite-image',
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- AI Audio Transcription Route ---
const TranscribeSchema = z.object({
  audioBase64: z.string().min(20).max(10_000_000),
  mimeType: z.string().min(5).max(80).default('audio/webm'),
});

app.post('/api/ai/transcribe', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = TranscribeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid audio payload.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets for audio transcription.',
    });
    return;
  }
  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.5-transcribe',
      input: [
        {
          type: 'audio',
          data: parsed.data.audioBase64,
          mime_type: parsed.data.mimeType,
        },
        {
          type: 'text',
          text: 'Transcribe this audio clearly and accurately. Output only the spoken words.',
        },
      ],
      store: false,
    });
    res.json({ text: interaction.output_text || '' });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// --- AI Text-to-Speech Route ---
const TtsSchema = z.object({
  text: z.string().trim().min(1).max(3000),
  voice: z.enum(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']).default('Kore'),
});

app.post('/api/ai/tts', requireAuth, async (req: AuthedRequest, res: Response) => {
  const parsed = TtsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid text-to-speech payload.' });
    return;
  }
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets for text-to-speech.',
    });
    return;
  }
  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text: parsed.data.text,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Clear, calm, helpful assistant',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: parsed.data.voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Text-to-speech did not return audio data.' });
      return;
    }
    res.json({
      audioDataUrl: `data:${audio.mime_type || 'audio/wav'};base64,${audio.data}`,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Vite dev middleware or static production serving
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    const publicDir = fs.existsSync(path.join(distDir, 'index.html'))
      ? distDir
      : path.resolve(__dirname, 'dist');
    app.use(express.static(publicDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(publicDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChatGPT Pro PK server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
