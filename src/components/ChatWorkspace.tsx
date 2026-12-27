import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Code2,
  Copy,
  CreditCard,
  FileText,
  Globe,
  Image as ImageIcon,
  Loader2,
  Menu,
  Mic,
  MicOff,
  Moon,
  Paperclip,
  PenLine,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Square,
  Sun,
  Trash2,
  User as UserIcon,
  Volume2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  APP_NAME,
  IMAGE_GEN_CREDIT_COST,
  PROMPT_STARTERS,
  SEARCH_EXTRA_COST,
  TTS_CREDIT_COST,
  compressImageToDataUrl,
  formatDateShort,
  hasActiveProAccess,
} from '../lib/constants';
import {
  createConversation,
  deleteConversation,
  editUserMessageContent,
  listConversations,
  listMessages,
  recordUsageAndDeductCredits,
  saveMessage,
  updateConversationMeta,
} from '../lib/db';
import type {
  ActiveView,
  ChatMessage,
  ChatMode,
  Conversation,
  GroundingSource,
  ModelOption,
  UserProfile,
} from '../types';
import { BrandMark } from './BrandMark';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatWorkspaceProps {
  authUser: User;
  profile: UserProfile;
  models: ModelOption[];
  theme: 'dark' | 'light';
  unreadNotifications: number;
  onToggleTheme: () => void;
  onNavigate: (view: ActiveView) => void;
  onProfileCreditsChange: (nextCredits: number) => void;
  onRefreshProfile: () => Promise<void>;
}

interface PendingAttachment {
  name: string;
  mimeType: string;
  base64: string;
  previewDataUrl?: string;
}

const MODE_OPTIONS: Array<{ id: ChatMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'general', label: 'Chat', icon: PenLine },
  { id: 'code', label: 'Code', icon: Code2 },
  { id: 'writing', label: 'Write', icon: FileText },
  { id: 'search', label: 'Web search', icon: Globe },
  { id: 'image', label: 'Create image', icon: ImageIcon },
];

export function ChatWorkspace({
  authUser,
  profile,
  models,
  theme,
  unreadNotifications,
  onToggleTheme,
  onNavigate,
  onProfileCreditsChange,
}: ChatWorkspaceProps) {
  const enabledModels = useMemo(() => models.filter((m) => m.enabled), [models]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);

  const [selectedModelId, setSelectedModelId] = useState<string>(
    enabledModels[0]?.id || 'gemini-helium'
  );
  const [mode, setMode] = useState<ChatMode>('general');
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<PendingAttachment | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamingSources, setStreamingSources] = useState<GroundingSource[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ttsLoadingId, setTtsLoadingId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '4:3' | '3:4'>('1:1');

  const abortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const isPro = hasActiveProAccess(profile);
  const isAdmin = profile.role === 'admin';
  const currentModel =
    enabledModels.find((m) => m.id === selectedModelId) || enabledModels[0] || models[0];

  useEffect(() => {
    if (!enabledModels.some((m) => m.id === selectedModelId) && enabledModels[0]) {
      setSelectedModelId(enabledModels[0].id);
    }
  }, [enabledModels, selectedModelId]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoadingConvs(true);
      try {
        const list = await listConversations(authUser.uid);
        if (active) setConversations(list);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load conversations.');
      } finally {
        if (active) setLoadingConvs(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [authUser.uid]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent, isStreaming]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
    }
  }, [input]);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => c.title.toLowerCase().includes(q));
  }, [conversations, searchQuery]);

  const handleSelectConversation = async (conv: Conversation) => {
    if (isStreaming) handleStopGeneration();
    setActiveConvId(conv.id);
    setMode(conv.mode || 'general');
    if (enabledModels.some((m) => m.id === conv.model)) {
      setSelectedModelId(conv.model);
    }
    setError(null);
    setSidebarOpen(false);
    setLoadingMsgs(true);
    try {
      const list = await listMessages(conv.id, authUser.uid);
      setMessages(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load messages.');
    } finally {
      setLoadingMsgs(false);
    }
  };

  const handleNewChat = () => {
    if (isStreaming) handleStopGeneration();
    setActiveConvId(null);
    setMessages([]);
    setStreamingContent('');
    setStreamingSources([]);
    setError(null);
    setAttachment(null);
    setSidebarOpen(false);
    textareaRef.current?.focus();
  };

  const handleDeleteConversation = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    try {
      await deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation.');
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);

    if (file.size > 10 * 1024 * 1024) {
      setError('File is too large. Maximum allowed size is 10 MB.');
      return;
    }

    try {
      if (file.type.startsWith('image/')) {
        const compressed = await compressImageToDataUrl(file, 1280, 0.8);
        setAttachment({
          name: file.name,
          mimeType: compressed.mimeType,
          base64: compressed.base64,
          previewDataUrl: compressed.dataUrl,
        });
      } else if (
        file.type === 'application/pdf' ||
        file.type.startsWith('text/') ||
        file.type === 'application/json' ||
        /\.(md|txt|csv|ts|tsx|js|jsx|py|sql|html|css|json)$/i.test(file.name)
      ) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result || '');
          const base64 = dataUrl.split(',')[1] || '';
          setAttachment({
            name: file.name,
            mimeType: file.type || 'text/plain',
            base64,
          });
        };
        reader.readAsDataURL(file);
      } else {
        setError('Supported files: Images (JPG, PNG, WebP), PDF documents, and text/code files.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read attached file.');
    }
  };

  const handleStopGeneration = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setIsStreaming(false);
  };

  const computeRequestCost = (targetMode: ChatMode, targetModel: ModelOption): number => {
    if (profile.unlimitedCredits) return 0;
    if (targetMode === 'image') return IMAGE_GEN_CREDIT_COST;
    return targetModel.creditCost + (targetMode === 'search' ? SEARCH_EXTRA_COST : 0);
  };

  const runPrompt = async (params: {
    promptText: string;
    historyOverride?: ChatMessage[];
    attached?: PendingAttachment | null;
    targetMode?: ChatMode;
  }) => {
    const promptText = params.promptText.trim();
    const activeMode = params.targetMode ?? mode;
    const attached = params.attached ?? null;

    if (!promptText && !attached) return;
    if (profile.status === 'suspended') {
      setError('Your account is suspended. Please contact the administrator.');
      return;
    }

    const activeModel = currentModel;
    if (!activeModel) {
      setError('No AI models are currently enabled.');
      return;
    }
    if (activeModel.tier === 'pro' && !isPro) {
      setError(
        `${activeModel.label} requires an active Pro plan or Special Free Pro access. Switch to Gemini Helium or upgrade in Plans & Billing.`
      );
      return;
    }

    const cost = computeRequestCost(activeMode, activeModel);
    if (!profile.unlimitedCredits && profile.credits < cost) {
      setError(
        `Insufficient credits (need ${cost}, available ${profile.credits}). Upgrade your plan in Plans & Billing to continue.`
      );
      return;
    }

    setError(null);
    setIsStreaming(true);
    setStreamingContent('');
    setStreamingSources([]);

    let convId = activeConvId;
    try {
      if (!convId) {
        const title = (promptText || attached?.name || 'New Chat').slice(0, 60);
        const created = await createConversation(authUser.uid, title, activeModel.id, activeMode);
        convId = created.id;
        setActiveConvId(convId);
        setConversations((prev) => [created, ...prev]);
      }

      const historyBase = params.historyOverride ?? messages;

      // Save user message if not regenerating from existing history
      let updatedMessages = historyBase;
      if (!params.historyOverride) {
        const savedUserMsg = await saveMessage({
          conversationId: convId,
          userId: authUser.uid,
          role: 'user',
          content: promptText || `Analyze attached file: ${attached?.name}`,
          model: activeModel.id,
          creditsUsed: 0,
          ...(attached ? { attachmentName: attached.name, attachmentMimeType: attached.mimeType } : {}),
          ...(attached?.previewDataUrl && attached.previewDataUrl.length < 650000
            ? { imageDataUrl: attached.previewDataUrl }
            : {}),
        });
        updatedMessages = [...historyBase, savedUserMsg];
        setMessages(updatedMessages);
        setInput('');
        setAttachment(null);
      }

      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) throw new Error('Authentication expired. Please sign in again.');

      const controller = new AbortController();
      abortRef.current = controller;

      // Branch: Image generation mode
      if (activeMode === 'image') {
        const res = await fetch('/api/ai/image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ prompt: promptText, aspectRatio }),
          signal: controller.signal,
        });
        const data = (await res.json()) as { imageDataUrl?: string; mimeType?: string; model?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Image generation failed.');
        }

        let safeImageUrl = data.imageDataUrl;
        if (safeImageUrl && safeImageUrl.length > 680000) {
          // Compress generated image slightly for Firestore storage limit while preserving crisp display
          const blob = await fetch(safeImageUrl).then((r) => r.blob());
          const file = new File([blob], 'generated.jpg', { type: blob.type || 'image/png' });
          const compressed = await compressImageToDataUrl(file, 960, 0.78);
          safeImageUrl = compressed.dataUrl;
        }

        const assistantMsg = await saveMessage({
          conversationId: convId,
          userId: authUser.uid,
          role: 'assistant',
          content: `Generated image for: "${promptText}"`,
          model: data.model || 'gemini-3.1-flash-lite-image',
          imageDataUrl: safeImageUrl,
          attachmentMimeType: data.mimeType || 'image/png',
          creditsUsed: cost,
        });
        setMessages((prev) => [...prev, assistantMsg]);

        const nextCredits = await recordUsageAndDeductCredits({
          profile,
          feature: 'image',
          model: 'gemini-3.1-flash-lite-image',
          cost,
          description: `Image generation (${aspectRatio})`,
        });
        onProfileCreditsChange(nextCredits);
        return;
      }

      // Branch: Streaming text/multimodal/search chat
      const apiMessages = updatedMessages.slice(-20).map((m, idx, arr) => {
        const isLast = idx === arr.length - 1;
        return {
          role: m.role,
          content: m.content,
          ...(isLast && attached
            ? {
                attachment: {
                  name: attached.name,
                  mimeType: attached.mimeType,
                  base64: attached.base64,
                },
              }
            : {}),
        };
      });

      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          model: activeModel.id,
          mode: activeMode,
          enableSearch: activeMode === 'search',
          messages: apiMessages,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `AI request failed (${response.status}).`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let sources: GroundingSource[] = [];
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const rawEvent of events) {
          const line = rawEvent.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const evt = JSON.parse(jsonStr) as {
              type: string;
              text?: string;
              sources?: GroundingSource[];
              error?: string;
            };
            if (evt.type === 'delta' && evt.text) {
              accumulated += evt.text;
              setStreamingContent(accumulated);
            } else if (evt.type === 'sources' && Array.isArray(evt.sources)) {
              sources = evt.sources;
              setStreamingSources(sources);
            } else if (evt.type === 'error' && evt.error) {
              streamError = evt.error;
            }
          } catch {
            // Skip malformed chunk
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }

      if (accumulated.trim().length > 0) {
        const assistantMsg = await saveMessage({
          conversationId: convId,
          userId: authUser.uid,
          role: 'assistant',
          content: accumulated,
          model: activeModel.id,
          creditsUsed: cost,
          ...(sources.length > 0 ? { sourcesJson: JSON.stringify(sources) } : {}),
        });
        setMessages((prev) => [...prev, assistantMsg]);
        setStreamingContent('');
        setStreamingSources([]);

        const feature = attached?.mimeType.startsWith('image/')
          ? 'vision'
          : attached?.mimeType === 'application/pdf'
            ? 'document'
            : activeMode === 'code'
              ? 'code'
              : activeMode === 'writing'
                ? 'writing'
                : activeMode === 'search'
                  ? 'search'
                  : 'chat';

        const nextCredits = await recordUsageAndDeductCredits({
          profile,
          feature,
          model: activeModel.id,
          cost,
          description: `${activeModel.label} · ${feature}`,
        });
        onProfileCreditsChange(nextCredits);

        await updateConversationMeta(convId, { model: activeModel.id, mode: activeMode });
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        if (streamingContent.trim()) {
          // Stopped mid-stream: keep partial text visible
        }
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong while generating.');
      }
    } finally {
      abortRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isStreaming) return;
    await runPrompt({ promptText: input, attached: attachment });
  };

  const handleRegenerate = async () => {
    if (isStreaming || messages.length === 0) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const idx = messages.length - 1 - lastUserIdx;
    const targetUserMsg = messages[idx];
    const sliced = messages.slice(0, idx + 1);
    setMessages(sliced);
    await runPrompt({ promptText: targetUserMsg.content, historyOverride: sliced });
  };

  const handleCopyMessage = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSaveEdit = async (msg: ChatMessage) => {
    if (!activeConvId || !editingText.trim()) return;
    try {
      await editUserMessageContent(activeConvId, msg.id, editingText.trim());
      const idx = messages.findIndex((m) => m.id === msg.id);
      const updated = messages.slice(0, idx + 1).map((m) =>
        m.id === msg.id ? { ...m, content: editingText.trim() } : m
      );
      setEditingMsgId(null);
      setEditingText('');
      setMessages(updated);
      await runPrompt({ promptText: editingText.trim(), historyOverride: updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update message.');
    }
  };

  const handleSpeak = async (msg: ChatMessage) => {
    if (speakingMsgId === msg.id && audioRef.current) {
      audioRef.current.pause();
      setSpeakingMsgId(null);
      return;
    }
    if (!profile.unlimitedCredits && profile.credits < TTS_CREDIT_COST) {
      setError('Insufficient credits for text-to-speech.');
      return;
    }
    setTtsLoadingId(msg.id);
    setError(null);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          text: msg.content.replace(/```[\s\S]*?```/g, 'code block').slice(0, 2500),
          voice: 'Kore',
        }),
      });
      const data = (await res.json()) as { audioDataUrl?: string; error?: string };
      if (!res.ok || !data.audioDataUrl) {
        throw new Error(data.error || 'Text-to-speech failed.');
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
      const audio = new Audio(data.audioDataUrl);
      audioRef.current = audio;
      setSpeakingMsgId(msg.id);
      audio.onended = () => setSpeakingMsgId(null);
      await audio.play();

      const nextCredits = await recordUsageAndDeductCredits({
        profile,
        feature: 'tts',
        model: 'gemini-3.8-flash-lite-tts',
        cost: TTS_CREDIT_COST,
        description: 'Text-to-speech playback',
      });
      onProfileCreditsChange(nextCredits);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Text-to-speech failed.');
    } finally {
      setTtsLoadingId(null);
    }
  };

  const toggleVoiceRecording = async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone access is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) audioChunksRef.current.push(evt.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) return;
        setTranscribing(true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || '').split(',')[1] || '');
            reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
            reader.readAsDataURL(blob);
          });
          const idToken = await auth.currentUser?.getIdToken();
          const res = await fetch('/api/ai/transcribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ audioBase64: base64, mimeType: blob.type || 'audio/webm' }),
          });
          const data = (await res.json()) as { text?: string; error?: string };
          if (!res.ok) throw new Error(data.error || 'Transcription failed.');
          if (data.text) {
            setInput((prev) => (prev ? `${prev} ${data.text}` : data.text || ''));
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Voice transcription failed.');
        } finally {
          setTranscribing(false);
        }
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setError('Microphone permission denied. Please allow microphone access to use voice input.');
    }
  };

  const parseSources = (json?: string): GroundingSource[] => {
    if (!json) return [];
    try {
      const arr = JSON.parse(json);
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  };

  return (
    <div className="h-screen w-full flex overflow-hidden bg-white dark:bg-[#171717] text-neutral-900 dark:text-[#f3f3f3]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 md:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-[268px] shrink-0 bg-neutral-50 dark:bg-[#111111] border-r border-neutral-200 dark:border-[#242424] flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Brand & New Chat */}
        <div className="p-3.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="flex items-center gap-2.5 px-1.5 py-1 rounded-lg hover:bg-neutral-200/70 dark:hover:bg-[#1f1f1f] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <BrandMark size={24} />
            <span className="text-[15px] font-semibold tracking-tight">{APP_NAME}</span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden h-8 w-8 rounded-lg flex items-center justify-center hover:bg-neutral-200 dark:hover:bg-[#222222] cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full h-10 px-3 rounded-xl border border-neutral-200 dark:border-[#2a2a2a] bg-white dark:bg-[#1a1a1a] hover:bg-neutral-100 dark:hover:bg-[#242424] text-sm font-medium flex items-center gap-2.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#10a37f]" />
            <span>New chat</span>
          </button>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-neutral-200/60 dark:bg-[#1c1c1c] text-xs text-neutral-900 dark:text-neutral-200 placeholder:text-neutral-500 focus:outline-none focus:ring-1 focus:ring-[#10a37f]"
            />
          </div>
        </div>

        {/* Chat History List */}
        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-0.5">
          {loadingConvs ? (
            <div className="px-3 py-4 space-y-2.5">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-8 rounded-lg bg-neutral-200/60 dark:bg-[#1e1e1e] animate-pulse" />
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <p className="px-3 py-6 text-xs text-neutral-500 text-center">
              {searchQuery ? 'No matching chats.' : 'Your conversation history will appear here.'}
            </p>
          ) : (
            filteredConversations.map((conv) => (
              <div
                key={conv.id}
                onClick={() => handleSelectConversation(conv)}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] cursor-pointer transition-colors ${
                  activeConvId === conv.id
                    ? 'bg-neutral-200/80 dark:bg-[#242424] text-neutral-900 dark:text-white font-medium'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/50 dark:hover:bg-[#1b1b1b]'
                }`}
              >
                <span className="truncate flex-1">{conv.title}</span>
                <button
                  type="button"
                  onClick={(e) => handleDeleteConversation(e, conv.id)}
                  className="opacity-0 group-hover:opacity-100 text-neutral-400 hover:text-red-500 transition-opacity p-1 rounded cursor-pointer"
                  aria-label="Delete chat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        {/* Bottom Navigation & User Profile */}
        <div className="p-3 border-t border-neutral-200 dark:border-[#242424] space-y-1">
          <button
            type="button"
            onClick={() => onNavigate('plans')}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-[#1e1e1e] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <CreditCard className="w-4 h-4" />
              <span>Plans & Billing</span>
            </span>
            <span className="text-[11px] font-mono tabular-nums text-[#10a37f]">
              {profile.unlimitedCredits ? 'Unlimited' : `${profile.credits.toLocaleString()} cr`}
            </span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-[#1e1e1e] transition-colors cursor-pointer"
            >
              <Shield className="w-4 h-4 text-[#10a37f]" />
              <span>Admin Dashboard</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('profile')}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-neutral-200/60 dark:hover:bg-[#1e1e1e] transition-colors cursor-pointer text-left"
          >
            {profile.photoURL ? (
              <img
                src={profile.photoURL}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-neutral-200 dark:bg-[#2a2a2a] flex items-center justify-center shrink-0">
                <UserIcon className="w-4 h-4 text-neutral-500" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium truncate">{profile.displayName}</p>
              <p className="text-[11px] text-neutral-500 truncate">
                {profile.activePlanName}
                {unreadNotifications > 0 ? ` · ${unreadNotifications} new` : ''}
              </p>
            </div>
          </button>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Minimal Top Header */}
        <header className="h-14 px-4 sm:px-6 border-b border-neutral-200 dark:border-[#242424] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="md:hidden h-9 w-9 rounded-lg flex items-center justify-center hover:bg-neutral-100 dark:hover:bg-[#242424] cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Model Selector Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setModelMenuOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#242424] text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{currentModel?.label || 'Gemini Helium'}</span>
                <span className="text-xs text-neutral-500 font-mono tabular-nums">
                  {currentModel?.tier === 'pro' ? 'Pro' : 'Std'}
                </span>
              </button>

              {modelMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setModelMenuOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute left-0 mt-1.5 w-72 rounded-xl border border-neutral-200 dark:border-[#2f2f2f] bg-white dark:bg-[#212121] shadow-lg z-30 p-1.5">
                    {enabledModels.map((m) => {
                      const locked = m.tier === 'pro' && !isPro;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => {
                            setSelectedModelId(m.id);
                            setModelMenuOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2.5 rounded-lg transition-colors cursor-pointer ${
                            selectedModelId === m.id
                              ? 'bg-neutral-100 dark:bg-[#2c2c2c]'
                              : 'hover:bg-neutral-50 dark:hover:bg-[#282828]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">{m.label}</span>
                            <span className="text-[11px] font-mono tabular-nums text-neutral-500">
                              {locked ? 'Pro required' : `${m.creditCost} cr`}
                            </span>
                          </div>
                          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-snug">
                            {m.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs text-neutral-500 dark:text-neutral-400 font-mono tabular-nums mr-1">
              {profile.unlimitedCredits
                ? 'Unlimited credits'
                : `${profile.credits.toLocaleString()} credits`}
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              className="h-9 w-9 rounded-lg flex items-center justify-center text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-[#242424] transition-colors cursor-pointer"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Scrollable Message Viewport */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6">
          <div className="max-w-3xl mx-auto py-8">
            {loadingMsgs ? (
              <div className="space-y-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-16 rounded-2xl bg-neutral-100 dark:bg-[#212121] animate-pulse" />
                ))}
              </div>
            ) : messages.length === 0 && !isStreaming ? (
              /* Centered Welcome Screen */
              <div className="min-h-[55vh] flex flex-col items-center justify-center text-center py-8">
                <BrandMark size={40} className="mb-5" />
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-balance mb-2">
                  How can I help you today?
                </h1>
                <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mb-8">
                  Ask anything, attach images or PDFs, search the web, or switch to Create image mode.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-2xl text-left">
                  {PROMPT_STARTERS.map((starter) => (
                    <button
                      key={starter.title}
                      type="button"
                      onClick={() => {
                        setMode(starter.mode);
                        setInput(starter.prompt);
                        textareaRef.current?.focus();
                      }}
                      className="p-4 rounded-xl border border-neutral-200 dark:border-[#2a2a2a] hover:bg-neutral-50 dark:hover:bg-[#212121] transition-colors text-left cursor-pointer"
                    >
                      <p className="text-sm font-medium mb-1">{starter.title}</p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                        {starter.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Conversation Messages */
              <div className="space-y-6">
                {messages.map((msg, idx) => {
                  const isLastAssistant =
                    msg.role === 'assistant' && idx === messages.length - 1 && !isStreaming;
                  const sources = parseSources(msg.sourcesJson);

                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex flex-col items-end">
                        {editingMsgId === msg.id ? (
                          <div className="w-full max-w-xl rounded-2xl border border-neutral-300 dark:border-[#383838] bg-neutral-50 dark:bg-[#212121] p-3">
                            <textarea
                              value={editingText}
                              onChange={(e) => setEditingText(e.target.value)}
                              rows={3}
                              className="w-full bg-transparent text-sm focus:outline-none resize-none"
                            />
                            <div className="flex items-center justify-end gap-2 mt-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-3 py-1.5 rounded-lg text-xs text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-[#2f2f2f] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEdit(msg)}
                                className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#10a37f] text-white hover:bg-[#0d8f6f] cursor-pointer"
                              >
                                Save & resend
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="group max-w-[85%] sm:max-w-[75%] flex flex-col items-end">
                            <div className="rounded-2xl px-4 py-3 bg-neutral-100 dark:bg-[#262626] text-neutral-900 dark:text-[#f3f3f3] text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                              {msg.imageDataUrl && (
                                <img
                                  src={msg.imageDataUrl}
                                  alt={msg.attachmentName || 'Uploaded attachment'}
                                  referrerPolicy="no-referrer"
                                  className="max-h-60 rounded-lg mb-2.5 object-cover"
                                />
                              )}
                              {msg.attachmentName && !msg.imageDataUrl && (
                                <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-300 mb-2 pb-2 border-b border-neutral-200 dark:border-[#383838]">
                                  <FileText className="w-3.5 h-3.5" />
                                  <span className="truncate">{msg.attachmentName}</span>
                                </div>
                              )}
                              {msg.content}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMsgId(msg.id);
                                setEditingText(msg.content);
                              }}
                              className="opacity-0 group-hover:opacity-100 mt-1 flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-opacity cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={msg.id} className="flex items-start gap-3.5">
                      <BrandMark size={26} className="mt-0.5 shrink-0" />
                      <div className="min-w-0 flex-1">
                        {msg.imageDataUrl && (
                          <img
                            src={msg.imageDataUrl}
                            alt={msg.content}
                            referrerPolicy="no-referrer"
                            className="w-full max-w-md rounded-xl border border-neutral-200 dark:border-[#2f2f2f] mb-3 object-cover"
                          />
                        )}
                        <MarkdownRenderer content={msg.content} sources={sources} />

                        {/* Action bar */}
                        <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs text-neutral-500">
                          <button
                            type="button"
                            onClick={() => handleCopyMessage(msg)}
                            className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-[#10a37f]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleSpeak(msg)}
                            disabled={ttsLoadingId === msg.id}
                            className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {ttsLoadingId === msg.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Volume2
                                className={`w-3.5 h-3.5 ${speakingMsgId === msg.id ? 'text-[#10a37f]' : ''}`}
                              />
                            )}
                            <span>{speakingMsgId === msg.id ? 'Stop' : 'Listen'}</span>
                          </button>

                          {isLastAssistant && (
                            <button
                              type="button"
                              onClick={handleRegenerate}
                              className="flex items-center gap-1 hover:text-neutral-900 dark:hover:text-white transition-colors cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Regenerate</span>
                            </button>
                          )}

                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11px]">{msg.model}</span>
                          {Boolean(msg.createdAt) && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[11px]">{formatDateShort(msg.createdAt)}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Active Streaming Output */}
                {isStreaming && (
                  <div className="flex items-start gap-3.5">
                    <BrandMark size={26} className="mt-0.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      {streamingContent ? (
                        <MarkdownRenderer content={streamingContent} sources={streamingSources} />
                      ) : (
                        <div className="flex items-center gap-2 text-sm text-neutral-500 pt-1">
                          <Loader2 className="w-4 h-4 animate-spin text-[#10a37f]" />
                          <span>
                            {mode === 'image'
                              ? 'Creating your image...'
                              : mode === 'search'
                                ? 'Searching the web and drafting answer...'
                                : 'Thinking...'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            )}
          </div>
        </div>

        {/* Bottom Composer */}
        <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0">
          <div className="max-w-3xl mx-auto">
            {error && (
              <div className="mb-3 p-3 rounded-xl border border-red-300/70 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start justify-between gap-3">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{error}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="text-red-500 hover:text-red-700 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Interactive mode selector */}
            <div className="flex items-center justify-between gap-2 mb-2 overflow-x-auto">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-neutral-100 dark:bg-[#212121] border border-neutral-200 dark:border-[#2a2a2a]">
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setMode(opt.id)}
                      className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        mode === opt.id
                          ? 'bg-white dark:bg-[#303030] text-neutral-900 dark:text-white shadow-sm'
                          : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {mode === 'image' && (
                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as '1:1' | '16:9' | '4:3' | '3:4')}
                  className="h-8 px-2 rounded-lg text-xs border border-neutral-200 dark:border-[#2f2f2f] bg-white dark:bg-[#212121] text-neutral-700 dark:text-neutral-200 focus:outline-none"
                  aria-label="Aspect ratio"
                >
                  <option value="1:1">1:1 Square</option>
                  <option value="16:9">16:9 Wide</option>
                  <option value="4:3">4:3 Standard</option>
                  <option value="3:4">3:4 Portrait</option>
                </select>
              )}
            </div>

            {/* Rounded Message Composer */}
            <form
              onSubmit={handleSubmit}
              className="rounded-2xl border border-neutral-300 dark:border-[#303030] bg-neutral-50 dark:bg-[#212121] px-3 py-2.5 focus-within:border-[#10a37f] transition-colors"
            >
              {attachment && (
                <div className="mb-2 flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-[#2a2a2a] border border-neutral-200 dark:border-[#383838] w-fit max-w-full">
                  {attachment.previewDataUrl ? (
                    <img
                      src={attachment.previewDataUrl}
                      alt={attachment.name}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                  ) : (
                    <FileText className="w-5 h-5 text-[#10a37f] shrink-0" />
                  )}
                  <span className="text-xs truncate max-w-[200px]">{attachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white cursor-pointer"
                    aria-label="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <textarea
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSubmit();
                  }
                }}
                rows={1}
                placeholder={
                  mode === 'image'
                    ? 'Describe the image you want to create...'
                    : mode === 'code'
                      ? 'Ask a coding question or paste code to debug...'
                      : mode === 'search'
                        ? 'Search the live web with sources...'
                        : `Message ${APP_NAME}...`
                }
                className="w-full bg-transparent text-[15px] text-neutral-900 dark:text-[#f3f3f3] placeholder:text-neutral-500 resize-none focus:outline-none max-h-[180px] leading-relaxed"
              />

              <div className="flex items-center justify-between gap-2 mt-2">
                <div className="flex items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.jsx,.py,.sql"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={mode === 'image'}
                    className="h-9 w-9 rounded-lg flex items-center justify-center text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-[#2d2d2d] transition-colors disabled:opacity-40 cursor-pointer"
                    aria-label="Attach image or PDF"
                    title="Attach image, PDF, or text file"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleVoiceRecording}
                    disabled={transcribing}
                    className={`h-9 w-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      isRecording
                        ? 'bg-red-500/15 text-red-500'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-200/70 dark:hover:bg-[#2d2d2d]'
                    }`}
                    aria-label={isRecording ? 'Stop recording' : 'Voice input'}
                    title="Record voice prompt"
                  >
                    {transcribing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : isRecording ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                  <span className="hidden sm:inline text-[11px] text-neutral-500 ml-1 font-mono tabular-nums">
                    {profile.unlimitedCredits
                      ? '0 cr'
                      : `${computeRequestCost(mode, currentModel || models[0])} cr/msg`}
                  </span>
                </div>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={handleStopGeneration}
                    className="h-9 w-9 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer"
                    aria-label="Stop generating"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!input.trim() && !attachment}
                    className="h-9 w-9 rounded-full bg-[#10a37f] text-white flex items-center justify-center hover:bg-[#0d8f6f] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    aria-label="Send message"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                )}
              </div>
            </form>

            <p className="text-center text-[11px] text-neutral-500 mt-2">
              {APP_NAME} is powered by Google Gemini and is not affiliated with OpenAI. Verify important information.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
