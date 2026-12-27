import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy, ExternalLink } from 'lucide-react';
import type { GroundingSource } from '../types';

function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const match = /language-([\w+-]+)/.exec(className || '');
  const language = match ? match[1] : 'code';
  const codeText = String(children ?? '').replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-neutral-200 dark:border-[#2f2f2f] bg-neutral-950 text-neutral-100">
      <div className="flex items-center justify-between px-3.5 py-2 bg-neutral-900 border-b border-neutral-800 text-xs text-neutral-400">
        <span className="font-mono">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 text-neutral-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-[#10a37f]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy code</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[13px] leading-relaxed font-mono">
        <code>{codeText}</code>
      </pre>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  sources?: GroundingSource[];
}

export function MarkdownRenderer({ content, sources }: MarkdownRendererProps) {
  const safeUrl = (url?: string): string => {
    if (!url) return '#';
    try {
      const parsed = new URL(url, window.location.origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
      return '#';
    } catch {
      return '#';
    }
  };

  return (
    <div className="markdown-prose text-neutral-900 dark:text-[#ececec]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            return <>{children}</>;
          },
          code({ className, children, ...props }) {
            const isBlock = Boolean(className) || String(children).includes('\n');
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code
                className="px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-[#2a2a2a] text-neutral-900 dark:text-neutral-100 font-mono text-[0.875em]"
                {...props}
              >
                {children}
              </code>
            );
          },
          a({ href, children }) {
            return (
              <a
                href={safeUrl(href)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#10a37f] underline underline-offset-2 hover:text-[#0d8a6a]"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>

      {sources && sources.length > 0 && (
        <div className="mt-4 pt-3 border-t border-neutral-200 dark:border-[#2f2f2f]">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2">
            Sources
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {sources.map((src, idx) => {
              let domain = src.url;
              try {
                domain = new URL(src.url).hostname.replace(/^www\./, '');
              } catch {
                // Fallback
              }
              return (
                <a
                  key={`${src.url}-${idx}`}
                  href={safeUrl(src.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-neutral-700 dark:text-neutral-300 hover:text-[#10a37f] dark:hover:text-[#10a37f] transition-colors"
                >
                  <span className="truncate max-w-[220px]">{src.title || domain}</span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
