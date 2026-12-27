# ChatGPT Pro PK

An independent, production-oriented AI web application powered by **Google Gemini** (`@google/genai` Interactions API), featuring a ChatGPT-inspired dual-theme workspace, conversation history, multimodal file analysis, voice input/text-to-speech, web search grounding, image generation, PKR subscription plans, manual EasyPaisa payment verification, a credit ledger, Special Free Pro access management, and a secret-protected Admin Dashboard.

> **Notice:** ChatGPT Pro PK is an independent AI workspace powered by Google Gemini and is **not** affiliated with or endorsed by OpenAI.

## Key Features

- **Chat Workspace:** Dark & light themes, collapsible mobile-responsive sidebar, New Chat, search history, model selector, Send / Stop generation, Regenerate, Copy, Edit user messages, Markdown formatting, and copyable code blocks.
- **AI Capabilities (Server-Side Gemini API):**
  - Streaming text conversations (`gemini-helium`, `gemini-3.5-flash-lite`, `gemini-4-neon`, `gemini-4-carbon`)
  - Coding Assistant & Writing Assistant modes
  - Image understanding & PDF / document uploads
  - Live Web Search grounding with cited sources
  - Voice input with audio transcription (`gemini-3.5-transcribe`)
  - Text-to-Speech playback (`gemini-3.8-flash-lite-tts`)
  - Image generation (`gemini-3.1-flash-lite-image`)
- **Authentication:** Google Sign-In (`signInWithPopup`) plus Email/Password sign-up, login, and password reset tabs (enable Email/Password in Firebase Console → Authentication → Sign-in method to use email login).
- **Subscription Plans (PKR):**
  1. 1 Week — Rs. 200
  2. 1 Month — Rs. 500
  3. 3 Months — Rs. 1,300
  4. 6 Months — Rs. 2,500
  5. 1 Year — Rs. 5,000
- **EasyPaisa Payment Verification:**
  - Account Name: `Shafiq Ahmad`
  - EasyPaisa Number: `03414229145`
  - Users submit Transaction ID + payment screenshot stored privately in `payment_proofs`.
  - Requests remain **Pending** until an admin explicitly approves or rejects them. Subscriptions and credits never activate automatically from unverified screenshots.
- **Admin Dashboard:**
  - Protected by verified admin identity **and** a server-side `ADMIN_ACCESS_CODE` secret.
  - Manage users, suspend/reactivate accounts, adjust credits, approve/reject EasyPaisa payments, edit plan prices & AI model availability, and view usage logs.
- **Special Free Pro Access:**
  - Search users by email, grant lifetime or temporary free Pro access, set expiry dates, assign unlimited or custom credits, and revoke access anytime.
  - The workspace owner account has permanent lifetime free Pro access.

## Environment Variables

Configure these in **Settings > Secrets** (or your hosting provider's environment settings):

```env
GEMINI_API_KEY="YOUR_GOOGLE_GEMINI_API_KEY"
APP_URL="https://your-deployment-url"
ADMIN_ACCESS_CODE="your-strong-admin-passcode"
ADMIN_SESSION_SECRET="optional-random-hmac-secret"
```

Never expose `GEMINI_API_KEY` or `ADMIN_ACCESS_CODE` in client-side code or prefix them with `VITE_` / `NEXT_PUBLIC_`.

## Running Locally

```bash
npm install
npm run dev
```

Build and start for production:

```bash
npm run build
npm start
```

## Database Notes

- **AI Studio Preview:** Runs with provisioned **Firebase Authentication + Cloud Firestore** secured by `firestore.rules` (Eight Pillars hardened rules) and `firebase-blueprint.json`.
- **Supabase Migration:** A complete PostgreSQL migration covering `profiles`, `conversations`, `messages`, `subscriptions`, `payment_requests`, `credit_transactions`, `special_access`, `admin_roles`, and `usage_logs` with Row Level Security (RLS) and a private `payment-proofs` storage bucket is included in `supabase/migrations/001_initial_schema.sql`.

## Deployment Checklist (GitHub + Vercel)

1. Push this repository to GitHub.
2. Import the repository into Vercel (or deploy directly via AI Studio Publish).
3. Add `GEMINI_API_KEY`, `APP_URL`, and `ADMIN_ACCESS_CODE` in environment variables.
4. Ensure your Firebase project's authorized domains include your production domain.
5. Review and harden `firestore.rules` before broad public launch.
