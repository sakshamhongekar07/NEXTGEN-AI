import React, { useRef, useState } from 'react';
import {
  Check,
  FileCode2,
  FileText,
  FolderKanban,
  Image as ImageIcon,
  Loader2,
  MessageSquarePlus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  EmptyStateCard,
  PageContainer,
  PageHeader,
  SectionCard,
  SegmentedTabs,
} from '../components/common/WorkspaceUI.tsx';
import { useApp } from '../contexts/AppContext.tsx';
import type { AttachmentInput } from '../shared/chatTypes.ts';
import { validateAttachmentMeta } from '../utils/validation.ts';

export function DocumentsPage() {
  const {
    sessionFiles,
    addAnalyzedFile,
    removeSessionFile,
    setPendingAttachments,
    setActiveToolId,
    canvasDocs,
    setActiveCanvasId,
    deleteCanvasDoc,
    projects,
    activeProjectId,
    setActiveProjectId,
    createProject,
    deleteProject,
    setSection,
    addToast,
  } = useApp();

  const [tab, setTab] = useState<'files' | 'projects' | 'canvas'>('files');
  const [uploading, setUploading] = useState(false);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projInstr, setProjInstr] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    try {
      for (const file of files) {
        const pre = validateAttachmentMeta(file.name, file.type, file.size);
        if (!pre.ok) {
          addToast('error', pre.error || 'Unsupported file.');
          continue;
        }
        await addAnalyzedFile(file);
      }
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSendToChat = (file: AttachmentInput) => {
    setPendingAttachments([file]);
    setActiveToolId(file.kind === 'image' ? 'image-understanding' : 'document-analysis');
    setSection('chat');
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    await createProject({
      name: projName.trim(),
      description: projDesc.trim(),
      instructions: projInstr.trim(),
    });
    setProjName('');
    setProjDesc('');
    setProjInstr('');
  };

  return (
    <PageContainer maxWidth="max-w-5xl">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.md,.markdown"
        onChange={handleUpload}
        className="hidden"
      />

      <PageHeader
        eyebrow="Knowledge & Files"
        title="Documents, Canvas & Projects"
        description="Manage uploaded session files, persistent Canvas drafts, and isolated Project workspaces."
        icon={<FolderKanban className="w-4 h-4" />}
        actions={
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploading}
            className="min-h-[40px] px-4 py-2 inline-flex items-center gap-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>Upload File</span>
          </button>
        }
      />

      <SegmentedTabs
        ariaLabel="Documents and Projects sections"
        activeId={tab}
        onChange={setTab}
        items={[
          {
            id: 'files',
            label: 'Uploaded Files',
            badge: sessionFiles.length,
            icon: <FileText className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />,
          },
          {
            id: 'projects',
            label: 'Projects',
            badge: projects.length,
            icon: <FolderKanban className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />,
          },
          {
            id: 'canvas',
            label: 'Canvas Docs',
            badge: canvasDocs.length,
            icon: <FileCode2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />,
          },
        ]}
      />

      {/* Tab 1: Files */}
      {tab === 'files' &&
        (sessionFiles.length === 0 ? (
          <EmptyStateCard
            icon={<FileText className="w-5 h-5" />}
            title="No files uploaded in this session"
            description="Upload PDF, TXT, or Markdown documents (<= 10 MB) or PNG/JPG/WebP images (<= 8 MB) to parse and discuss across multiple turns."
            action={
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs sm:text-sm font-semibold text-[var(--ng-text)] cursor-pointer"
              >
                Choose PDF, TXT, Markdown, or Image
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {sessionFiles.map((file) => (
              <div
                key={file.id}
                className="rounded-2xl ng-card p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3">
                  {file.kind === 'image' && file.previewUrl ? (
                    <img
                      src={file.previewUrl}
                      alt={file.name}
                      className="w-16 h-16 rounded-xl object-cover border border-[var(--ng-border)] shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-[var(--ng-accent-soft)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
                      {file.kind === 'image' ? (
                        <ImageIcon className="w-6 h-6" />
                      ) : (
                        <FileText className="w-6 h-6" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <h2 className="font-display font-bold text-sm text-[var(--ng-text)] truncate">
                      {file.name}
                    </h2>
                    <p className="text-xs text-[var(--ng-text-soft)] tabular-nums">
                      {file.kind === 'image' ? 'Image' : 'Document'} &middot;{' '}
                      {(file.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                      {file.extractedText && (
                        <p className="text-xs text-[var(--ng-text-muted)] line-clamp-3 pt-1">
                          {file.extractedText}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-3 border-t border-[var(--ng-border)]">
                    <button
                      type="button"
                      onClick={() => handleSendToChat(file)}
                      className="min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      <span>Analyze in Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSessionFile(file.id)}
                      aria-label={`Remove ${file.name}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] hover:bg-[var(--ng-danger-soft)] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )
        )}

        {/* Tab 2: Projects */}
        {tab === 'projects' && (
          <div className="space-y-6">
            <SectionCard>
              <form
                onSubmit={(e) => void handleCreateProject(e)}
                className="space-y-3"
              >
              <h2 className="font-display font-bold text-base text-[var(--ng-text)]">
                Create Scoped Project Workspace
              </h2>
              <p className="text-xs text-[var(--ng-text-muted)]">
                Projects inject isolated context &amp; guidelines only into chats assigned to that
                project.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  placeholder="Project Name (e.g., Apollo API Migration)"
                  className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)]"
                />
                <input
                  type="text"
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  placeholder="Short description..."
                  className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)]"
                />
              </div>
              <textarea
                rows={2}
                value={projInstr}
                onChange={(e) => setProjInstr(e.target.value)}
                placeholder="Project-specific rules or stack details (applied only when this project is active)..."
                className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)]"
              />
              <button
                type="submit"
                disabled={!projName.trim()}
                className="min-h-[40px] px-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45"
              >
                <Plus className="w-4 h-4" />
                <span>Create Project</span>
              </button>
            </form>
            </SectionCard>

            {projects.length === 0 ? (
              <EmptyStateCard
                icon={<FolderKanban className="w-5 h-5" />}
                title="No projects yet"
                description="Create a scoped project above to isolate system instructions and organize conversations."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((proj) => {
                  const isActive = activeProjectId === proj.id;
                  return (
                    <div
                      key={proj.id}
                      className={`rounded-2xl border p-4 space-y-3 ${
                        isActive
                          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-surface)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-display font-bold text-base text-[var(--ng-text)]">
                            {proj.name}
                          </h3>
                          {proj.description && (
                            <p className="text-xs text-[var(--ng-text-muted)] mt-0.5">
                              {proj.description}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void deleteProject(proj.id)}
                          aria-label={`Delete project ${proj.name}`}
                          className="p-1.5 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      {proj.instructions && (
                        <p className="text-xs text-[var(--ng-text-soft)] line-clamp-2 bg-[var(--ng-bg-elevated)] rounded-lg p-2 border border-[var(--ng-border)]">
                          {proj.instructions}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProjectId(isActive ? null : proj.id);
                          if (!isActive) setSection('chat');
                        }}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                          isActive
                            ? 'bg-[var(--ng-surface-2)] text-[var(--ng-text)]'
                            : 'bg-[var(--ng-accent)] text-[var(--ng-accent-fg)]'
                        }`}
                      >
                        {isActive && <Check className="w-3.5 h-3.5 text-[var(--ng-success)]" />}
                        <span>{isActive ? 'Active in Chat (Deactivate)' : 'Use in Chat'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Canvas Docs */}
        {tab === 'canvas' &&
          (canvasDocs.length === 0 ? (
            <EmptyStateCard
              icon={<FileCode2 className="w-5 h-5" />}
              title="No Canvas documents saved yet"
              description="Open Canvas Workspace to draft structured Markdown specs, technical notes, or AI-edited writing side by side."
              action={
                <button
                  type="button"
                  onClick={() => setSection('canvas')}
                  className="px-4 py-2 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
                >
                  Open Canvas Workspace
                </button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {canvasDocs.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl ng-card p-4 flex flex-col justify-between gap-3"
                >
                  <div>
                    <h3 className="font-display font-bold text-sm text-[var(--ng-text)] truncate">
                      {d.title}
                    </h3>
                    <p className="text-xs text-[var(--ng-text-muted)] line-clamp-3 mt-1">
                      {d.content || 'Empty document'}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[var(--ng-border)]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveCanvasId(d.id);
                        setSection('canvas');
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
                    >
                      Edit in Canvas
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteCanvasDoc(d.id)}
                      aria-label={`Delete ${d.title}`}
                      className="p-1.5 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
    </PageContainer>
  );
}
