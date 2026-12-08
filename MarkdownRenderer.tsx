import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  Monitor,
  Play,
  RotateCw,
  Smartphone,
  X,
} from 'lucide-react';
import {
  buildSandboxedArtifactSrcDoc,
  isRenderableArtifactLanguage,
} from '../../utils/workspaceExpansionLogic.ts';

function readDocumentIsDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

const CodeBlock = memo(function CodeBlock({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const language = className?.replace('language-', '') || 'code';
  const rawCode = String(children).replace(/\n$/, '');
  const renderable = isRenderableArtifactLanguage(language);

  const [mode, setMode] = useState<'code' | 'preview'>('code');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(readDocumentIsDark);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    if (!renderable || typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => {
      setIsDarkTheme(readDocumentIsDark());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, [renderable]);

  useEffect(() => {
    if (!renderable || mode !== 'preview') return;
    setRuntimeError(null);
    const onMessage = (ev: MessageEvent) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const data = ev.data as { type?: string; message?: string } | null;
      if (data?.type === 'nextgen-artifact-error' && typeof data.message === 'string') {
        setRuntimeError(data.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [renderable, mode, reloadNonce]);

  const srcDoc = useMemo(() => {
    if (!renderable || mode !== 'preview') return '';
    return buildSandboxedArtifactSrcDoc(rawCode, language, isDarkTheme);
  }, [renderable, mode, rawCode, language, isDarkTheme]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadHtml = () => {
    const ext = language.trim().toLowerCase() === 'svg' ? 'svg' : 'html';
    const content =
      ext === 'svg'
        ? rawCode
        : buildSandboxedArtifactSrcDoc(rawCode, language, isDarkTheme);
    const blob = new Blob([content], {
      type: ext === 'svg' ? 'image/svg+xml;charset=utf-8' : 'text/html;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nextgen-artifact.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="my-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-code-bg)] overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[var(--ng-border)] bg-[var(--ng-surface-2)] flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--ng-text-soft)]">
            {language}
          </span>
          {renderable && (
            <div className="inline-flex items-center rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => setMode('code')}
                aria-pressed={mode === 'code'}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'code'
                    ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
                    : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                <Code2 className="w-3 h-3" />
                <span>Code</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                aria-pressed={mode === 'preview'}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'preview'
                    ? 'bg-[var(--ng-cyan-soft)] text-[var(--ng-cyan)]'
                    : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                <Play className="w-3 h-3" />
                <span>Live Preview</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {renderable && mode === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                aria-label="Desktop preview width"
                title="Desktop width (100%)"
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  viewport === 'desktop'
                    ? 'bg-[var(--ng-surface)] text-[var(--ng-cyan)]'
                    : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                aria-label="Mobile preview width"
                title="Mobile width (390px)"
                className={`p-1 rounded-md transition-colors cursor-pointer ${
                  viewport === 'mobile'
                    ? 'bg-[var(--ng-surface)] text-[var(--ng-cyan)]'
                    : 'text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setRuntimeError(null);
                  setReloadNonce((n) => n + 1);
                }}
                aria-label="Reload preview"
                title="Reload sandboxed preview"
                className="p-1 rounded-md text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface)] transition-colors cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDownloadHtml}
                aria-label="Download artifact"
                title={`Download .${language.trim().toLowerCase() === 'svg' ? 'svg' : 'html'}`}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] px-2 py-0.5 rounded-md hover:bg-[var(--ng-surface)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3 h-3" />
                <span className="hidden sm:inline">Download</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-[11px] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] px-2 py-0.5 rounded-md hover:bg-[var(--ng-surface)] transition-colors cursor-pointer whitespace-nowrap"
          >
            {copied ? (
              <Check className="w-3 h-3 text-[var(--ng-success)]" />
            ) : (
              <Copy className="w-3 h-3" />
            )}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      {renderable && mode === 'preview' ? (
        <div className="bg-[var(--ng-bg)] p-2.5 sm:p-3 space-y-2">
          {runtimeError && (
            <div className="rounded-lg border border-[var(--ng-danger)]/45 bg-[var(--ng-danger-soft)] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ng-text)]">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-[var(--ng-danger)] shrink-0" />
                <span className="truncate font-mono">{runtimeError}</span>
              </div>
              <button
                type="button"
                onClick={() => setRuntimeError(null)}
                aria-label="Dismiss sandbox error"
                className="p-0.5 text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}
          <div className="flex justify-center">
            <iframe
              key={`${reloadNonce}-${isDarkTheme ? 'dark' : 'light'}`}
              ref={iframeRef}
              title={`${language.toUpperCase()} Live Preview`}
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              className="border border-[var(--ng-border)] rounded-lg bg-transparent transition-[width] duration-200"
              style={{
                width: viewport === 'mobile' ? '390px' : '100%',
                maxWidth: '100%',
                height: '360px',
              }}
            />
          </div>
        </div>
      ) : (
        <pre className="p-3.5 overflow-x-auto text-xs sm:text-[13px] leading-relaxed">
          <code className={className}>{rawCode}</code>
        </pre>
      )}
    </div>
  );
});

const REMARK_PLUGINS = [remarkGfm];

const MARKDOWN_COMPONENTS: Components = {
  pre({ children }) {
    return <>{children}</>;
  },
  code({ className, children, ...props }) {
    const isBlock = Boolean(className) || String(children).includes('\n');
    if (isBlock) {
      return <CodeBlock className={className}>{children}</CodeBlock>;
    }
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  },
  a({ href, children }) {
    const safeHref =
      href && (href.startsWith('https://') || href.startsWith('http://'))
        ? href
        : undefined;
    if (!safeHref) {
      return <span>{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer"
        className="text-[var(--ng-cyan)] underline underline-offset-2 hover:opacity-80"
      >
        {children}
      </a>
    );
  },
};

function highlightReactNode(node: React.ReactNode, query?: string): React.ReactNode {
  if (!query || !query.trim()) return node;
  if (typeof node === 'string') {
    const q = query.trim().toLowerCase();
    const lower = node.toLowerCase();
    const idx = lower.indexOf(q);
    if (idx === -1) return node;
    const parts: React.ReactNode[] = [];
    let start = 0;
    let matchIdx = lower.indexOf(q, start);
    let keyIdx = 0;
    while (matchIdx !== -1) {
      if (matchIdx > start) {
        parts.push(node.slice(start, matchIdx));
      }
      parts.push(
        <mark
          key={`m-${matchIdx}-${keyIdx++}`}
          className="bg-[var(--ng-cyan)]/30 text-[var(--ng-cyan)] rounded px-0.5 font-medium"
        >
          {node.slice(matchIdx, matchIdx + q.length)}
        </mark>
      );
      start = matchIdx + q.length;
      matchIdx = lower.indexOf(q, start);
    }
    if (start < node.length) {
      parts.push(node.slice(start));
    }
    return <>{parts}</>;
  }
  if (Array.isArray(node)) {
    return node.map((child, i) => (
      <React.Fragment key={i}>{highlightReactNode(child, query)}</React.Fragment>
    ));
  }
  return node;
}

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  highlightQuery,
}: {
  content: string;
  highlightQuery?: string;
}) {
  const customComponents = useMemo<Components>(() => {
    if (!highlightQuery?.trim()) {
      return MARKDOWN_COMPONENTS;
    }
    const wrapWithHighlight = (Tag: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return ({ children, ...props }: any) => {
        return React.createElement(
          Tag,
          props,
          highlightReactNode(children, highlightQuery)
        );
      };
    };
    return {
      ...MARKDOWN_COMPONENTS,
      p: wrapWithHighlight('p'),
      li: wrapWithHighlight('li'),
      span: wrapWithHighlight('span'),
      td: wrapWithHighlight('td'),
      th: wrapWithHighlight('th'),
      h1: wrapWithHighlight('h1'),
      h2: wrapWithHighlight('h2'),
      h3: wrapWithHighlight('h3'),
      h4: wrapWithHighlight('h4'),
      strong: wrapWithHighlight('strong'),
      em: wrapWithHighlight('em'),
    };
  }, [highlightQuery]);

  return (
    <div className="ng-prose text-[var(--ng-text)]">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        components={customComponents}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
