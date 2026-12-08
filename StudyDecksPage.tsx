import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  GraduationCap,
  Layers,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { NextgenEnergyOrb } from '../components/common/NextgenEnergyOrb.tsx';
import {
  InlineBanner,
  PageContainer,
  PageHeader,
  SectionCard,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../components/common/WorkspaceUI.tsx';
import { useWorkspace } from '../contexts/AppContext.tsx';
import { useConnectivity } from '../contexts/ConnectivityContext.tsx';
import type { FlashcardRating, StudyFlashcard } from '../shared/chatTypes.ts';
import {
  calculateDeckStats,
  generateQuizOptionsForCard,
} from '../utils/workspaceExpansionLogic.ts';

type StudyMode = 'flip' | 'quiz' | 'manage';

function makeLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function StudyDecksPage() {
  const {
    studyDecks,
    activeStudyDeckId,
    setActiveStudyDeckId,
    createStudyDeck,
    updateStudyDeck,
    deleteStudyDeck,
    rateFlashcard,
    generateAndSaveStudyDeck,
    createStudyDeckFromConversation,
    conversations,
    addToast,
  } = useWorkspace();
  const { isOffline } = useConnectivity();

  const [mode, setMode] = useState<StudyMode>('flip');
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiSourceType, setAiSourceType] = useState<'topic' | 'conversation'>('topic');
  const [aiTopic, setAiTopic] = useState('');
  const [aiConvId, setAiConvId] = useState('');
  const [aiCardCount, setAiCardCount] = useState(8);
  const [aiGenerating, setAiGenerating] = useState(false);

  const [newDeckTitle, setNewDeckTitle] = useState('');
  const [newDeckTopic, setNewDeckTopic] = useState('');
  const [creatingEmptyDeck, setCreatingEmptyDeck] = useState(false);

  // Flip study state
  const [cardIndex, setCardIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswer, setQuizAnswer] = useState<string | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [quizAnsweredCount, setQuizAnsweredCount] = useState(0);
  const [quizFinished, setQuizFinished] = useState(false);

  // Card editor state
  const [cardFrontDraft, setCardFrontDraft] = useState('');
  const [cardBackDraft, setCardBackDraft] = useState('');
  const [cardExplanationDraft, setCardExplanationDraft] = useState('');

  const activeDeck = useMemo(
    () => studyDecks.find((d) => d.id === activeStudyDeckId) || studyDecks[0] || null,
    [studyDecks, activeStudyDeckId]
  );

  useEffect(() => {
    setCardIndex(0);
    setFlipped(false);
    setQuizIndex(0);
    setQuizAnswer(null);
    setQuizScore(0);
    setQuizAnsweredCount(0);
    setQuizFinished(false);
  }, [activeDeck?.id]);

  // Spacebar flip shortcut in Flip mode
  useEffect(() => {
    if (mode !== 'flip' || !activeDeck || activeDeck.cards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, activeDeck]);

  const persistentConversations = useMemo(
    () => conversations.filter((c) => !c.temporary && c.messageCount > 0),
    [conversations]
  );

  useEffect(() => {
    if (!aiConvId && persistentConversations.length > 0) {
      setAiConvId(persistentConversations[0].id);
    }
  }, [aiConvId, persistentConversations]);

  const deckStats = useMemo(
    () => (activeDeck ? calculateDeckStats(activeDeck) : null),
    [activeDeck]
  );

  const safeCardIndex = activeDeck && activeDeck.cards.length > 0 ? cardIndex % activeDeck.cards.length : 0;
  const currentFlipCard = activeDeck?.cards[safeCardIndex] ?? null;

  const safeQuizIndex = activeDeck && activeDeck.cards.length > 0 ? quizIndex % activeDeck.cards.length : 0;
  const currentQuizCard = activeDeck?.cards[safeQuizIndex] ?? null;
  const quizOptions = useMemo(
    () =>
      activeDeck && currentQuizCard
        ? generateQuizOptionsForCard(activeDeck, currentQuizCard)
        : [],
    [activeDeck, currentQuizCard]
  );

  const handleGenerateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiGenerating) return;
    if (isOffline) {
      addToast('error', 'AI deck generation requires an internet connection.');
      return;
    }

    setAiGenerating(true);
    try {
      if (aiSourceType === 'conversation') {
        if (!aiConvId) {
          addToast('error', 'Select a saved conversation first.');
          return;
        }
        await createStudyDeckFromConversation(aiConvId, aiCardCount);
      } else {
        if (!aiTopic.trim()) {
          addToast('error', 'Enter a study topic or paste source notes.');
          return;
        }
        await generateAndSaveStudyDeck({
          topic: aiTopic.trim(),
          cardCount: aiCardCount,
        });
      }
      setAiTopic('');
      setAiDrawerOpen(false);
      setMode('flip');
    } catch (err) {
      addToast('error', err instanceof Error ? err.message : 'Unable to generate study deck.');
    } finally {
      setAiGenerating(false);
    }
  };

  const handleCreateEmptyDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeckTitle.trim()) return;
    await createStudyDeck({
      title: newDeckTitle.trim(),
      topic: newDeckTopic.trim() || newDeckTitle.trim(),
      cards: [],
    });
    setNewDeckTitle('');
    setNewDeckTopic('');
    setCreatingEmptyDeck(false);
    setMode('manage');
  };

  const handleAddManualCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDeck || !cardFrontDraft.trim() || !cardBackDraft.trim()) return;
    const newCard: StudyFlashcard = {
      id: makeLocalId(),
      front: cardFrontDraft.trim(),
      back: cardBackDraft.trim(),
      hint: cardExplanationDraft.trim() || undefined,
      ease: 2.5,
      intervalDays: 0,
      repetitions: 0,
      nextReviewAt: new Date().toISOString(),
    };
    await updateStudyDeck(activeDeck.id, {
      cards: [...activeDeck.cards, newCard],
    });
    setCardFrontDraft('');
    setCardBackDraft('');
    setCardExplanationDraft('');
    addToast('success', 'Card added to deck.');
  };

  const handleRemoveCard = async (cardId: string) => {
    if (!activeDeck) return;
    await updateStudyDeck(activeDeck.id, {
      cards: activeDeck.cards.filter((c) => c.id !== cardId),
    });
  };

  const handleRateCard = async (rating: FlashcardRating) => {
    if (!activeDeck || !currentFlipCard) return;
    await rateFlashcard(activeDeck.id, currentFlipCard.id, rating);
    setFlipped(false);
    if (activeDeck.cards.length > 1) {
      setCardIndex((prev) => (prev + 1) % activeDeck.cards.length);
    }
  };

  const handleSelectQuizOption = (option: string) => {
    if (!currentQuizCard || quizAnswer !== null) return;
    setQuizAnswer(option);
    setQuizAnsweredCount((c) => c + 1);
    if (option.trim() === currentQuizCard.back.trim()) {
      setQuizScore((s) => s + 1);
    }
  };

  const handleNextQuizQuestion = () => {
    if (!activeDeck) return;
    if (safeQuizIndex + 1 >= activeDeck.cards.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((prev) => prev + 1);
      setQuizAnswer(null);
    }
  };

  const handleRestartQuiz = () => {
    setQuizIndex(0);
    setQuizAnswer(null);
    setQuizScore(0);
    setQuizAnsweredCount(0);
    setQuizFinished(false);
  };

  const modeTabs: SegmentedTabItem<StudyMode>[] = [
    { id: 'flip', label: 'Flip Cards', icon: <Layers className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
    { id: 'quiz', label: 'Quiz Mode', icon: <BookOpen className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
    {
      id: 'manage',
      label: 'Edit Cards',
      icon: <Plus className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />,
      badge: activeDeck?.cards.length ?? 0,
    },
  ];

  return (
    <PageContainer maxWidth="max-w-7xl">
      <PageHeader
        eyebrow="Active Recall & Offline Review"
        title="Flashcards & Study Decks"
        description="Build offline spaced-repetition decks manually or generate structured study cards from any topic or conversation."
        icon={<GraduationCap className="w-5 h-5" />}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setCreatingEmptyDeck((v) => !v)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-xs font-semibold text-[var(--ng-text)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>New Deck</span>
            </button>
            <button
              type="button"
              disabled={isOffline}
              onClick={() => setAiDrawerOpen((v) => !v)}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate with AI</span>
            </button>
          </div>
        }
      />

      {isOffline && (
        <InlineBanner
          tone="info"
          title="Offline Study Ready"
          message="All saved decks, Flip Card spaced repetition, Quiz Mode, and manual card editing work completely offline."
        />
      )}

      {creatingEmptyDeck && (
        <SectionCard>
          <form onSubmit={(e) => void handleCreateEmptyDeck(e)} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                Create Offline Study Deck
              </h2>
              <button
                type="button"
                onClick={() => setCreatingEmptyDeck(false)}
                aria-label="Close new deck form"
                className="p-1 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newDeckTitle}
                onChange={(e) => setNewDeckTitle(e.target.value)}
                placeholder="Deck title (e.g., Distributed Systems Basics)"
                aria-label="New deck title"
                className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
              />
              <input
                type="text"
                value={newDeckTopic}
                onChange={(e) => setNewDeckTopic(e.target.value)}
                placeholder="Subject or topic (optional)"
                aria-label="New deck topic"
                className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
              />
            </div>
            <button
              type="submit"
              disabled={!newDeckTitle.trim()}
              className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              Create Deck
            </button>
          </form>
        </SectionCard>
      )}

      {aiDrawerOpen && (
        <SectionCard>
          <form onSubmit={(e) => void handleGenerateDeck(e)} className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                Generate Study Deck with AI
              </h2>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(false)}
                aria-label="Close AI generator"
                className="p-1 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-text)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setAiSourceType('topic')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  aiSourceType === 'topic'
                    ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-text)] border border-[var(--ng-border-strong)]'
                    : 'bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)] border border-[var(--ng-border)]'
                }`}
              >
                From Topic / Notes
              </button>
              <button
                type="button"
                onClick={() => setAiSourceType('conversation')}
                disabled={persistentConversations.length === 0}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-40 ${
                  aiSourceType === 'conversation'
                    ? 'bg-[var(--ng-accent-soft)] text-[var(--ng-text)] border border-[var(--ng-border-strong)]'
                    : 'bg-[var(--ng-bg-elevated)] text-[var(--ng-text-muted)] border border-[var(--ng-border)]'
                }`}
              >
                From Saved Conversation ({persistentConversations.length})
              </button>
            </div>

            {aiSourceType === 'topic' ? (
              <textarea
                rows={3}
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Enter a topic or paste study notes (e.g., React Server Components, Organic Chemistry Functional Groups)..."
                aria-label="Study topic or notes"
                className="w-full rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3 text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
              />
            ) : (
              <select
                value={aiConvId}
                onChange={(e) => setAiConvId(e.target.value)}
                aria-label="Select conversation for study deck"
                className="w-full h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-sm text-[var(--ng-text)]"
              >
                {persistentConversations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title} ({c.messageCount} messages)
                  </option>
                ))}
              </select>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs text-[var(--ng-text-muted)]">
                <span>Cards:</span>
                <select
                  value={aiCardCount}
                  onChange={(e) => setAiCardCount(Number(e.target.value))}
                  className="h-9 px-2.5 rounded-lg border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] text-xs text-[var(--ng-text)] font-mono tabular-nums"
                >
                  {[4, 6, 8, 10, 12, 16].map((n) => (
                    <option key={n} value={n}>
                      {n} cards
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="submit"
                disabled={aiGenerating}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {aiGenerating ? (
                  <>
                    <NextgenEnergyOrb size={18} mode="thinking" />
                    <span>Generating Deck...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Generate Flashcards</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </SectionCard>
      )}

      {/* Main Split Workspace: Deck List + Active Deck Study View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Decks Library */}
        <div className="lg:col-span-4 space-y-3">
          <SectionCard className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-semibold text-sm text-[var(--ng-text)]">
                Saved Decks ({studyDecks.length})
              </h2>
            </div>

            {studyDecks.length === 0 ? (
              <p className="text-xs text-[var(--ng-text-muted)] py-4 text-center">
                No study decks yet. Create an offline deck or generate one with AI.
              </p>
            ) : (
              <div className="space-y-2 max-h-[55vh] overflow-y-auto ng-scrollbar pr-0.5">
                {studyDecks.map((deck) => {
                  const stats = calculateDeckStats(deck);
                  const selected = activeDeck?.id === deck.id;
                  return (
                    <div
                      key={deck.id}
                      className={`rounded-xl border p-3 transition-colors ${
                        selected
                          ? 'border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)]'
                          : 'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveStudyDeckId(deck.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer space-y-1"
                        >
                          <p className="font-display font-semibold text-sm text-[var(--ng-text)] truncate">
                            {deck.title}
                          </p>
                          <p className="text-[11px] text-[var(--ng-text-soft)] font-mono tabular-nums truncate">
                            {stats.total} cards · {stats.due} due · {stats.masteryPercent}% mastered
                          </p>
                        </button>
                        <button
                          type="button"
                          onClick={() => void deleteStudyDeck(deck.id)}
                          aria-label={`Delete deck ${deck.title}`}
                          className="p-1.5 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        {/* Right: Active Study Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {!activeDeck ? (
            <SectionCard className="py-12 text-center space-y-3">
              <GraduationCap className="w-8 h-8 text-[var(--ng-cyan)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--ng-text)]">
                Select or create a study deck to begin
              </p>
              <p className="text-xs text-[var(--ng-text-muted)] max-w-md mx-auto">
                Practice with spaced-repetition Flip Cards or test yourself with Multiple-Choice Quiz Mode.
              </p>
            </SectionCard>
          ) : (
            <SectionCard className="space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap border-b border-[var(--ng-border)] pb-3">
                <div className="min-w-0 space-y-0.5">
                  <h2 className="font-display font-bold text-base sm:text-lg text-[var(--ng-text)] truncate">
                    {activeDeck.title}
                  </h2>
                  {deckStats && (
                    <p className="text-xs text-[var(--ng-text-muted)] font-mono tabular-nums">
                      {activeDeck.topic} · {deckStats.total} cards · {deckStats.due} due ·{' '}
                      {deckStats.masteryPercent}% mastery
                    </p>
                  )}
                </div>

                <SegmentedTabs
                  items={modeTabs}
                  activeId={mode}
                  onChange={setMode}
                  ariaLabel="Study deck modes"
                />
              </div>

              {/* FLIP CARDS MODE */}
              {mode === 'flip' && (
                <div className="space-y-4">
                  {activeDeck.cards.length === 0 ? (
                    <div className="py-10 text-center space-y-3">
                      <p className="text-sm text-[var(--ng-text-muted)]">
                        This deck has no flashcards yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => setMode('manage')}
                        className="px-4 py-2 rounded-xl bg-[var(--ng-accent)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer"
                      >
                        Add Your First Card
                      </button>
                    </div>
                  ) : currentFlipCard ? (
                    <>
                      <div className="flex items-center justify-between text-xs text-[var(--ng-text-soft)] font-mono tabular-nums">
                        <span>
                          Card {safeCardIndex + 1} / {activeDeck.cards.length}
                        </span>
                        <span>Press Space or click card to flip</span>
                      </div>

                      <button
                        type="button"
                        data-testid="study-flip-card"
                        onClick={() => setFlipped((f) => !f)}
                        className="w-full min-h-[220px] rounded-2xl border border-[var(--ng-border-strong)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)]/70 p-6 flex flex-col items-center justify-center text-center gap-3 transition-colors cursor-pointer"
                      >
                        <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--ng-cyan)]">
                          {flipped ? 'Answer' : 'Prompt'}
                        </span>
                        <p className="text-base sm:text-lg font-display font-semibold text-[var(--ng-text)] max-w-xl leading-relaxed">
                          {flipped ? currentFlipCard.back : currentFlipCard.front}
                        </p>
                        {flipped && currentFlipCard.hint && (
                          <p className="text-xs text-[var(--ng-text-muted)] max-w-lg leading-relaxed pt-1 border-t border-[var(--ng-border)]">
                            {currentFlipCard.hint}
                          </p>
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            setFlipped(false);
                            setCardIndex((i) => (i - 1 + activeDeck.cards.length) % activeDeck.cards.length);
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                        >
                          Previous
                        </button>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleRateCard('again')}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-danger)]/45 bg-[var(--ng-danger-soft)] text-xs font-semibold text-[var(--ng-danger)] cursor-pointer whitespace-nowrap"
                          >
                            Again (10m)
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRateCard('good')}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-border-strong)] bg-[var(--ng-accent-soft)] text-xs font-semibold text-[var(--ng-text)] cursor-pointer whitespace-nowrap"
                          >
                            Good
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRateCard('easy')}
                            className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-success)]/45 bg-[var(--ng-success-soft)] text-xs font-semibold text-[var(--ng-success)] cursor-pointer whitespace-nowrap"
                          >
                            Easy
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setFlipped(false);
                            setCardIndex((i) => (i + 1) % activeDeck.cards.length);
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-xs font-medium text-[var(--ng-text)] cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    </>
                  ) : null}
                </div>
              )}

              {/* QUIZ MODE */}
              {mode === 'quiz' && (
                <div className="space-y-4">
                  {activeDeck.cards.length === 0 ? (
                    <div className="py-10 text-center text-sm text-[var(--ng-text-muted)]">
                      Add at least 2 cards to practice Multiple-Choice Quiz Mode.
                    </div>
                  ) : quizFinished ? (
                    <div className="py-8 text-center space-y-3">
                      <p className="text-xs font-mono uppercase tracking-wider text-[var(--ng-cyan)]">
                        Quiz Complete
                      </p>
                      <p className="text-2xl font-display font-bold text-[var(--ng-text)] font-mono tabular-nums">
                        {quizScore} / {activeDeck.cards.length} Correct
                      </p>
                      <button
                        type="button"
                        onClick={handleRestartQuiz}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Restart Quiz</span>
                      </button>
                    </div>
                  ) : currentQuizCard ? (
                    <>
                      <div className="flex items-center justify-between text-xs text-[var(--ng-text-soft)] font-mono tabular-nums">
                        <span>
                          Question {safeQuizIndex + 1} / {activeDeck.cards.length}
                        </span>
                        <span>
                          Score: {quizScore} / {quizAnsweredCount}
                        </span>
                      </div>

                      <div className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-4">
                        <p className="text-sm sm:text-base font-display font-semibold text-[var(--ng-text)]">
                          {currentQuizCard.front}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-2">
                        {quizOptions.map((option) => {
                          const isCorrectOption = option.trim() === currentQuizCard.back.trim();
                          const isChosen = quizAnswer === option;
                          let styleCls =
                            'border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)]';
                          if (quizAnswer !== null) {
                            if (isCorrectOption) {
                              styleCls =
                                'border-[var(--ng-success)] bg-[var(--ng-success-soft)] text-[var(--ng-text)]';
                            } else if (isChosen) {
                              styleCls =
                                'border-[var(--ng-danger)] bg-[var(--ng-danger-soft)] text-[var(--ng-text)]';
                            }
                          }
                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={quizAnswer !== null}
                              onClick={() => handleSelectQuizOption(option)}
                              className={`w-full text-left px-4 py-3 rounded-xl border text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-between gap-2 ${styleCls}`}
                            >
                              <span>{option}</span>
                              {quizAnswer !== null && isCorrectOption && (
                                <Check className="w-4 h-4 text-[var(--ng-success)] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {quizAnswer !== null && (
                        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--ng-border)] flex-wrap">
                          <p className="text-xs text-[var(--ng-text-muted)]">
                            {currentQuizCard.hint ||
                              (quizAnswer.trim() === currentQuizCard.back.trim()
                                ? 'Correct answer.'
                                : `Answer: ${currentQuizCard.back}`)}
                          </p>
                          <button
                            type="button"
                            onClick={handleNextQuizQuestion}
                            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {safeQuizIndex + 1 >= activeDeck.cards.length
                              ? 'Finish Quiz'
                              : 'Next Question'}
                          </button>
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              )}

              {/* EDIT / MANAGE CARDS MODE */}
              {mode === 'manage' && (
                <div className="space-y-4">
                  <form
                    onSubmit={(e) => void handleAddManualCard(e)}
                    className="rounded-xl border border-[var(--ng-border)] bg-[var(--ng-bg-elevated)] p-3.5 space-y-2.5"
                  >
                    <p className="text-xs font-semibold text-[var(--ng-text)]">
                      Add Card Offline
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={cardFrontDraft}
                        onChange={(e) => setCardFrontDraft(e.target.value)}
                        placeholder="Front / Question"
                        aria-label="Card front question"
                        className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs sm:text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                      />
                      <input
                        type="text"
                        value={cardBackDraft}
                        onChange={(e) => setCardBackDraft(e.target.value)}
                        placeholder="Back / Answer"
                        aria-label="Card back answer"
                        className="h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs sm:text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                      />
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={cardExplanationDraft}
                        onChange={(e) => setCardExplanationDraft(e.target.value)}
                        placeholder="Optional explanation or hint"
                        aria-label="Card explanation"
                        className="flex-1 h-10 px-3 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-xs sm:text-sm text-[var(--ng-text)] focus:outline-none focus:border-[var(--ng-border-strong)]"
                      />
                      <button
                        type="submit"
                        disabled={!cardFrontDraft.trim() || !cardBackDraft.trim()}
                        className="h-10 px-4 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Card</span>
                      </button>
                    </div>
                  </form>

                  <div className="divide-y divide-[var(--ng-border)]">
                    {activeDeck.cards.map((card, i) => (
                      <div
                        key={card.id}
                        className="py-2.5 flex items-start justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-[var(--ng-text)]">
                            {i + 1}. {card.front}
                          </p>
                          <p className="text-[var(--ng-text-muted)]">{card.back}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleRemoveCard(card.id)}
                          aria-label={`Remove card ${card.front}`}
                          className="p-1.5 rounded-lg text-[var(--ng-text-soft)] hover:text-[var(--ng-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </SectionCard>
          )}
        </div>
      </div>
    </PageContainer>
  );
}
