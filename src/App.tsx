import React, { useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import confetti from 'canvas-confetti';
import {
  Dices,
  Trophy,
  Heart,
  Eye,
  Bot,
  WifiOff,
} from 'lucide-react';
import {
  GameState,
  PlayerInput,
  createInitialGameState,
  applyRollDice,
  applyMoveToken,
  chooseAIToken,
} from '../shared/ludoEngine.js';
import { LudoBoard3D } from './components/LudoBoard3D';
import { LobbyAndMenu, OnlineRoomInfo } from './components/LobbyAndMenu';
import { OnlineOverlay, ReactionBubble } from './components/OnlineOverlay';
import { GameSidebar, PawnModelStyle, GameTheme } from './components/GameSidebar';
import { useVoiceChat, VoiceParticipant } from './hooks/useVoiceChat';
import { P2PRoomClient } from './services/p2pRoomClient';
import { sound } from './utils/sound';

type AppMode = 'menu' | 'local' | 'online';

const LOCAL_SESSION_KEY = 'ludo3d_local_session';
const ONLINE_SESSION_KEY = 'ludo3d_online_session';
const CLIENT_ID_KEY = 'ludo3d_client_id';

function getOrCreateClientId(): string {
  let cid = localStorage.getItem(CLIENT_ID_KEY);
  if (!cid) {
    cid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(CLIENT_ID_KEY, cid);
  }
  return cid;
}

export default function App() {
  const initialRoomCode =
    new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '';

  const [mode, setMode] = useState<AppMode>('menu');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isRollingAnim, setIsRollingAnim] = useState(false);
  const [pawnStyle, setPawnStyle] = useState<PawnModelStyle>('classic');
  const [gameTheme, setGameTheme] = useState<GameTheme>('normal');
  const [boardRotationDeg, setBoardRotationDeg] = useState(0);
  const [soundMuted, setSoundMuted] = useState(false);
  const [connectionLost, setConnectionLost] = useState(false);

  // Online state (uses PeerJS WebRTC P2P by default for 100% serverless Vercel support, or Socket.IO if VITE_SERVER_URL is set)
  const socketRef = useRef<Socket | P2PRoomClient | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [onlineRole, setOnlineRole] = useState<'player' | 'spectator' | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<(OnlineRoomInfo & { gameState?: GameState | null; voiceParticipants?: VoiceParticipant[] }) | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [reactions, setReactions] = useState<ReactionBubble[]>([]);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cheerBanner, setCheerBanner] = useState<string | null>(null);

  const voice = useVoiceChat(
    socketRef.current,
    onlineRole,
    onlineRoom?.voiceParticipants || []
  );

  const ensureSocket = useCallback(() => {
    if (socketRef.current) return socketRef.current;
    const serverUrl = import.meta.env.VITE_SERVER_URL;
    const s: Socket | P2PRoomClient = serverUrl
      ? io(serverUrl, { reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 1000 })
      : new P2PRoomClient();
    socketRef.current = s;

    s.on('connect', () => {
      setSelfId(s.id || null);
      setConnectionLost(false);
      // Auto-reconnect to saved online room after refresh or internet drop
      const savedRaw = localStorage.getItem(ONLINE_SESSION_KEY);
      if (savedRaw) {
        try {
          const saved = JSON.parse(savedRaw);
          if (saved?.roomId && saved?.clientId) {
            s.emit(
              'reconnect_room',
              { roomId: saved.roomId, clientId: saved.clientId },
              (res: { ok: boolean; role?: 'player' | 'spectator'; selfId?: string; room?: OnlineRoomInfo & { gameState?: GameState | null } }) => {
                if (res.ok && res.room) {
                  setOnlineRole(res.role || saved.role);
                  setSelfId(res.selfId || s.id || null);
                  setOnlineRoom(res.room);
                  if (res.room.status === 'PLAYING' && res.room.gameState) {
                    setGameState(res.room.gameState);
                    setMode('online');
                  }
                } else {
                  localStorage.removeItem(ONLINE_SESSION_KEY);
                }
              }
            );
          }
        } catch {
          localStorage.removeItem(ONLINE_SESSION_KEY);
        }
      }
    });

    s.on('disconnect', () => {
      if (localStorage.getItem(ONLINE_SESSION_KEY)) {
        setConnectionLost(true);
      }
    });

    s.on('room_update', (room) => {
      setOnlineRoom(room);
      if (room.status === 'PLAYING' && room.gameState) {
        setGameState(room.gameState);
        setMode('online');
      }
    });

    s.on('dice_rolled', ({ playerId, room }) => {
      sound.playDiceRoll();
      setIsRollingAnim(true);
      setTimeout(() => {
        setIsRollingAnim(false);
        const gs = room.gameState as GameState | null;
        if (
          gs &&
          playerId === s.id &&
          gs.phase === 'MOVE' &&
          gs.validTokenIndices.length === 1
        ) {
          // Auto-move when only one pawn can move
          s.emit('move_token', { tokenIndex: gs.validTokenIndices[0] });
        }
      }, 650);
      setOnlineRoom(room);
      if (room.gameState) setGameState(room.gameState);
    });

    s.on('token_moved', ({ captured, reachedHome, room }) => {
      if (captured?.length > 0) sound.playCapture();
      else if (reachedHome) sound.playHome();
      else sound.playHop();

      setOnlineRoom(room);
      if (room.gameState) setGameState(room.gameState);
    });

    s.on('reaction_received', (bubble: ReactionBubble) => {
      sound.playReaction();
      setReactions((prev) => [...prev.slice(-6), bubble]);
      setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== bubble.id));
      }, 2800);
    });

    s.on('player_cheered', ({ targetPlayerName, cheererName, room }) => {
      sound.playReaction();
      setOnlineRoom(room);
      if (room.gameState) setGameState(room.gameState);
      setCheerBanner(`${cheererName} cheered for ${targetPlayerName}! ♥`);
      setTimeout(() => setCheerBanner(null), 2600);
    });

    s.on('kicked_from_room', () => {
      localStorage.removeItem(ONLINE_SESSION_KEY);
      setOnlineError('You were removed from the room by the host.');
      setOnlineRoom(null);
      setOnlineRole(null);
      setGameState(null);
      setMode('menu');
    });

    return s;
  }, []);

  // Restore saved local or online session on initial load / refresh
  useEffect(() => {
    const savedOnline = localStorage.getItem(ONLINE_SESSION_KEY);
    if (savedOnline && !initialRoomCode) {
      ensureSocket();
      return;
    }

    const savedLocal = localStorage.getItem(LOCAL_SESSION_KEY);
    if (savedLocal && !initialRoomCode) {
      try {
        const parsed = JSON.parse(savedLocal);
        const gs = parsed?.gameState;
        if (
          gs &&
          Array.isArray(gs.players) &&
          gs.players.length >= 2 &&
          gs.phase !== 'GAME_OVER' &&
          typeof gs.currentPlayerIndex === 'number' &&
          gs.players[gs.currentPlayerIndex]
        ) {
          setGameState(gs);
          if (parsed.gameTheme) {
            setGameTheme(parsed.gameTheme);
            setPawnStyle(parsed.gameTheme === 'normal' && parsed.pawnStyle ? parsed.pawnStyle : 'classic');
          } else if (parsed.pawnStyle) {
            setPawnStyle(parsed.pawnStyle);
          }
          setMode('local');
        } else {
          localStorage.removeItem(LOCAL_SESSION_KEY);
        }
      } catch {
        localStorage.removeItem(LOCAL_SESSION_KEY);
      }
    }
  }, [ensureSocket, initialRoomCode]);

  // Persist local/offline game state automatically
  useEffect(() => {
    if (mode === 'local' && gameState) {
      if (gameState.phase === 'GAME_OVER') {
        localStorage.removeItem(LOCAL_SESSION_KEY);
      } else {
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ gameState, pawnStyle, gameTheme }));
      }
    }
  }, [mode, gameState, pawnStyle, gameTheme]);

  // Cleanup socket on unmount
  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
    };
  }, []);

  // Confetti when game finishes
  useEffect(() => {
    if (gameState?.phase === 'GAME_OVER') {
      sound.playHome();
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 } });
    }
  }, [gameState?.phase]);

  // Local AI Turn Automation
  useEffect(() => {
    if (mode !== 'local' || !gameState || gameState.phase === 'GAME_OVER') return;
    const current = gameState.players[gameState.currentPlayerIndex];
    if (!current?.isAI) return;

    if (gameState.phase === 'ROLL') {
      const t = setTimeout(() => {
        sound.playDiceRoll();
        setIsRollingAnim(true);
        const { state } = applyRollDice(gameState);
        setTimeout(() => {
          setIsRollingAnim(false);
          setGameState(state);
        }, 650);
      }, 550);
      return () => clearTimeout(t);
    }

    if (gameState.phase === 'MOVE') {
      const t = setTimeout(() => {
        const chosen = chooseAIToken(gameState);
        if (chosen !== null) {
          const res = applyMoveToken(gameState, chosen);
          if (res.captured.length > 0) sound.playCapture();
          else if (res.reachedHome) sound.playHome();
          else sound.playHop();
          setGameState(res.state);
        }
      }, 600);
      return () => clearTimeout(t);
    }
  }, [mode, gameState]);

  const handleStartLocalGame = (players: PlayerInput[]) => {
    const initial = createInitialGameState(players);
    setGameState(initial);
    setMode('local');
  };

  const handleCreateOnlineRoom = (name: string, colorId: string) => {
    setOnlineError(null);
    const clientId = getOrCreateClientId();
    const s = ensureSocket();
    s.emit('create_room', { name, colorId, clientId }, (res: { ok: boolean; roomId?: string; error?: string; role?: 'player'; selfId?: string; room?: OnlineRoomInfo }) => {
      if (!res.ok) {
        setOnlineError(res.error || 'Could not create room');
        return;
      }
      if (res.roomId) {
        localStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ roomId: res.roomId, clientId, role: 'player' }));
      }
      setOnlineRole(res.role || 'player');
      setSelfId(res.selfId || s.id || null);
      if (res.room) setOnlineRoom(res.room);
    });
  };

  const handleJoinOnlineRoom = (roomId: string, name: string, colorId: string, asSpectator: boolean) => {
    setOnlineError(null);
    const clientId = getOrCreateClientId();
    const s = ensureSocket();
    s.emit(
      'join_room',
      { roomId, name, colorId, asSpectator, clientId },
      (res: { ok: boolean; roomId?: string; error?: string; role?: 'player' | 'spectator'; selfId?: string; room?: OnlineRoomInfo & { gameState?: GameState | null } }) => {
        if (!res.ok) {
          setOnlineError(res.error || 'Failed to join room');
          return;
        }
        const resolvedRole = res.role || (asSpectator ? 'spectator' : 'player');
        if (res.roomId) {
          localStorage.setItem(ONLINE_SESSION_KEY, JSON.stringify({ roomId: res.roomId, clientId, role: resolvedRole }));
        }
        setOnlineRole(resolvedRole);
        setSelfId(res.selfId || s.id || null);
        if (res.room) {
          setOnlineRoom(res.room);
          if (res.room.status === 'PLAYING' && res.room.gameState) {
            setGameState(res.room.gameState);
            setMode('online');
          }
        }
      }
    );
  };

  const handleUpdateLobbyPlayer = (name: string, colorId: string, teamId?: string | null) => {
    socketRef.current?.emit('update_lobby_player', { name, colorId, teamId });
  };

  const handleToggleTeamUp = () => {
    socketRef.current?.emit('toggle_teamup');
  };

  const handleStartOnlineGame = () => {
    socketRef.current?.emit('start_game');
  };

  const handleLeaveGame = () => {
    localStorage.removeItem(LOCAL_SESSION_KEY);
    localStorage.removeItem(ONLINE_SESSION_KEY);
    setConnectionLost(false);
    if (socketRef.current || onlineRoom) {
      voice.leaveVoice();
      socketRef.current?.disconnect();
      socketRef.current = null;
      setOnlineRoom(null);
      setOnlineRole(null);
      setOnlineError(null);
    }
    setGameState(null);
    setMode('menu');
  };

  const handleChangeGameTheme = (theme: GameTheme) => {
    setGameTheme(theme);
    if (theme !== 'normal') {
      setPawnStyle('classic');
    }
  };

  const handleRotateBoard = () => {
    if (!gameState) return;
    const stepDeg = 360 / Math.max(2, gameState.players.length);
    setBoardRotationDeg((prev) => prev + stepDeg);
  };

  const handleRollDice = () => {
    if (!gameState || gameState.phase !== 'ROLL' || isRollingAnim) return;
    if (mode === 'online') {
      socketRef.current?.emit('roll_dice');
      return;
    }

    const current = gameState.players[gameState.currentPlayerIndex];
    if (current.isAI) return;
    sound.playDiceRoll();
    setIsRollingAnim(true);
    const { state } = applyRollDice(gameState);
    setTimeout(() => {
      setIsRollingAnim(false);
      if (state.phase === 'MOVE' && state.validTokenIndices.length === 1) {
        const res = applyMoveToken(state, state.validTokenIndices[0]);
        if (res.captured.length > 0) sound.playCapture();
        else if (res.reachedHome) sound.playHome();
        else sound.playHop();
        setGameState(res.state);
      } else {
        setGameState(state);
      }
    }, 650);
  };

  const handleSelectToken = (tokenIndex: number) => {
    if (!gameState || gameState.phase !== 'MOVE' || isRollingAnim) return;
    if (mode === 'online') {
      socketRef.current?.emit('move_token', { tokenIndex });
      return;
    }
    const current = gameState.players[gameState.currentPlayerIndex];
    if (current.isAI) return;
    const res = applyMoveToken(gameState, tokenIndex);
    if (res.captured.length > 0) sound.playCapture();
    else if (res.reachedHome) sound.playHome();
    else sound.playHop();
    setGameState(res.state);
  };

  const handleSendReaction = (emoji: string) => {
    socketRef.current?.emit('send_reaction', { emoji }, (res: { ok: boolean; cooldownMs?: number; remainingMs?: number }) => {
      if (res.ok && res.cooldownMs) {
        setCooldownUntil(Date.now() + res.cooldownMs);
      } else if (!res.ok && res.remainingMs) {
        setCooldownUntil(Date.now() + res.remainingMs);
      }
    });
  };

  const handleCheerPlayer = (targetPlayerId: string) => {
    socketRef.current?.emit('cheer_player', { targetPlayerId });
  };

  const handleToggleRoomLock = () => {
    socketRef.current?.emit('toggle_room_lock');
  };

  const handleRestartOnlineGame = () => {
    socketRef.current?.emit('restart_game');
  };

  const handleKickParticipant = (targetId: string) => {
    socketRef.current?.emit('kick_participant', { targetId });
  };

  const toggleSound = () => {
    sound.muted = !soundMuted;
    setSoundMuted(!soundMuted);
  };

  if (mode === 'menu' || !gameState) {
    return (
      <LobbyAndMenu
        initialRoomCode={initialRoomCode}
        onStartLocalGame={handleStartLocalGame}
        onCreateOnlineRoom={handleCreateOnlineRoom}
        onJoinOnlineRoom={handleJoinOnlineRoom}
        onlineRoom={onlineRoom}
        selfId={selfId}
        onlineError={onlineError}
        onUpdateLobbyPlayer={handleUpdateLobbyPlayer}
        onToggleTeamUp={handleToggleTeamUp}
        onStartOnlineGame={handleStartOnlineGame}
        onLeaveOnlineRoom={handleLeaveGame}
      />
    );
  }

  const currentPlayer = gameState.players[gameState.currentPlayerIndex];
  const isMyTurn =
    mode === 'local'
      ? !currentPlayer.isAI
      : onlineRole === 'player' && currentPlayer.id === selfId;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#020100] text-[#f6f8f9] select-none">
      {/* Semi-3D Full-Screen Board Canvas */}
      <LudoBoard3D
        gameState={gameState}
        canInteract={isMyTurn && !isRollingAnim}
        isRollingAnim={isRollingAnim}
        onSelectToken={handleSelectToken}
        onRollDice={handleRollDice}
        pawnStyle={pawnStyle}
        gameTheme={gameTheme}
        boardRotationDeg={boardRotationDeg}
      />

      {/* Post-Start Right-Side Menu (Sound + Exit Match + Rotate Board + Themes + Pawn Models + Online Room Management) */}
      <GameSidebar
        pawnStyle={pawnStyle}
        onChangePawnStyle={setPawnStyle}
        gameTheme={gameTheme}
        onChangeGameTheme={handleChangeGameTheme}
        soundMuted={soundMuted}
        onToggleSound={toggleSound}
        onRotateBoard={handleRotateBoard}
        onExitMatch={handleLeaveGame}
        mode={mode === 'online' ? 'online' : 'local'}
        onlineRoom={onlineRoom}
        players={gameState.players}
        selfId={selfId}
        onToggleRoomLock={handleToggleRoomLock}
        onRestartOnlineGame={handleRestartOnlineGame}
        onKickParticipant={handleKickParticipant}
      />

      {/* Top Bar: Restructured separately for Mobile/Tablet (< lg) vs Desktop (>= lg) */}
      <div className="fixed top-2.5 inset-x-2.5 lg:top-3 lg:inset-x-3 z-20 flex items-center lg:items-start justify-between gap-2 lg:gap-3 pointer-events-none">
        {/* Player Turn Cards (compact top bar, scroll directly over names with wheel or touch) */}
        <div
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
              e.currentTarget.scrollLeft += e.deltaY;
            }
          }}
          className="flex flex-nowrap lg:flex-wrap overflow-x-auto lg:overflow-visible no-scrollbar gap-1 lg:gap-1.5 pointer-events-auto max-w-[calc(100vw-6.5rem)] lg:max-w-4xl pb-0.5 lg:pb-0"
        >
          {gameState.players.map((p, idx) => {
            const active = idx === gameState.currentPlayerIndex && gameState.phase !== 'GAME_OVER';
            return (
              <div
                key={p.id}
                style={
                  active
                    ? { borderColor: p.colorHex, boxShadow: `0 6px 18px ${p.colorHex}44` }
                    : undefined
                }
                className={`flex items-center gap-1.5 px-2 py-1 lg:px-2.5 lg:py-1.5 rounded-lg lg:rounded-xl border shrink-0 transition-all ${
                  active
                    ? 'liquid-glass scale-[1.02]'
                    : 'liquid-glass-pill border-[#f6f8f9]/15 opacity-85'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 shadow"
                  style={{ backgroundColor: p.colorHex }}
                />
                <div className="leading-tight">
                  <div className="flex items-center gap-1 text-[10px] lg:text-[11px] font-bold text-[#f6f8f9]">
                    <span className="max-w-[4rem] lg:max-w-none truncate">{p.name}</span>
                    {p.teamId && (
                      <span className="text-[8px] px-1 py-0.2 rounded bg-[#da2bf3]/20 text-[#da2bf3] font-bold">
                        T{p.teamId}
                      </span>
                    )}
                    {p.isAI && <Bot className="w-2.5 h-2.5 text-[#f6f8f9]/60 shrink-0" />}
                    {p.rank && (
                      <span className="text-[9px] px-1 rounded bg-[#99c323]/20 text-[#99c323]">
                        #{p.rank}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 mt-0.5">
                    {[0, 1, 2, 3].map((pip) => (
                      <span
                        key={pip}
                        className={`w-1.5 h-1.5 rounded-full ${
                          pip < p.finishedCount ? 'bg-[#99c323]' : 'bg-[#020100]/60'
                        }`}
                      />
                    ))}
                    {mode === 'online' && (p.cheers || 0) > 0 && (
                      <span className="ml-1 text-[9px] text-[#da2bf3] flex items-center gap-0.5 font-semibold">
                        <Heart className="w-2 h-2 fill-[#da2bf3]" />
                        {p.cheers}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Spectator Badge (kept clear of top-right Menu button) */}
        {onlineRole === 'spectator' && (
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl liquid-glass-pill border border-[#da2bf3]/40 text-[#f6f8f9] text-xs font-semibold mr-24 pointer-events-auto">
            <Eye className="w-3.5 h-3.5 text-[#da2bf3]" />
            <span className="hidden lg:inline">Spectating</span>
          </div>
        )}
      </div>

      {/* Reconnecting Banner */}
      {connectionLost && mode === 'online' && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-4 py-2 rounded-full bg-[#262c33] border border-[#da2bf3] text-[#f6f8f9] text-xs font-semibold shadow-xl">
          <WifiOff className="w-3.5 h-3.5 text-[#da2bf3] animate-pulse" />
          Connection lost — auto-reconnecting to room...
        </div>
      )}

      {/* Cheer Banner */}
      {cheerBanner && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-full bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-semibold backdrop-blur-xl shadow-lg">
          {cheerBanner}
        </div>
      )}

      {/* Center-Bottom Roll Dice Button (liquid glass) */}
      {gameState.phase === 'ROLL' && isMyTurn && (
        <div className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-20">
          <button
            disabled={isRollingAnim}
            onClick={handleRollDice}
            className="liquid-glass-pill flex items-center gap-2 lg:gap-2.5 px-6 py-3 lg:px-7 lg:py-3.5 rounded-2xl bg-gradient-to-r from-[#da2bf3]/75 to-[#131696]/80 hover:brightness-110 disabled:opacity-50 text-[#f6f8f9] font-extrabold text-sm lg:text-base shadow-xl shadow-[#da2bf3]/25 border border-[#f6f8f9]/25 transition hover:scale-105 active:scale-95 cursor-pointer"
          >
            <Dices className="w-5 h-5 text-[#99c323]" />
            {isRollingAnim ? 'Rolling...' : 'Roll Dice'}
          </button>
        </div>
      )}

      {/* Online Reactions, Cheer & Voice Chat */}
      {mode === 'online' && onlineRoom && onlineRole && (
        <OnlineOverlay
          roomId={onlineRoom.roomId}
          role={onlineRole}
          players={gameState.players}
          spectatorCount={onlineRoom.spectators?.length || 0}
          reactions={reactions}
          cooldownUntil={cooldownUntil}
          onSendReaction={handleSendReaction}
          onCheerPlayer={handleCheerPlayer}
          voice={voice}
          voiceParticipants={onlineRoom.voiceParticipants || []}
        />
      )}

      {/* Game Over Modal */}
      {gameState.phase === 'GAME_OVER' && (
        <div className="fixed inset-0 z-40 bg-[#020100]/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md liquid-glass rounded-3xl p-6 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center mb-4">
              <Trophy className="w-8 h-8 text-amber-400" />
            </div>
            <h2 className="text-2xl font-extrabold text-white mb-1">Match Complete!</h2>
            <p className="text-sm text-slate-400 mb-5">Final Standings</p>

            <div className="space-y-2 mb-6">
              {[...gameState.players]
                .sort((a, b) => (a.rank || 99) - (b.rank || 99))
                .map((p, idx) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/60"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-bold text-amber-400">#{p.rank || idx + 1}</span>
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: p.colorHex }} />
                      <span className="font-semibold text-white text-sm">{p.name}</span>
                    </div>
                    <span className="text-xs text-slate-400">{p.finishedCount}/4 Home</span>
                  </div>
                ))}
            </div>

            <button
              onClick={handleLeaveGame}
              className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold transition cursor-pointer"
            >
              Back to Main Menu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
