import React, { useEffect, useRef, useState } from 'react';
import {
  Menu,
  X,
  Sparkles,
  Lock,
  Unlock,
  RotateCcw,
  UserX,
  Copy,
  Check,
  Crown,
  Eye,
  Volume2,
  VolumeX,
  LogOut,
  RotateCw,
} from 'lucide-react';
import { PlayerState } from '../../shared/ludoEngine.js';

export type PawnModelStyle = 'classic' | 'crown' | 'crystal' | 'totem';
export type GameTheme = 'normal' | 'spiderman' | 'batman' | 'ironman';

interface GameSidebarProps {
  pawnStyle: PawnModelStyle;
  onChangePawnStyle: (style: PawnModelStyle) => void;
  gameTheme: GameTheme;
  onChangeGameTheme: (theme: GameTheme) => void;
  soundMuted: boolean;
  onToggleSound: () => void;
  onRotateBoard: () => void;
  onExitMatch: () => void;
  mode: 'local' | 'online';
  onlineRoom: {
    roomId: string;
    hostSocketId: string;
    locked?: boolean;
    spectators: Array<{ id: string; name: string }>;
  } | null;
  players: PlayerState[];
  selfId: string | null;
  onToggleRoomLock: () => void;
  onRestartOnlineGame: () => void;
  onKickParticipant: (targetId: string) => void;
}

const PAWN_OPTIONS: Array<{ id: PawnModelStyle; label: string; subtitle: string; accent: string }> = [
  { id: 'classic', label: 'Classic', subtitle: 'Tournament', accent: '#99c323' },
  { id: 'crown', label: 'Royal Crown', subtitle: 'King Head', accent: '#facc15' },
  { id: 'crystal', label: 'Gem Obelisk', subtitle: 'Faceted Gem', accent: '#da2bf3' },
  { id: 'totem', label: 'Stone Totem', subtitle: 'Carved Idol', accent: '#38bdf8' },
];

function PawnEmblem({ style }: { style: PawnModelStyle }) {
  if (style === 'crown') {
    return (
      <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="16" cy="16" r="14" fill="#181c22" stroke="#facc15" strokeWidth="1.5" />
        <path d="M9 14 L11 8 L16 11 L21 8 L23 14 Z" fill="#facc15" />
        <circle cx="16" cy="17" r="3.5" fill="#e11d48" />
        <path d="M11 25 L13 19 L19 19 L21 25 Z" fill="#e11d48" />
      </svg>
    );
  }
  if (style === 'crystal') {
    return (
      <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="16" cy="16" r="14" fill="#1b1428" stroke="#da2bf3" strokeWidth="1.5" />
        <polygon points="16,6 21,12 16,17 11,12" fill="#da2bf3" stroke="#f8fafc" strokeWidth="0.9" />
        <path d="M11 25 L13.5 18 L18.5 18 L21 25 Z" fill="#9333ea" />
      </svg>
    );
  }
  if (style === 'totem') {
    return (
      <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="16" cy="16" r="14" fill="#131e29" stroke="#38bdf8" strokeWidth="1.5" />
        <rect x="11" y="7" width="10" height="7" rx="1.5" fill="#64748b" stroke="#d4af37" strokeWidth="1" />
        <rect x="9" y="15" width="14" height="5" rx="1" fill="#475569" />
        <rect x="10" y="21" width="12" height="4" rx="1" fill="#334155" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" className="w-6 h-6 shrink-0 drop-shadow">
      <circle cx="16" cy="16" r="14" fill="#1a2218" stroke="#99c323" strokeWidth="1.5" />
      <circle cx="16" cy="11" r="3.8" fill="#99c323" />
      <path d="M10.5 25 L13.5 15.5 L18.5 15.5 L21.5 25 Z" fill="#99c323" />
    </svg>
  );
}

const UNSELECTED_CARD_CLASS =
  'bg-[#020100]/45 border-[#f6f8f9]/10 opacity-70 hover:opacity-100 hover:border-[#f6f8f9]/30';

const THEME_OPTIONS: Array<{
  id: GameTheme;
  label: string;
  subtitle: string;
  accent: string;
  activeClass: string;
}> = [
  {
    id: 'normal',
    label: 'Normal',
    subtitle: 'Classic Gold',
    accent: '#d4af37',
    activeClass: 'bg-gradient-to-br from-[#262c33] via-[#181c22] to-[#020100] border-[#d4af37] shadow-lg shadow-[#d4af37]/30 ring-1 ring-[#d4af37]/50',
  },
  {
    id: 'spiderman',
    label: 'Spider-Man',
    subtitle: 'Web Arena',
    accent: '#ef4444',
    activeClass: 'bg-gradient-to-br from-[#991b1b] via-[#4c1d3d] to-[#1d4ed8] border-[#ef4444] shadow-lg shadow-[#ef4444]/35 ring-1 ring-[#60a5fa]/50',
  },
  {
    id: 'batman',
    label: 'Batman',
    subtitle: 'Dark Knight',
    accent: '#facc15',
    activeClass: 'bg-gradient-to-br from-[#1f2430] via-[#111318] to-[#050608] border-[#facc15] shadow-lg shadow-[#facc15]/30 ring-1 ring-[#facc15]/50',
  },
  {
    id: 'ironman',
    label: 'Iron Man',
    subtitle: 'Stark Tech',
    accent: '#38bdf8',
    activeClass: 'bg-gradient-to-br from-[#991b1b] via-[#7c2d12] to-[#164e63] border-[#38bdf8] shadow-lg shadow-[#38bdf8]/35 ring-1 ring-[#f59e0b]/50',
  },
];

function ThemeEmblem({ theme }: { theme: GameTheme }) {
  if (theme === 'spiderman') {
    return (
      <svg viewBox="0 0 36 36" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="18" cy="18" r="16" fill="#b91c1c" stroke="#60a5fa" strokeWidth="1.5" />
        <path d="M7 14 L15 17 L13 22 Z" fill="#f8fafc" stroke="#09090b" strokeWidth="1.4" />
        <path d="M29 14 L21 17 L23 22 Z" fill="#f8fafc" stroke="#09090b" strokeWidth="1.4" />
      </svg>
    );
  }
  if (theme === 'batman') {
    return (
      <svg viewBox="0 0 36 36" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="18" cy="18" r="16" fill="#facc15" stroke="#09090b" strokeWidth="1.5" />
        <path
          d="M18 24 L15 21 L7 23 L10 17 L5 14 L13 15 L15.5 11 L17 14 L19 14 L20.5 11 L23 15 L31 14 L26 17 L29 23 L21 21 Z"
          fill="#09090b"
        />
      </svg>
    );
  }
  if (theme === 'ironman') {
    return (
      <svg viewBox="0 0 36 36" className="w-6 h-6 shrink-0 drop-shadow">
        <circle cx="18" cy="18" r="16" fill="#7f1d1d" stroke="#f59e0b" strokeWidth="2" />
        <circle cx="18" cy="18" r="10" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2" />
        <circle cx="18" cy="18" r="4.5" fill="#e0f2fe" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" className="w-6 h-6 shrink-0 drop-shadow">
      <circle cx="18" cy="18" r="16" fill="#181c22" stroke="#d4af37" strokeWidth="1.8" />
      <polygon
        points="18,7 21,14 28,14 22.5,18.5 24.5,26 18,21.5 11.5,26 13.5,18.5 8,14 15,14"
        fill="#d4af37"
      />
    </svg>
  );
}

export const GameSidebar: React.FC<GameSidebarProps> = ({
  pawnStyle,
  onChangePawnStyle,
  gameTheme,
  onChangeGameTheme,
  soundMuted,
  onToggleSound,
  onRotateBoard,
  onExitMatch,
  mode,
  onlineRoom,
  players,
  selfId,
  onToggleRoomLock,
  onRestartOnlineGame,
  onKickParticipant,
}) => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const isHost = Boolean(onlineRoom && selfId && onlineRoom.hostSocketId === selfId);

  // Minimize menu when clicking anywhere outside the menu bar/panel
  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleOutside);
    return () => document.removeEventListener('pointerdown', handleOutside);
  }, [open]);

  const copyLink = () => {
    if (!onlineRoom) return;
    navigator.clipboard.writeText(`${window.location.origin}/?room=${onlineRoom.roomId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div ref={containerRef}>
      {/* Menu Toggle Button on the Top-Right */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="fixed right-2.5 lg:right-3 top-2.5 lg:top-3 z-30 flex items-center gap-2 px-3 py-2 rounded-xl liquid-glass-pill border border-[#da2bf3]/40 text-[#f6f8f9] hover:border-[#da2bf3] transition cursor-pointer text-xs font-semibold"
        title="Menu"
      >
        <Menu className="w-4 h-4 text-[#da2bf3]" />
        <span>Menu</span>
      </button>

      {/* Slide-out Liquid Glass Menu Panel on the Right Side */}
      {open && (
        <aside className="fixed right-2.5 lg:right-3 top-14 lg:top-16 z-30 w-72 max-h-[calc(100dvh-6rem)] overflow-y-auto modern-scroll rounded-2xl liquid-glass p-4 space-y-4 text-[#f6f8f9]">
          <div className="flex items-center justify-between border-b border-[#f6f8f9]/10 pb-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[#99c323] flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> Menu
            </span>
            <button
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-[#020100]/40 text-[#f6f8f9]/70 hover:text-[#f6f8f9] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Sound Effects & Exit Match Row */}
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={onToggleSound}
              className="liquid-glass-pill flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-[#f6f8f9]/15 hover:border-[#99c323]/60 text-xs font-semibold transition cursor-pointer"
            >
              {soundMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Volume2 className="w-4 h-4 text-[#99c323] shrink-0" />
              )}
              <span>{soundMuted ? 'Muted' : 'Sound'}</span>
            </button>

            <button
              onClick={onExitMatch}
              className="liquid-glass-pill flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-rose-500/20 border border-rose-500/35 hover:bg-rose-500/30 text-rose-200 text-xs font-semibold transition cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Exit Match</span>
            </button>
          </div>

          {/* Rotate Board by 360° / playerCount */}
          <button
            onClick={onRotateBoard}
            className="liquid-glass-pill w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#f6f8f9]/15 hover:border-[#da2bf3]/60 text-xs font-semibold transition cursor-pointer"
          >
            <RotateCw className="w-4 h-4 text-[#da2bf3]" />
            <span>Rotate Board</span>
          </button>

          {/* Game Theme Selector */}
          <div>
            <p className="text-[11px] font-semibold text-[#f6f8f9]/80 mb-1.5">Game Theme</p>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_OPTIONS.map((t) => {
                const active = gameTheme === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => onChangeGameTheme(t.id)}
                    className={`relative overflow-hidden flex items-center gap-2 p-1.5 rounded-xl border text-left transition cursor-pointer ${
                      active ? t.activeClass : UNSELECTED_CARD_CLASS
                    }`}
                  >
                    <ThemeEmblem theme={t.id} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#f6f8f9] leading-tight truncate">
                        {t.label}
                      </div>
                      <div
                        className="text-[9px] font-medium leading-tight mt-0.5 truncate"
                        style={{ color: t.accent }}
                      >
                        {t.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Select Pawn (strictly for Normal theme; locked to Classic on superhero themes) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <p className="text-[11px] font-semibold text-[#f6f8f9]/80">Select Pawn</p>
              {gameTheme !== 'normal' && (
                <span className="text-[9px] text-[#facc15]/80 flex items-center gap-1 font-medium">
                  <Lock className="w-2.5 h-2.5" /> Normal theme only
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PAWN_OPTIONS.map((opt) => {
                const locked = gameTheme !== 'normal';
                const active = locked ? opt.id === 'classic' : pawnStyle === opt.id;
                return (
                  <button
                    key={opt.id}
                    disabled={locked}
                    onClick={() => onChangePawnStyle(opt.id)}
                    className={`flex items-center gap-2 p-1.5 rounded-xl border text-left transition ${
                      locked ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                    } ${
                      active
                        ? 'bg-gradient-to-br from-[#262c33] via-[#1a1d28] to-[#131696]/70 border-[#da2bf3] shadow-md shadow-[#da2bf3]/25 ring-1 ring-[#da2bf3]/40'
                        : UNSELECTED_CARD_CLASS
                    }`}
                  >
                    <PawnEmblem style={opt.id} />
                    <div className="min-w-0">
                      <div className="text-[11px] font-extrabold text-[#f6f8f9] leading-tight truncate">
                        {opt.label}
                      </div>
                      <div
                        className="text-[9px] font-medium leading-tight mt-0.5 truncate"
                        style={{ color: opt.accent }}
                      >
                        {opt.subtitle}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Online Room Management */}
          {mode === 'online' && onlineRoom && (
            <div className="border-t border-[#f6f8f9]/10 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#f6f8f9]/80">Room Management</span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#020100]/60 text-[#99c323] border border-[#99c323]/30">
                  {onlineRoom.roomId}
                </span>
              </div>

              <button
                onClick={copyLink}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl bg-[#131696] hover:brightness-110 text-[#f6f8f9] text-xs font-semibold transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#99c323]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Invite Link Copied!' : 'Copy Invite Link'}
              </button>

              {isHost && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={onToggleRoomLock}
                    className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      onlineRoom.locked
                        ? 'bg-[#da2bf3]/20 border-[#da2bf3] text-[#f6f8f9]'
                        : 'bg-[#020100]/40 border-[#f6f8f9]/15 text-[#f6f8f9]/85 hover:border-[#f6f8f9]/40'
                    }`}
                  >
                    {onlineRoom.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                    {onlineRoom.locked ? 'Locked' : 'Lock Room'}
                  </button>

                  <button
                    onClick={onRestartOnlineGame}
                    className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl bg-[#99c323]/20 hover:bg-[#99c323]/30 border border-[#99c323]/40 text-[#99c323] text-xs font-semibold transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restart
                  </button>
                </div>
              )}

              {/* Participants list with host kick controls */}
              <div className="space-y-1.5">
                <p className="text-[11px] text-[#f6f8f9]/60 font-medium">Players ({players.length})</p>
                {players.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#020100]/40 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.colorHex }} />
                      <span className="truncate">{p.name}</span>
                      {p.id === onlineRoom.hostSocketId && <Crown className="w-3 h-3 text-[#99c323] shrink-0" />}
                    </div>
                    {isHost && p.id !== selfId && (
                      <button
                        onClick={() => onKickParticipant(p.id)}
                        className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                        title={`Remove ${p.name}`}
                      >
                        <UserX className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                {onlineRoom.spectators.length > 0 && (
                  <>
                    <p className="text-[11px] text-[#f6f8f9]/60 font-medium pt-1 flex items-center gap-1">
                      <Eye className="w-3 h-3 text-[#da2bf3]" /> Spectators ({onlineRoom.spectators.length})
                    </p>
                    {onlineRoom.spectators.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#020100]/40 text-xs"
                      >
                        <span className="truncate">{s.name}</span>
                        {isHost && (
                          <button
                            onClick={() => onKickParticipant(s.id)}
                            className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                            title={`Remove ${s.name}`}
                          >
                            <UserX className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
};
