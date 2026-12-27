-- ChatGPT Pro PK — Supabase PostgreSQL Schema Migration
-- Includes all 9 core tables, foreign keys, indexes, validation checks, and Row Level Security (RLS).

create extension if not exists "pgcrypto";

-- 1. profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique not null,
  display_name text not null check (char_length(display_name) between 1 and 120),
  avatar_url text,
  role text not null default 'user' check (role in ('user', 'admin')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  credits integer not null default 50 check (credits >= 0),
  unlimited_credits boolean not null default false,
  pro_access boolean not null default false,
  pro_access_type text not null default 'none' check (pro_access_type in ('none', 'subscription', 'temporary', 'lifetime', 'owner')),
  pro_expires_at timestamptz,
  active_plan_id text not null default 'free',
  active_plan_name text not null default 'Free Starter',
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. admin_roles
create table if not exists public.admin_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email text unique not null,
  granted_by text not null,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.admin_roles where user_id = auth.uid()
  );
$$;

-- 3. conversations
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null default 'New Chat' check (char_length(title) between 1 and 200),
  model text not null default 'gemini-helium',
  mode text not null default 'general' check (mode in ('general', 'code', 'writing', 'search', 'image')),
  message_count integer not null default 0 check (message_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_conversations_user_updated on public.conversations(user_id, updated_at desc);

-- 4. messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null default '',
  model text not null default 'gemini-helium',
  attachment_name text,
  attachment_mime_type text,
  attachment_storage_path text,
  sources jsonb,
  credits_used integer not null default 0 check (credits_used >= 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_messages_conv_created on public.messages(conversation_id, created_at asc);

-- 5. subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan_id text not null,
  plan_name text not null,
  price_pkr integer not null check (price_pkr >= 0),
  credits_granted integer not null check (credits_granted >= 0),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  payment_request_id uuid,
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_subscriptions_user on public.subscriptions(user_id, status);

-- 6. payment_requests
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_email text not null,
  plan_id text not null,
  plan_name text not null,
  amount_pkr integer not null check (amount_pkr > 0),
  credits_to_grant integer not null check (credits_to_grant >= 0),
  duration_days integer not null check (duration_days >= 1),
  transaction_id text not null check (char_length(transaction_id) between 3 and 120),
  sender_number text,
  screenshot_storage_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  admin_note text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_payment_requests_user on public.payment_requests(user_id, created_at desc);
create index if not exists idx_payment_requests_status on public.payment_requests(status, created_at desc);

-- 7. credit_transactions
create table if not exists public.credit_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('usage', 'subscription', 'admin_grant', 'admin_deduct', 'special_access', 'starter')),
  amount integer not null,
  balance_after integer not null check (balance_after >= 0),
  description text not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_credit_tx_user_created on public.credit_transactions(user_id, created_at desc);

-- 8. special_access
create table if not exists public.special_access (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references public.profiles(id) on delete cascade,
  user_email text not null,
  access_type text not null check (access_type in ('lifetime', 'temporary', 'owner')),
  unlimited_credits boolean not null default true,
  custom_credits integer not null default 0 check (custom_credits >= 0),
  expires_at timestamptz,
  note text,
  active boolean not null default true,
  granted_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 9. usage_logs
create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  feature text not null check (feature in ('chat', 'code', 'writing', 'search', 'image', 'vision', 'document', 'transcribe', 'tts')),
  model text not null,
  credits_used integer not null default 0 check (credits_used >= 0),
  created_at timestamptz not null default now()
);
create index if not exists idx_usage_logs_user_created on public.usage_logs(user_id, created_at desc);

-- Enable Row Level Security (RLS) on every table
alter table public.profiles enable row level security;
alter table public.admin_roles enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payment_requests enable row level security;
alter table public.credit_transactions enable row level security;
alter table public.special_access enable row level security;
alter table public.usage_logs enable row level security;

-- RLS Policies
create policy "Users view own profile or admin" on public.profiles
  for select using (auth.uid() = id or public.is_admin());
create policy "Admin updates profiles" on public.profiles
  for update using (public.is_admin());

create policy "Admins manage admin roles" on public.admin_roles
  for all using (public.is_admin());

create policy "Users manage own conversations" on public.conversations
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Users manage own messages" on public.messages
  for all using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

create policy "Users view own subscriptions" on public.subscriptions
  for select using (auth.uid() = user_id or public.is_admin());
create policy "Admins manage subscriptions" on public.subscriptions
  for all using (public.is_admin());

create policy "Users view own payment requests" on public.payment_requests
  for select using (auth.uid() = user_id or public.is_admin());
create policy "Users create pending payment requests" on public.payment_requests
  for insert with check (auth.uid() = user_id and status = 'pending');
create policy "Admins update payment requests" on public.payment_requests
  for update using (public.is_admin());

create policy "Users view own credit transactions" on public.credit_transactions
  for select using (auth.uid() = user_id or public.is_admin());
create policy "Admins insert credit transactions" on public.credit_transactions
  for insert with check (public.is_admin());

create policy "Users view own special access" on public.special_access
  for select using (auth.uid() = user_id or public.is_admin());
create policy "Admins manage special access" on public.special_access
  for all using (public.is_admin());

create policy "Users view own usage logs" on public.usage_logs
  for select using (auth.uid() = user_id or public.is_admin());
create policy "Server/admins insert usage logs" on public.usage_logs
  for insert with check (auth.uid() = user_id or public.is_admin());

-- Private storage bucket for EasyPaisa screenshots
insert into storage.buckets (id, name, public)
values ('payment-proofs', 'payment-proofs', false)
on conflict (id) do nothing;

create policy "Users upload own payment proofs" on storage.objects
  for insert with check (
    bucket_id = 'payment-proofs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Owner or admin views payment proof" on storage.objects
  for select using (
    bucket_id = 'payment-proofs'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );
