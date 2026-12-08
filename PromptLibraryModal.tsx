import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  PROMPT_CATEGORIES,
  PROMPT_LIBRARY_TEMPLATES,
  deleteUserPromptTemplate,
  extractTemplateVariables,
  filterPromptLibrary,
  interpolatePromptTemplate,
  loadUserPromptTemplates,
  saveUserPromptTemplate,
  type PromptCategory,
  type PromptLibraryTemplate,
  type UserPromptTemplate,
} from '../../utils/promptLibrary.ts';

// Templates are stored only on this device in localStorage (user text only; no keys, tokens, or server data).

interface PromptLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onInsertPrompt: (prompt: string) => void;
  onSendPrompt?: (prompt: string) => void;
  isOffline?: boolean;
  currentDraft?: string;
}

export const PromptLibraryModal = memo(function PromptLibraryModal({
  open,
  onClose,
  onInsertPrompt,
  onSendPrompt,
  isOffline = false,
  currentDraft,
}: PromptLibraryModalProps) {
  const [activeTab, setActiveTab] = useState<'library' | 'my-templates'>('library');
  const [selectedCategory, setSelectedCategory] = useState<'All' | PromptCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTemplate, setActiveTemplate] = useState<PromptLibraryTemplate | null>(null);
  const [variableValues, setVariableValues] = useState<Record<string, string>>({});

  // User templates state
  const [savedTemplates, setSavedTemplates] = useState<UserPromptTemplate[]>([]);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateText, setNewTemplateText] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setSavedTemplates(loadUserPromptTemplates());
      if (currentDraft && currentDraft.trim()) {
        setNewTemplateText(currentDraft.trim());
      }
    }
  }, [open, currentDraft]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeTemplate) {
          setActiveTemplate(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeTemplate, onClose]);

  const filteredTemplates = useMemo(
    () =>
      filterPromptLibrary(PROMPT_LIBRARY_TEMPLATES, {
        category: selectedCategory,
        query: searchQuery,
      }),
    [selectedCategory, searchQuery]
  );

  const templateVars = useMemo(
    () => (activeTemplate ? extractTemplateVariables(activeTemplate.template) : []),
    [activeTemplate]
  );

  const assembledPrompt = useMemo(() => {
    if (!activeTemplate) return '';
    return interpolatePromptTemplate(activeTemplate.template, variableValues);
  }, [activeTemplate, variableValues]);

  const handleSelectTemplate = (tpl: PromptLibraryTemplate) => {
    setActiveTemplate(tpl);
    setVariableValues({});
  };

  const handleInsert = () => {
    if (!assembledPrompt) return;
    onInsertPrompt(assembledPrompt);
    setActiveTemplate(null);
    onClose();
  };

  const handleSend = () => {
    if (!assembledPrompt || !onSendPrompt || isOffline) return;
    onSendPrompt(assembledPrompt);
    setActiveTemplate(null);
    onClose();
  };

  const handleSaveUserTemplate = () => {
    if (!newTemplateName.trim()) {
      setSaveError('Please enter a template name.');
      return;
    }
    if (!newTemplateText.trim()) {
      setSaveError('Please enter prompt text.');
      return;
    }
    const created = saveUserPromptTemplate(newTemplateName, newTemplateText);
    if (created) {
      setSavedTemplates(loadUserPromptTemplates());
      setNewTemplateName('');
      setNewTemplateText('');
      setSaveError(null);
    }
  };

  const handleDeleteUserTemplate = (id: string) => {
    deleteUserPromptTemplate(id);
    setSavedTemplates(loadUserPromptTemplates());
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Prompt Library"
      data-testid="prompt-library-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="ng-popover-enter w-full sm:max-w-2xl max-h-[88dvh] sm:max-h-[82vh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] overflow-hidden"
        style={{ boxShadow: 'var(--ng-shadow-lg)' }}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[var(--ng-border-strong)] mx-auto mt-2.5 shrink-0" />

        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--ng-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {activeTemplate ? (
              <button
                type="button"
                onClick={() => setActiveTemplate(null)}
                aria-label="Back to templates"
                className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer ng-press"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            ) : (
              <div className="w-9 h-9 rounded-xl bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] flex items-center justify-center text-[var(--ng-cyan)] shrink-0">
                <BookOpen className="w-4 h-4" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm sm:text-base text-[var(--ng-text)] truncate">
                {activeTemplate
                  ? activeTemplate.title
                  : activeTab === 'my-templates'
                    ? 'My Prompt Templates'
                    : 'Prompt Library'}
              </h2>
              <p className="text-xs text-[var(--ng-text-soft)] truncate">
                {activeTemplate
                  ? `${activeTemplate.category} · Fill variables before inserting`
                  : activeTab === 'my-templates'
                    ? 'Save, browse, and insert your custom prompts'
                    : 'Browse categorized templates and customize inputs'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Prompt Library"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)] cursor-pointer ng-press shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher (Visible when not customizing a template) */}
        {!activeTemplate && (
          <div className="flex border-b border-[var(--ng-border)] bg-[var(--ng-surface)] px-4 shrink-0">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'library'}
              onClick={() => setActiveTab('library')}
              data-testid="tab-prompt-library"
              className={`py-2.5 px-3 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'library'
                  ? 'border-[var(--ng-cyan)] text-[var(--ng-cyan)]'
                  : 'border-transparent text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Built-in Library</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'my-templates'}
              onClick={() => {
                setActiveTab('my-templates');
                setSavedTemplates(loadUserPromptTemplates());
              }}
              data-testid="tab-my-templates"
              className={`py-2.5 px-3 text-xs font-semibold border-b-2 -mb-px transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'my-templates'
                  ? 'border-[var(--ng-accent)] text-[var(--ng-accent)]'
                  : 'border-transparent text-[var(--ng-text-muted)] hover:text-[var(--ng-text)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>My Templates ({savedTemplates.length})</span>
            </button>
          </div>
        )}

        {/* Body */}
        {activeTab === 'my-templates' && !activeTemplate ? (
          /* User Templates Section */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Create Template Form */}
            <div className="p-4 border-b border-[var(--ng-border)] bg-[var(--ng-surface)]/50 space-y-3 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--ng-text)]">
                  Save New Prompt Template
                </span>
                <span className="text-[11px] text-[var(--ng-text-soft)]">
                  Stored on this device
                </span>
              </div>
              <div className="space-y-2">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => {
                    setNewTemplateName(e.target.value);
                    setSaveError(null);
                  }}
                  placeholder="Template Name (e.g. Code Review Checklist, Weekly Summary)"
                  data-testid="template-name-input"
                  className="w-full min-h-[40px] px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg)] text-xs sm:text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
                <textarea
                  rows={3}
                  value={newTemplateText}
                  onChange={(e) => {
                    setNewTemplateText(e.target.value);
                    setSaveError(null);
                  }}
                  placeholder="Prompt template text..."
                  data-testid="template-text-input"
                  className="w-full px-3 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg)] text-xs sm:text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)] resize-y"
                />
              </div>
              {saveError && (
                <p className="text-[11px] text-[var(--ng-danger)] font-medium">{saveError}</p>
              )}
              <div className="flex items-center justify-between">
                {currentDraft && currentDraft.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewTemplateText(currentDraft.trim());
                      setSaveError(null);
                    }}
                    className="text-[11px] text-[var(--ng-cyan)] hover:underline cursor-pointer"
                  >
                    Paste current message draft
                  </button>
                )}
                <button
                  type="button"
                  data-testid="save-template-btn"
                  onClick={handleSaveUserTemplate}
                  className="ml-auto min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 ng-press"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Save Template</span>
                </button>
              </div>
            </div>

            {/* List of Saved Templates */}
            <div className="flex-1 overflow-y-auto ng-scrollbar p-4 space-y-2.5">
              {savedTemplates.length === 0 ? (
                <div className="py-10 text-center space-y-2 text-[var(--ng-text-muted)]">
                  <FileText className="w-8 h-8 mx-auto opacity-40 text-[var(--ng-cyan)]" />
                  <p className="text-sm font-semibold text-[var(--ng-text)]">
                    No saved templates yet
                  </p>
                  <p className="text-xs text-[var(--ng-text-soft)] max-w-sm mx-auto">
                    Save reusable prompts above. Tap a template to insert it directly into your message input without auto-sending.
                  </p>
                </div>
              ) : (
                savedTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    data-testid={`user-template-item-${tpl.id}`}
                    className="p-3 sm:p-3.5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:border-[var(--ng-border-strong)] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--ng-text)] truncate">
                          {tpl.name}
                        </span>
                        <span className="text-[10px] text-[var(--ng-text-soft)]">
                          {new Date(tpl.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ng-text-muted)] line-clamp-2 leading-relaxed font-sans">
                        {tpl.text}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        data-testid={`use-template-btn-${tpl.id}`}
                        onClick={() => {
                          onInsertPrompt(tpl.text);
                          onClose();
                        }}
                        className="min-h-[34px] px-3 py-1.5 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer inline-flex items-center gap-1.5 ng-press"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
                        <span>Use</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`delete-template-btn-${tpl.id}`}
                        aria-label={`Delete template ${tpl.name}`}
                        onClick={() => handleDeleteUserTemplate(tpl.id)}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-xl text-[var(--ng-text-muted)] hover:text-[var(--ng-danger)] hover:bg-[var(--ng-danger-soft)] cursor-pointer ng-press"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : !activeTemplate ? (
          /* Built-in Library View */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {/* Search & Categories */}
            <div className="px-4 pt-3 pb-2.5 space-y-2.5 border-b border-[var(--ng-border)]/70 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--ng-text-soft)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search templates by task, skill, or keyword..."
                  aria-label="Search prompt templates"
                  className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                />
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto ng-scrollbar pb-1"
                role="tablist"
                aria-label="Prompt categories"
              >
                {PROMPT_CATEGORIES.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ng-press ${
                        active
                          ? 'bg-[var(--ng-accent-soft)] border border-[var(--ng-border-strong)] text-[var(--ng-text)]'
                          : 'border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] hover:bg-[var(--ng-surface-2)]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Template Grid */}
            <div className="flex-1 overflow-y-auto ng-scrollbar p-4">
              {filteredTemplates.length === 0 ? (
                <div className="py-10 text-center space-y-2">
                  <p className="text-sm font-medium text-[var(--ng-text)]">
                    No templates matched your search.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory('All');
                      setSearchQuery('');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--ng-border)] text-xs font-medium text-[var(--ng-cyan)] hover:bg-[var(--ng-surface-2)] cursor-pointer"
                  >
                    Reset filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredTemplates.map((tpl) => {
                    const vars = extractTemplateVariables(tpl.template);
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl)}
                        data-testid={`prompt-template-${tpl.id}`}
                        className="text-left p-3.5 rounded-2xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] hover:border-[var(--ng-border-strong)] transition-all cursor-pointer flex flex-col justify-between gap-2.5 ng-press"
                      >
                        <div className="space-y-1">
                          <div className="text-xs font-medium text-[var(--ng-cyan)]">
                            {tpl.category}
                          </div>
                          <h3 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                            {tpl.title}
                          </h3>
                          <p className="text-xs text-[var(--ng-text-muted)] line-clamp-2 leading-relaxed">
                            {tpl.description}
                          </p>
                        </div>

                        <div className="text-[11px] text-[var(--ng-text-soft)] tabular-nums">
                          {vars.length} {vars.length === 1 ? 'input field' : 'input fields'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Variable Substitution Form */
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto ng-scrollbar p-4 space-y-4">
              <p className="text-xs text-[var(--ng-text-muted)] leading-relaxed">
                {activeTemplate.description}
              </p>

              <div className="space-y-3">
                {templateVars.map((field) => (
                  <div key={field.key} className="space-y-1.5">
                    <label
                      htmlFor={`prompt-var-${field.key}`}
                      className="block text-xs font-semibold text-[var(--ng-text)]"
                    >
                      {field.label}
                    </label>
                    {field.multiline ? (
                      <textarea
                        id={`prompt-var-${field.key}`}
                        rows={3}
                        value={variableValues[field.key] ?? ''}
                        onChange={(e) =>
                          setVariableValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={field.placeholder}
                        className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] px-3 py-2.5 text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)] resize-y"
                      />
                    ) : (
                      <input
                        id={`prompt-var-${field.key}`}
                        type="text"
                        value={variableValues[field.key] ?? ''}
                        onChange={(e) =>
                          setVariableValues((prev) => ({
                            ...prev,
                            [field.key]: e.target.value,
                          }))
                        }
                        placeholder={field.placeholder}
                        className="w-full min-h-[44px] rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] px-3 py-2 text-sm text-[var(--ng-text)] placeholder:text-[var(--ng-text-soft)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                      />
                    )}
                  </div>
                ))}
              </div>

              {/* Live Preview */}
              <div className="space-y-1.5 pt-1">
                <div className="text-xs font-semibold text-[var(--ng-text-soft)]">
                  Prompt Preview
                </div>
                <pre className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg)] p-3 text-xs text-[var(--ng-text-muted)] whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto ng-scrollbar font-sans">
                  {assembledPrompt}
                </pre>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-3 border-t border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleInsert}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs sm:text-sm font-semibold text-[var(--ng-text)] cursor-pointer ng-press inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4 text-[var(--ng-cyan)]" />
                <span>Insert into Chat</span>
              </button>
              {onSendPrompt && (
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={handleSend}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer ng-press inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    backgroundImage: 'var(--ng-accent-gradient)',
                    boxShadow: 'var(--ng-accent-glow)',
                  }}
                >
                  <Send className="w-4 h-4" />
                  <span>Send Now</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
