import { useCallback, useEffect, useState } from 'react';
import {
  Flame,
  Gamepad2,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import {
  PageContainer,
  PageHeader,
  SegmentedTabs,
  type SegmentedTabItem,
} from '../components/common/WorkspaceUI.tsx';

type Player = 'X' | 'O';
type Board = (Player | null)[];
type GameMode = 'ai' | 'pvp';
type Difficulty = 'easy' | 'medium' | 'master';

const WINNING_COMBOS = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

// Offline Synthesized Web Audio Sound Effects
function playSynthesizedSound(type: 'move' | 'win' | 'tie' | 'click', enabled: boolean) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    const ctx = new AudioContextClass();

    if (type === 'move') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.15, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
    } else if (type === 'win') {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.09);
        gain.gain.setValueAtTime(0.18, ctx.currentTime + idx * 0.09);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + idx * 0.09 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ctx.currentTime + idx * 0.09);
        osc.stop(ctx.currentTime + idx * 0.09 + 0.2);
      });
    } else if (type === 'tie') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(260, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.2);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
    }
  } catch {
    // Audio context suspended or not allowed
  }
}

function checkWinner(board: Board): { winner: Player; line: number[] } | null {
  for (const combo of WINNING_COMBOS) {
    const [a, b, c] = combo;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a]!, line: combo };
    }
  }
  return null;
}

// Unbeatable Minimax AI algorithm for Master mode
function minimax(board: Board, depth: number, isMaximizing: boolean): number {
  const win = checkWinner(board);
  if (win?.winner === 'O') return 10 - depth;
  if (win?.winner === 'X') return depth - 10;
  if (!board.includes(null)) return 0;

  if (isMaximizing) {
    let maxEval = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = 'O';
        const evaluation = minimax(board, depth + 1, false);
        board[i] = null;
        maxEval = Math.max(maxEval, evaluation);
      }
    }
    return maxEval;
  } else {
    let minEval = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = 'X';
        const evaluation = minimax(board, depth + 1, true);
        board[i] = null;
        minEval = Math.min(minEval, evaluation);
      }
    }
    return minEval;
  }
}

function getBestAIMove(board: Board, difficulty: Difficulty): number {
  const available = board
    .map((val, idx) => (val === null ? idx : null))
    .filter((val) => val !== null) as number[];
  if (available.length === 0) return -1;

  if (difficulty === 'easy') {
    return available[Math.floor(Math.random() * available.length)];
  }

  if (difficulty === 'medium') {
    for (const idx of available) {
      board[idx] = 'O';
      if (checkWinner(board)?.winner === 'O') {
        board[idx] = null;
        return idx;
      }
      board[idx] = null;
    }
    for (const idx of available) {
      board[idx] = 'X';
      if (checkWinner(board)?.winner === 'X') {
        board[idx] = null;
        return idx;
      }
      board[idx] = null;
    }
    if (board[4] === null) return 4;
    return available[Math.floor(Math.random() * available.length)];
  }

  let bestScore = -Infinity;
  let bestMove = available[0];

  for (const idx of available) {
    board[idx] = 'O';
    const score = minimax(board, 0, false);
    board[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMove = idx;
    }
  }

  return bestMove;
}

export function TicTacToePage() {
  const [board, setBoard] = useState<Board>(Array(9).fill(null));
  const [turn, setTurn] = useState<Player>('X');
  const [gameMode, setGameMode] = useState<GameMode>('ai');
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [scores, setScores] = useState({ x: 0, o: 0, ties: 0 });
  const [streak, setStreak] = useState(0);

  const winInfo = checkWinner(board);
  const isTie = !winInfo && !board.includes(null);
  const isGameOver = Boolean(winInfo || isTie);

  const handleCellClick = useCallback(
    (index: number) => {
      if (board[index] || isGameOver || (gameMode === 'ai' && turn === 'O')) {
        return;
      }

      const nextBoard = [...board];
      nextBoard[index] = turn;
      setBoard(nextBoard);
      playSynthesizedSound('move', soundEnabled);

      const win = checkWinner(nextBoard);
      if (win) {
        playSynthesizedSound('win', soundEnabled);
        if (win.winner === 'X') {
          setScores((s) => ({ ...s, x: s.x + 1 }));
          setStreak((st) => st + 1);
        } else {
          setScores((s) => ({ ...s, o: s.o + 1 }));
          setStreak(0);
        }
        return;
      }

      if (!nextBoard.includes(null)) {
        playSynthesizedSound('tie', soundEnabled);
        setScores((s) => ({ ...s, ties: s.ties + 1 }));
        return;
      }

      setTurn(turn === 'X' ? 'O' : 'X');
    },
    [board, isGameOver, gameMode, turn, soundEnabled]
  );

  // Handle AI turn
  useEffect(() => {
    if (gameMode !== 'ai' || turn !== 'O' || isGameOver) return;

    const timer = setTimeout(() => {
      const bestMove = getBestAIMove([...board], difficulty);
      if (bestMove !== -1) {
        const nextBoard = [...board];
        nextBoard[bestMove] = 'O';
        setBoard(nextBoard);
        playSynthesizedSound('move', soundEnabled);

        const win = checkWinner(nextBoard);
        if (win) {
          playSynthesizedSound('tie', soundEnabled);
          setScores((s) => ({ ...s, o: s.o + 1 }));
          setStreak(0);
        } else if (!nextBoard.includes(null)) {
          playSynthesizedSound('tie', soundEnabled);
          setScores((s) => ({ ...s, ties: s.ties + 1 }));
        } else {
          setTurn('X');
        }
      }
    }, 340);

    return () => clearTimeout(timer);
  }, [board, difficulty, gameMode, isGameOver, turn, soundEnabled]);

  const resetGame = () => {
    setBoard(Array(9).fill(null));
    setTurn('X');
    playSynthesizedSound('move', soundEnabled);
  };

  const resetAllStats = () => {
    resetGame();
    setScores({ x: 0, o: 0, ties: 0 });
    setStreak(0);
  };

  const modeTabs: SegmentedTabItem<GameMode>[] = [
    { id: 'ai', label: 'Play vs AI', icon: <Gamepad2 className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
    { id: 'pvp', label: '2-Player Pass & Play', icon: <Users className="w-3.5 h-3.5 text-[var(--ng-cyan)]" /> },
  ];

  const diffTabs: SegmentedTabItem<Difficulty>[] = [
    { id: 'easy', label: 'Easy' },
    { id: 'medium', label: 'Medium' },
    { id: 'master', label: 'Master (Minimax)' },
  ];

  return (
    <PageContainer maxWidth="max-w-4xl" className="pb-20">
      <PageHeader
        eyebrow="100% Offline Arcade & Minimax AI"
        title="Offline Cyber Tic-Tac-Toe"
        description="Play against Minimax algorithms or pass & play with a friend — works offline anytime."
        icon={<WifiOff className="w-5 h-5" />}
        actions={
          <>
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="min-h-[40px] w-10 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)] inline-flex items-center justify-center transition-colors cursor-pointer"
              title={soundEnabled ? 'Mute Sound FX' : 'Enable Sound FX'}
              aria-label={soundEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[var(--ng-cyan)]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[var(--ng-text-soft)]" />
              )}
            </button>
            <button
              type="button"
              onClick={resetGame}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] text-[var(--ng-text)] text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[var(--ng-cyan)]" />
              <span>New Game</span>
            </button>
          </>
        }
      />

      {/* Mode & Difficulty Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedTabs
          items={modeTabs}
          activeId={gameMode}
          onChange={(next) => {
            setGameMode(next);
            resetGame();
          }}
          ariaLabel="Game mode"
        />

        {gameMode === 'ai' && (
          <SegmentedTabs
            items={diffTabs}
            activeId={difficulty}
            onChange={(next) => {
              setDifficulty(next);
              resetGame();
            }}
            ariaLabel="AI difficulty"
          />
        )}
      </div>

      {/* Scoreboard Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center tabular-nums">
        <div className="ng-card p-3.5 border-[var(--ng-cyan)]/35">
          <span className="text-[11px] font-semibold text-[var(--ng-cyan)] block">
            Player (X)
          </span>
          <span className="font-display text-2xl font-extrabold text-[var(--ng-text)]">
            {scores.x}
          </span>
        </div>
        <div className="ng-card p-3.5">
          <span className="text-[11px] font-semibold text-[var(--ng-text-soft)] block">Ties</span>
          <span className="font-display text-2xl font-extrabold text-[var(--ng-text)]">
            {scores.ties}
          </span>
        </div>
        <div className="ng-card p-3.5 border-[var(--ng-accent)]/35">
          <span className="text-[11px] font-semibold text-[var(--ng-accent)] block">
            {gameMode === 'ai' ? 'Cyber AI (O)' : 'Player (O)'}
          </span>
          <span className="font-display text-2xl font-extrabold text-[var(--ng-text)]">
            {scores.o}
          </span>
        </div>
        <div className="ng-card p-3.5 border-[var(--ng-warning)]/35">
          <span className="text-[11px] font-semibold text-[var(--ng-warning)] flex items-center justify-center gap-1">
            <Flame className="w-3.5 h-3.5" /> Streak
          </span>
          <span className="font-display text-2xl font-extrabold text-[var(--ng-warning)]">
            {streak}
          </span>
        </div>
      </div>

      {/* Turn & Status Banner */}
      <div className="flex justify-center">
        {winInfo ? (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--ng-success-soft)] border border-[var(--ng-success)]/45 text-[var(--ng-success)] font-bold text-sm">
            <Trophy className="w-4 h-4 shrink-0" />
            <span>
              {gameMode === 'ai'
                ? winInfo.winner === 'X'
                  ? 'Victory! You defeated the AI!'
                  : 'AI won this round! Try again.'
                : `Player ${winInfo.winner} Wins!`}
            </span>
          </div>
        ) : isTie ? (
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[var(--ng-border)] bg-[var(--ng-surface)] text-[var(--ng-text-muted)] font-semibold text-sm">
            <span>It&apos;s a Stalemate Draw!</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2 text-sm text-[var(--ng-text-muted)] font-medium">
            <span>Turn:</span>
            <span
              className={`font-bold ${
                turn === 'X' ? 'text-[var(--ng-cyan)]' : 'text-[var(--ng-accent)]'
              }`}
            >
              {turn === 'X'
                ? 'Player X'
                : gameMode === 'ai'
                  ? 'Cyber AI (Thinking...)'
                  : 'Player O'}
            </span>
          </div>
        )}
      </div>

      {/* Neon Tic-Tac-Toe Grid */}
      <div className="flex justify-center">
        <div
          className="p-3.5 rounded-3xl border border-[var(--ng-border-strong)] bg-[var(--ng-surface)]"
          style={{ boxShadow: 'var(--ng-shadow-md)' }}
        >
          <div className="grid grid-cols-3 gap-3 w-72 h-72 sm:w-84 sm:h-84">
            {board.map((cell, idx) => {
              const isWinningCell = winInfo?.line.includes(idx);
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleCellClick(idx)}
                  disabled={Boolean(cell || isGameOver || (gameMode === 'ai' && turn === 'O'))}
                  aria-label={`Square ${idx + 1}${cell ? `: ${cell}` : ''}`}
                  className={`relative flex items-center justify-center rounded-2xl transition-colors duration-150 text-4xl sm:text-5xl font-black select-none ${
                    isWinningCell
                      ? 'bg-[var(--ng-success-soft)] border-2 border-[var(--ng-success)]'
                      : cell
                        ? 'bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)]'
                        : 'bg-[var(--ng-bg-elevated)] border border-[var(--ng-border)] hover:bg-[var(--ng-surface-2)] hover:border-[var(--ng-border-strong)] cursor-pointer active:scale-95'
                  }`}
                >
                  {cell === 'X' && <span className="text-[var(--ng-cyan)]">✕</span>}
                  {cell === 'O' && <span className="text-[var(--ng-accent)]">◯</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={resetGame}
          className="min-h-[40px] px-6 py-2 rounded-xl bg-[var(--ng-accent)] hover:bg-[var(--ng-accent-hover)] text-[var(--ng-accent-fg)] font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          {isGameOver ? 'Play Again' : 'Restart Round'}
        </button>
        <button
          type="button"
          onClick={resetAllStats}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[var(--ng-surface)] hover:bg-[var(--ng-surface-2)] border border-[var(--ng-border)] text-[var(--ng-text-muted)] hover:text-[var(--ng-text)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap"
        >
          Reset All Stats
        </button>
      </div>
    </PageContainer>
  );
}
