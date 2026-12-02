import React, { useState } from 'react';
import {
  Bot,
  Users,
  Globe,
  Eye,
  Plus,
  Trash2,
  Play,
  Copy,
  Check,
  Sparkles,
  Crown,
  Shield,
} from 'lucide-react';
import { PLAYER_COLORS, PlayerInput } from '../../shared/ludoEngine.js';

export interface OnlineRoomInfo {
  roomId: string;
  hostSocketId: string;
  locked?: boolean;
  teamUpEnabled?: boolean;
  status: 'LOBBY' | 'PLAYING';
  lobbyPlayers: Array<{ id: string; name: string; colorId: string; teamId?: string | null }>;
  spectators: Array<{ id: string; name: string; cheeredPlayerId: string | null }>;
}

interface LobbyAndMenuProps {
  initialRoomCode: string;
  onStartLocalGame: (players: PlayerInput[], mode: 'ai' | 'offline') => void;
  onCreateOnlineRoom: (name: string, colorId: string) => void;
  onJoinOnlineRoom: (roomId: string, name: string, colorId: string, asSpectator: boolean) => void;
  onlineRoom: OnlineRoomInfo | null;
  selfId: string | null;
  onlineError: string | null;
  onUpdateLobbyPlayer: (name: string, colorId: string, teamId?: string | null) => void;
  onToggleTeamUp: () => void;
  onStartOnlineGame: () => void;
  onLeaveOnlineRoom: () => void;
}

const TEAM_OPTIONS = [
  { id: 'A', label: 'Team A' },
  { id: 'B', label: 'Team B' },
  { id: 'C', label: 'Team C' },
  { id: 'D', label: 'Team D' },
];

function validateExactTeams(teamIds: string[]): boolean {
  if (teamIds.length <= 2 || teamIds.length % 2 !== 0) return false;
  const counts = new Map<string, number>();
  for (const tid of teamIds) {
    if (!tid) return false; // No solo allowed
    counts.set(tid, (counts.get(tid) || 0) + 1);
  }
  for (const c of counts.values()) {
    if (c !== 2) return false; // Strictly 2 members per team
  }
  return true;
}

interface TeamPillSelectorProps {
  value: string;
  onChange: (teamId: string) => void;
  getTeamCount: (teamId: string) => number;
  teamSlotsCount?: number;
}

const TeamPillSelector: React.FC<TeamPillSelectorProps> = ({
  value,
  onChange,
  getTeamCount,
  teamSlotsCount = 4,
}) => (
  <div className="inline-flex items-center gap-1 p-1 rounded-xl liquid-glass-pill border border-[#f6f8f9]/15">
    {TEAM_OPTIONS.slice(0, teamSlotsCount).map((t) => {
      const active = value === t.id;
      const isFull = Boolean(!active && getTeamCount(t.id) >= 2);
      return (
        <button
          key={t.id}
          type="button"
          disabled={isFull}
          onClick={() => onChange(t.id)}
          title={`${t.label}${isFull ? ' (Full 2/2)' : ''}`}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
            active
              ? 'bg-gradient-to-r from-[#da2bf3] to-[#131696] text-[#f6f8f9] shadow-sm'
              : 'text-[#f6f8f9]/65 hover:text-[#f6f8f9]'
          } ${isFull ? 'opacity-30 cursor-not-allowed' : ''}`}
        >
          {t.id}
        </button>
      );
    })}
  </div>
);

export const LobbyAndMenu: React.FC<LobbyAndMenuProps> = ({
  initialRoomCode,
  onStartLocalGame,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onlineRoom,
  selfId,
  onlineError,
  onUpdateLobbyPlayer,
  onToggleTeamUp,
  onStartOnlineGame,
  onLeaveOnlineRoom,
}) => {
  const [tab, setTab] = useState<'ai' | 'offline' | 'online'>(initialRoomCode ? 'online' : 'ai');

  // With AI Mode state (default 1 human player + option to add more humans + real-player-only team-up)
  const [aiHumans, setAiHumans] = useState<Array<{ name: string; colorId: string; teamId: string }>>([
    { name: 'Player 1', colorId: 'red', teamId: '' },
  ]);
  const [aiCount, setAiCount] = useState(3);
  const [aiDifficulty, setAiDifficulty] = useState<'easy' | 'hard'>('hard');
  const [aiTeamUpEnabled, setAiTeamUpEnabled] = useState(false);
  const [aiBotTeams, setAiBotTeams] = useState<string[]>(['', '', '', '', '', '', '']);

  // Offline Mode state (2..8 players + team-up)
  const [offlinePlayers, setOfflinePlayers] = useState<Array<{ name: string; colorId: string; teamId: string }>>([
    { name: 'Player 1', colorId: 'red', teamId: '' },
    { name: 'Player 2', colorId: 'blue', teamId: '' },
    { name: 'Player 3', colorId: 'green', teamId: '' },
    { name: 'Player 4', colorId: 'gold', teamId: '' },
  ]);
  const [offlineTeamUpEnabled, setOfflineTeamUpEnabled] = useState(false);

  // Online Mode state
  const [onlineName, setOnlineName] = useState('Player');
  const [onlineColor, setOnlineColor] = useState('red');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleAddHumanInAI = () => {
    const total = aiHumans.length + aiCount;
    if (total >= 8) {
      if (aiCount > 1) setAiCount(aiCount - 1);
      else return;
    }
    const used = new Set(aiHumans.map((h) => h.colorId));
    const free = PLAYER_COLORS.find((c) => !used.has(c.id)) || PLAYER_COLORS[aiHumans.length % PLAYER_COLORS.length];
    setAiTeamUpEnabled(false);
    setAiHumans([...aiHumans.map((h) => ({ ...h, teamId: '' })), { name: `Player ${aiHumans.length + 1}`, colorId: free.id, teamId: '' }]);
    setAiBotTeams(['', '', '', '', '', '', '']);
  };

  const handleRemoveHumanInAI = (idx: number) => {
    if (aiHumans.length <= 1) return;
    setAiTeamUpEnabled(false);
    setAiHumans(aiHumans.filter((_, i) => i !== idx).map((h) => ({ ...h, teamId: '' })));
    setAiBotTeams(['', '', '', '', '', '', '']);
  };

  const handleAiHumanColorChange = (idx: number, newColorId: string) => {
    const existingIdx = aiHumans.findIndex((p, i) => i !== idx && p.colorId === newColorId);
    const updated = [...aiHumans];
    if (existingIdx !== -1) {
      updated[existingIdx] = { ...updated[existingIdx], colorId: updated[idx].colorId };
    }
    updated[idx] = { ...updated[idx], colorId: newColorId };
    setAiHumans(updated);
  };

  const handleStartAI = () => {
    const usedColors = new Set(aiHumans.map((h) => h.colorId));
    const botsToAdd = Math.min(aiCount, 8 - aiHumans.length);
    const totalAiPlayers = aiHumans.length + botsToAdd;
    const canAiTeamUp = aiHumans.length >= 2 && totalAiPlayers > 2 && totalAiPlayers % 2 === 0;

    const list: PlayerInput[] = aiHumans.map((h, i) => ({
      id: `human-${i}`,
      name: h.name.trim() || `Player ${i + 1}`,
      colorId: h.colorId,
      teamId: aiTeamUpEnabled && canAiTeamUp ? h.teamId || null : null,
      isAI: false,
    }));
    const botTeamSet = new Set<string>();
    for (let i = 0; i < botsToAdd; i++) {
      const freeColor = PLAYER_COLORS.find((c) => !usedColors.has(c.id)) || PLAYER_COLORS[i];
      usedColors.add(freeColor.id);
      let botTeam: string | null = null;
      if (aiTeamUpEnabled && canAiTeamUp && aiBotTeams[i] && !botTeamSet.has(aiBotTeams[i])) {
        botTeam = aiBotTeams[i];
        botTeamSet.add(botTeam);
      }
      list.push({
        id: `ai-${i}`,
        name: `Bot ${i + 1} (${aiDifficulty === 'hard' ? 'Pro' : 'Casual'})`,
        colorId: freeColor.id,
        teamId: botTeam,
        isAI: true,
        aiDifficulty,
      });
    }
    onStartLocalGame(list, 'ai');
  };

  const handleAddOfflinePlayer = () => {
    if (offlinePlayers.length >= 8) return;
    const used = new Set(offlinePlayers.map((p) => p.colorId));
    const free = PLAYER_COLORS.find((c) => !used.has(c.id)) || PLAYER_COLORS[offlinePlayers.length];
    setOfflineTeamUpEnabled(false);
    setOfflinePlayers([
      ...offlinePlayers.map((p) => ({ ...p, teamId: '' })),
      { name: `Player ${offlinePlayers.length + 1}`, colorId: free.id, teamId: '' },
    ]);
  };

  const handleRemoveOfflinePlayer = (idx: number) => {
    if (offlinePlayers.length <= 2) return;
    setOfflineTeamUpEnabled(false);
    setOfflinePlayers(offlinePlayers.filter((_, i) => i !== idx).map((p) => ({ ...p, teamId: '' })));
  };

  const handleOfflineColorChange = (idx: number, newColorId: string) => {
    const existingIdx = offlinePlayers.findIndex((p, i) => i !== idx && p.colorId === newColorId);
    const updated = [...offlinePlayers];
    if (existingIdx !== -1) {
      updated[existingIdx] = { ...updated[existingIdx], colorId: updated[idx].colorId };
    }
    updated[idx] = { ...updated[idx], colorId: newColorId };
    setOfflinePlayers(updated);
  };

  const handleStartOffline = () => {
    const canOfflineTeamUp = offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0;
    const list: PlayerInput[] = offlinePlayers.map((p, idx) => ({
      id: `local-${idx}`,
      name: p.name.trim() || `Player ${idx + 1}`,
      colorId: p.colorId,
      teamId: offlineTeamUpEnabled && canOfflineTeamUp ? p.teamId || null : null,
      isAI: false,
    }));
    onStartLocalGame(list, 'offline');
  };

  const copyInviteLink = (roomId: string) => {
    const url = `${window.location.origin}/?room=${roomId}`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  // Online Lobby View
  if (onlineRoom && onlineRoom.status === 'LOBBY') {
    const isHost = onlineRoom.hostSocketId === selfId;
    const myPlayer = onlineRoom.lobbyPlayers.find((p) => p.id === selfId);

    return (
      <div className="min-h-[100dvh] bg-gradient-to-br from-[#020100] via-[#262c33] to-[#131696] flex items-center justify-center p-3 sm:p-4">
        <div className="w-full max-w-2xl liquid-glass rounded-3xl p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f6f8f9]/10 pb-5 mb-5">
            <div>
              <span className="text-xs uppercase tracking-widest text-[#99c323] font-semibold">
                Online Match Lobby
              </span>
              <h2 className="text-2xl font-bold text-[#f6f8f9] flex items-center gap-3 mt-1">
                Room{' '}
                <span className="font-mono text-[#99c323] bg-[#020100]/50 px-3 py-1 rounded-xl border border-[#99c323]/30">
                  {onlineRoom.roomId}
                </span>
              </h2>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => copyInviteLink(onlineRoom.roomId)}
                className="flex items-center gap-2 px-3.5 py-2 rounded-xl liquid-glass-pill hover:brightness-110 text-[#f6f8f9] text-xs sm:text-sm font-medium border border-[#f6f8f9]/15 transition cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4 text-[#99c323]" /> : <Copy className="w-4 h-4" />}
                {copiedLink ? 'Link Copied!' : 'Copy Link'}
              </button>
              <button
                onClick={onLeaveOnlineRoom}
                className="px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs sm:text-sm font-medium border border-rose-500/30 transition cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>

          {myPlayer && (
            <div className="mb-5 p-4 rounded-2xl bg-[#020100]/40 border border-[#f6f8f9]/10 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-[#f6f8f9]/65 font-medium">
                  Customize Your Profile {onlineRoom.teamUpEnabled ? '& Team (2 per team)' : ''}
                </p>
                {isHost && onlineRoom.lobbyPlayers.length > 2 && onlineRoom.lobbyPlayers.length % 2 === 0 && (
                  <button
                    onClick={onToggleTeamUp}
                    className={`px-3 py-1 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      onlineRoom.teamUpEnabled
                        ? 'bg-[#99c323]/20 border-[#99c323] text-[#99c323]'
                        : 'bg-[#262c33]/80 border-[#f6f8f9]/15 text-[#f6f8f9]/70 hover:text-[#f6f8f9]'
                    }`}
                  >
                    {onlineRoom.teamUpEnabled ? 'Team-Up: ON' : 'Enable Team-Up'}
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="text"
                  value={myPlayer.name}
                  maxLength={18}
                  onChange={(e) => onUpdateLobbyPlayer(e.target.value, myPlayer.colorId, myPlayer.teamId)}
                  className="bg-[#262c33]/80 border border-[#f6f8f9]/20 rounded-xl px-3 py-2 text-sm text-[#f6f8f9] focus:outline-none focus:border-[#da2bf3]"
                  placeholder="Enter your name"
                />
                {onlineRoom.teamUpEnabled && (
                  <TeamPillSelector
                    value={myPlayer.teamId || ''}
                    teamSlotsCount={Math.max(2, Math.floor(onlineRoom.lobbyPlayers.length / 2))}
                    onChange={(tid) => onUpdateLobbyPlayer(myPlayer.name, myPlayer.colorId, tid)}
                    getTeamCount={(tid) =>
                      onlineRoom.lobbyPlayers.filter((p) => p.id !== selfId && p.teamId === tid).length
                    }
                  />
                )}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {PLAYER_COLORS.map((c) => {
                    const taken = onlineRoom.lobbyPlayers.some(
                      (p) => p.id !== selfId && p.colorId === c.id
                    );
                    const selected = myPlayer.colorId === c.id;
                    return (
                      <button
                        key={c.id}
                        disabled={taken}
                        onClick={() => onUpdateLobbyPlayer(myPlayer.name, c.id, myPlayer.teamId)}
                        title={taken ? `${c.name} (Taken)` : c.name}
                        className={`w-7 h-7 rounded-full border-2 transition ${
                          selected ? 'border-white scale-110 shadow-lg' : 'border-transparent'
                        } ${taken ? 'opacity-25 cursor-not-allowed' : 'cursor-pointer hover:scale-105'}`}
                        style={{ backgroundColor: c.hex }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5 max-h-60 overflow-y-auto no-scrollbar pr-1">
            {onlineRoom.lobbyPlayers.map((p) => {
              const colorObj = PLAYER_COLORS.find((c) => c.id === p.colorId) || PLAYER_COLORS[0];
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between p-3.5 rounded-2xl bg-[#020100]/45 border border-[#f6f8f9]/10"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-4 h-4 rounded-full shrink-0 shadow-inner"
                      style={{ backgroundColor: colorObj.hex }}
                    />
                    <span className="font-semibold text-[#f6f8f9] truncate">{p.name || 'Player'}</span>
                    {p.teamId && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#99c323]/20 text-[#99c323] font-semibold shrink-0">
                        Team {p.teamId}
                      </span>
                    )}
                    {p.id === selfId && (
                      <span className="text-[10px] bg-[#da2bf3]/20 text-[#da2bf3] px-2 py-0.5 rounded-full shrink-0">
                        You
                      </span>
                    )}
                  </div>
                  {p.id === onlineRoom.hostSocketId && (
                    <span className="flex items-center gap-1 text-xs text-[#99c323] font-medium shrink-0">
                      <Crown className="w-3.5 h-3.5" /> Host
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {onlineRoom.spectators.length > 0 && (
            <div className="mb-5 text-xs text-[#f6f8f9]/65 flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#da2bf3]" />
              <span>
                Spectators ({onlineRoom.spectators.length}):{' '}
                {onlineRoom.spectators.map((s) => s.name).join(', ')}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs sm:text-sm text-[#f6f8f9]/70">
              {onlineRoom.lobbyPlayers.length}/8 Players •{' '}
              {onlineRoom.lobbyPlayers.length <= 4 ? '4-Arm Board' : `${onlineRoom.lobbyPlayers.length}-Arm Board`}
            </p>
            {isHost ? (
              <button
                disabled={
                  onlineRoom.lobbyPlayers.length < 2 ||
                  (Boolean(onlineRoom.teamUpEnabled) &&
                    !validateExactTeams(onlineRoom.lobbyPlayers.map((p) => p.teamId || '')))
                }
                onClick={onStartOnlineGame}
                className="flex items-center gap-2 px-6 py-3 rounded-2xl bg-gradient-to-r from-[#da2bf3] to-[#131696] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-[#f6f8f9] font-bold shadow-lg shadow-[#da2bf3]/25 transition cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Start Match
              </button>
            ) : (
              <span className="text-sm text-[#99c323] animate-pulse font-medium">
                Waiting for host to start...
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  const maxBotsAllowed = Math.max(1, 8 - aiHumans.length);
  const activeBotsCount = Math.min(aiCount, maxBotsAllowed);
  const totalAiPlayers = aiHumans.length + activeBotsCount;
  const canAiTeamUp = aiHumans.length >= 2 && totalAiPlayers > 2 && totalAiPlayers % 2 === 0;

  const getAiTeamCount = (tid: string, excludeHumanIdx?: number, excludeBotIdx?: number) => {
    let count = 0;
    aiHumans.forEach((h, i) => {
      if (i !== excludeHumanIdx && h.teamId === tid) count++;
    });
    for (let i = 0; i < activeBotsCount; i++) {
      if (i !== excludeBotIdx && aiBotTeams[i] === tid) count++;
    }
    return count;
  };

  const isAiTeamValid =
    !aiTeamUpEnabled ||
    !canAiTeamUp ||
    validateExactTeams([
      ...aiHumans.map((h) => h.teamId),
      ...Array.from({ length: activeBotsCount }, (_, i) => aiBotTeams[i] || ''),
    ]);

  const isOfflineTeamValid =
    !offlineTeamUpEnabled ||
    !(offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0) ||
    validateExactTeams(offlinePlayers.map((p) => p.teamId));

  const toggleAiTeamUp = () => {
    const next = !aiTeamUpEnabled;
    setAiTeamUpEnabled(next);
    if (next) {
      // Auto-assign valid 2-player teams (no solo allowed, max 1 bot per team)
      const teamIds = ['A', 'B', 'C', 'D'];
      const teamCounts = new Map<string, number>();
      const bots = [...aiBotTeams];
      const humans = [...aiHumans];
      // First place bots into distinct teams (1 bot per team)
      for (let i = 0; i < activeBotsCount; i++) {
        const tid = teamIds[i % teamIds.length];
        bots[i] = tid;
        teamCounts.set(tid, 1);
      }
      // Then fill remaining slots with human players (2 per team)
      for (let i = 0; i < humans.length; i++) {
        const tid = teamIds.find((t) => (teamCounts.get(t) || 0) < 2) || 'A';
        humans[i] = { ...humans[i], teamId: tid };
        teamCounts.set(tid, (teamCounts.get(tid) || 0) + 1);
      }
      setAiBotTeams(bots);
      setAiHumans(humans);
    }
  };

  const toggleOfflineTeamUp = () => {
    const next = !offlineTeamUpEnabled;
    setOfflineTeamUpEnabled(next);
    if (next) {
      const teamIds = ['A', 'B', 'C', 'D'];
      setOfflinePlayers(
        offlinePlayers.map((p, idx) => ({
          ...p,
          teamId: teamIds[Math.floor(idx / 2)],
        }))
      );
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-[#020100] via-[#262c33] to-[#131696] flex items-center justify-center p-3 sm:p-4">
      <div className="w-full max-w-3xl liquid-glass rounded-3xl p-5 sm:p-8">
        <div className="text-center mb-6 sm:mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#da2bf3]/15 border border-[#da2bf3]/35 text-[#da2bf3] text-xs font-semibold mb-3">
            <Sparkles className="w-3.5 h-3.5" />
            Modern 3D Ludo • 2 to 8 Players
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight text-[#f6f8f9]">
            Ludo <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#da2bf3] to-[#99c323]">3D Arena</span>
          </h1>
          <p className="text-[#f6f8f9]/70 text-xs sm:text-sm mt-2">
            Play With AI, Offline Pass & Play, or Online with Voice Chat & Spectators.
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-3 gap-2 p-1.5 bg-[#020100]/65 rounded-2xl border border-[#f6f8f9]/10 mb-6">
          <button
            onClick={() => setTab('ai')}
            className={`flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'ai'
                ? 'bg-gradient-to-r from-[#da2bf3] to-[#131696] text-[#f6f8f9] shadow-md'
                : 'text-[#f6f8f9]/65 hover:text-[#f6f8f9]'
            }`}
          >
            <Bot className="w-4 h-4" />
            With Ai
          </button>
          <button
            onClick={() => setTab('offline')}
            className={`flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'offline'
                ? 'bg-gradient-to-r from-[#da2bf3] to-[#131696] text-[#f6f8f9] shadow-md'
                : 'text-[#f6f8f9]/65 hover:text-[#f6f8f9]'
            }`}
          >
            <Users className="w-4 h-4" />
            Offline
          </button>
          <button
            onClick={() => setTab('online')}
            className={`flex items-center justify-center gap-2 py-2.5 sm:py-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer ${
              tab === 'online'
                ? 'bg-gradient-to-r from-[#da2bf3] to-[#131696] text-[#f6f8f9] shadow-md'
                : 'text-[#f6f8f9]/65 hover:text-[#f6f8f9]'
            }`}
          >
            <Globe className="w-4 h-4" />
            Online
          </button>
        </div>

        {/* TAB 1: WITH AI (supports adding more human players + real-player-only team-up) */}
        {tab === 'ai' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#f6f8f9]/70 font-medium flex items-center gap-1.5 truncate">
                <Shield className="w-3.5 h-3.5 text-[#99c323] shrink-0" />
                {aiHumans.length} Human + {activeBotsCount} AI ({totalAiPlayers} Total)
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  disabled={!canAiTeamUp}
                  onClick={toggleAiTeamUp}
                  title={
                    canAiTeamUp
                      ? 'Toggle 2-player Team-Up'
                      : 'Team-Up requires 2+ human players and 4, 6, or 8 total players'
                  }
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
                    aiTeamUpEnabled && canAiTeamUp
                      ? 'bg-[#99c323]/20 border-[#99c323] text-[#99c323] cursor-pointer'
                      : canAiTeamUp
                        ? 'liquid-glass-pill border-[#f6f8f9]/15 text-[#f6f8f9]/80 cursor-pointer'
                        : 'bg-[#020100]/30 border-[#f6f8f9]/10 text-[#f6f8f9]/30 cursor-not-allowed'
                  }`}
                >
                  {aiTeamUpEnabled && canAiTeamUp ? 'Team-Up: ON' : 'Team-Up'}
                </button>
                <button
                  disabled={aiHumans.length >= 7}
                  onClick={handleAddHumanInAI}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl liquid-glass-pill border border-[#f6f8f9]/15 disabled:opacity-40 text-xs font-semibold text-[#99c323] hover:brightness-110 transition whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Player
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-52 overflow-y-auto no-scrollbar pr-1">
              {aiHumans.map((h, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#020100]/45 border border-[#f6f8f9]/10 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={18}
                      value={h.name}
                      onChange={(e) => {
                        const copy = [...aiHumans];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setAiHumans(copy);
                      }}
                      className="flex-1 min-w-0 bg-[#262c33]/80 border border-[#f6f8f9]/15 rounded-xl px-3 py-1.5 text-sm text-[#f6f8f9] focus:outline-none focus:border-[#da2bf3]"
                      placeholder={`Player ${idx + 1}`}
                    />
                    {aiHumans.length > 1 && (
                      <button
                        onClick={() => handleRemoveHumanInAI(idx)}
                        className="p-1.5 text-[#f6f8f9]/50 hover:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {aiTeamUpEnabled && canAiTeamUp && (
                    <TeamPillSelector
                      value={h.teamId}
                      teamSlotsCount={Math.max(2, totalAiPlayers / 2)}
                      onChange={(tid) => {
                        const copy = [...aiHumans];
                        copy[idx] = { ...copy[idx], teamId: tid };
                        setAiHumans(copy);
                      }}
                      getTeamCount={(tid) => getAiTeamCount(tid, idx, undefined)}
                    />
                  )}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PLAYER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => handleAiHumanColorChange(idx, c.id)}
                        className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                          h.colorId === c.id ? 'border-white scale-110' : 'border-transparent opacity-60 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#f6f8f9]/70 mb-1.5">
                  AI Difficulty Level
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setAiDifficulty('easy')}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                      aiDifficulty === 'easy'
                        ? 'bg-[#99c323]/20 border-[#99c323] text-[#99c323]'
                        : 'bg-[#020100]/40 border-[#f6f8f9]/10 text-[#f6f8f9]/60'
                    }`}
                  >
                    Easy (Casual)
                  </button>
                  <button
                    onClick={() => setAiDifficulty('hard')}
                    className={`py-2.5 px-3 rounded-xl border text-sm font-semibold transition cursor-pointer ${
                      aiDifficulty === 'hard'
                        ? 'bg-[#da2bf3]/20 border-[#da2bf3] text-[#da2bf3]'
                        : 'bg-[#020100]/40 border-[#f6f8f9]/10 text-[#f6f8f9]/60'
                    }`}
                  >
                    Hard (Tactical)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#f6f8f9]/70 mb-1.5">
                  AI Opponents ({Math.min(aiCount, maxBotsAllowed)} Bots)
                </label>
                <input
                  type="range"
                  min={1}
                  max={maxBotsAllowed}
                  value={Math.min(aiCount, maxBotsAllowed)}
                  onChange={(e) => {
                    setAiCount(Number(e.target.value));
                    setAiTeamUpEnabled(false);
                    setAiHumans((prev) => prev.map((h) => ({ ...h, teamId: '' })));
                    setAiBotTeams(['', '', '', '', '', '', '']);
                  }}
                  className="w-full accent-[#da2bf3] mt-2"
                />
                <div className="flex justify-between text-[11px] text-[#f6f8f9]/50 mt-1">
                  <span>1 Bot</span>
                  <span>Mid</span>
                  <span>Max {maxBotsAllowed}</span>
                </div>
              </div>
            </div>

            {aiTeamUpEnabled && canAiTeamUp && (
              <div className="space-y-2 p-3 rounded-2xl bg-[#020100]/35 border border-[#f6f8f9]/10">
                <p className="text-xs font-medium text-[#f6f8f9]/70">Bot Teams (2 players max per team)</p>
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: activeBotsCount }).map((_, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="text-xs text-[#f6f8f9]/80 font-semibold">Bot {i + 1}:</span>
                      <TeamPillSelector
                        value={aiBotTeams[i]}
                        teamSlotsCount={Math.max(2, totalAiPlayers / 2)}
                        onChange={(tid) => {
                          const copy = [...aiBotTeams];
                          copy[i] = tid;
                          setAiBotTeams(copy);
                        }}
                        getTeamCount={(tid) => {
                          for (let b = 0; b < activeBotsCount; b++) {
                            if (b !== i && aiBotTeams[b] === tid) return 2;
                          }
                          return getAiTeamCount(tid, undefined, i);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aiTeamUpEnabled && canAiTeamUp && !isAiTeamValid && (
              <p className="text-xs text-rose-300 text-center font-medium">
                Every player must belong to a 2-member team (no solo players).
              </p>
            )}

            <button
              disabled={!isAiTeamValid}
              onClick={handleStartAI}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#da2bf3] to-[#131696] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-[#f6f8f9] font-bold text-base shadow-lg shadow-[#da2bf3]/25 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-current" />
              Start 3D Match With AI
            </button>
          </div>
        )}

        {/* TAB 2: OFFLINE (2-8 Players + Team-Up) */}
        {tab === 'offline' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-[#f6f8f9]/70 font-medium truncate">
                {offlinePlayers.length} Players •{' '}
                {offlinePlayers.length <= 4 ? '4-Arm Board' : `${offlinePlayers.length}-Arm Board`}
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  disabled={!(offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0)}
                  onClick={toggleOfflineTeamUp}
                  title={
                    offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0
                      ? 'Toggle 2-player Team-Up'
                      : 'Team-Up requires 4, 6, or 8 players'
                  }
                  className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition whitespace-nowrap ${
                    offlineTeamUpEnabled && offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0
                      ? 'bg-[#99c323]/20 border-[#99c323] text-[#99c323] cursor-pointer'
                      : offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0
                        ? 'liquid-glass-pill border-[#f6f8f9]/15 text-[#f6f8f9]/80 cursor-pointer'
                        : 'bg-[#020100]/30 border-[#f6f8f9]/10 text-[#f6f8f9]/30 cursor-not-allowed'
                  }`}
                >
                  {offlineTeamUpEnabled && offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0
                    ? 'Team-Up: ON'
                    : 'Team-Up'}
                </button>
                <button
                  disabled={offlinePlayers.length >= 8}
                  onClick={handleAddOfflinePlayer}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl liquid-glass-pill border border-[#f6f8f9]/15 disabled:opacity-40 text-xs font-semibold text-[#99c323] hover:brightness-110 transition whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Player
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto no-scrollbar pr-1">
              {offlinePlayers.map((p, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-2xl bg-[#020100]/45 border border-[#f6f8f9]/10 flex flex-col gap-2"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={18}
                      value={p.name}
                      onChange={(e) => {
                        const copy = [...offlinePlayers];
                        copy[idx] = { ...copy[idx], name: e.target.value };
                        setOfflinePlayers(copy);
                      }}
                      className="flex-1 min-w-0 bg-[#262c33]/80 border border-[#f6f8f9]/15 rounded-xl px-3 py-1.5 text-sm text-[#f6f8f9] focus:outline-none focus:border-[#da2bf3]"
                      placeholder={`Player ${idx + 1}`}
                    />
                    {offlinePlayers.length > 2 && (
                      <button
                        onClick={() => handleRemoveOfflinePlayer(idx)}
                        className="p-1.5 text-[#f6f8f9]/50 hover:text-rose-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {offlineTeamUpEnabled && offlinePlayers.length > 2 && offlinePlayers.length % 2 === 0 && (
                    <TeamPillSelector
                      value={p.teamId}
                      teamSlotsCount={Math.max(2, offlinePlayers.length / 2)}
                      onChange={(tid) => {
                        const copy = [...offlinePlayers];
                        copy[idx] = { ...copy[idx], teamId: tid };
                        setOfflinePlayers(copy);
                      }}
                      getTeamCount={(tid) => offlinePlayers.filter((op, i) => i !== idx && op.teamId === tid).length}
                    />
                  )}
                  <div className="flex items-center gap-1.5">
                    {PLAYER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        onClick={() => handleOfflineColorChange(idx, c.id)}
                        className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                          p.colorId === c.id ? 'border-white scale-110' : 'border-transparent opacity-60 hover:opacity-100'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.name}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {offlineTeamUpEnabled && !isOfflineTeamValid && (
              <p className="text-xs text-rose-300 text-center font-medium">
                Every player must belong to a 2-member team (no solo players).
              </p>
            )}

            <button
              disabled={!isOfflineTeamValid}
              onClick={handleStartOffline}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#da2bf3] to-[#131696] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed text-[#f6f8f9] font-bold text-base shadow-lg shadow-[#da2bf3]/25 transition cursor-pointer flex items-center justify-center gap-2"
            >
              <Play className="w-5 h-5 fill-current" />
              Start Offline Match ({offlinePlayers.length} Players)
            </button>
          </div>
        )}

        {/* TAB 3: ONLINE */}
        {tab === 'online' && (
          <div className="space-y-5">
            {onlineError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-sm">
                {onlineError}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#f6f8f9]/70 mb-1.5">Display Name</label>
                <input
                  type="text"
                  maxLength={18}
                  value={onlineName}
                  onChange={(e) => setOnlineName(e.target.value)}
                  className="w-full bg-[#020100]/50 border border-[#f6f8f9]/15 rounded-xl px-4 py-2.5 text-[#f6f8f9] focus:outline-none focus:border-[#da2bf3]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#f6f8f9]/70 mb-1.5">Preferred Color</label>
                <div className="flex items-center gap-2 flex-wrap pt-1">
                  {PLAYER_COLORS.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => setOnlineColor(c.id)}
                      className={`w-8 h-8 rounded-full border-2 transition cursor-pointer ${
                        onlineColor === c.id ? 'border-white scale-110 shadow-lg' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: c.hex }}
                      title={c.name}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div className="p-4 rounded-2xl bg-[#020100]/45 border border-[#f6f8f9]/10 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="font-bold text-[#f6f8f9]">Host New Online Game</h3>
                  <p className="text-xs text-[#f6f8f9]/65 mt-1">
                    Generates a Game ID & shareable link for 2 to 8 players + spectators.
                  </p>
                </div>
                <button
                  onClick={() => onCreateOnlineRoom(onlineName, onlineColor)}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#da2bf3] to-[#131696] hover:brightness-110 text-[#f6f8f9] font-bold text-sm transition cursor-pointer"
                >
                  Create Game Room
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-[#020100]/45 border border-[#f6f8f9]/10 flex flex-col justify-between gap-3">
                <div>
                  <h3 className="font-bold text-[#f6f8f9]">Join by Game ID</h3>
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter Game ID (e.g. AB12CD)"
                    className="w-full mt-2 bg-[#262c33]/80 border border-[#f6f8f9]/15 rounded-xl px-3 py-2 text-sm font-mono uppercase text-[#f6f8f9] focus:outline-none focus:border-[#da2bf3]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    disabled={!joinCode.trim()}
                    onClick={() => onJoinOnlineRoom(joinCode, onlineName, onlineColor, false)}
                    className="py-2.5 rounded-xl bg-[#99c323] hover:brightness-110 disabled:opacity-40 text-[#020100] font-bold text-xs transition cursor-pointer"
                  >
                    Join as Player
                  </button>
                  <button
                    disabled={!joinCode.trim()}
                    onClick={() => onJoinOnlineRoom(joinCode, onlineName, onlineColor, true)}
                    className="py-2.5 rounded-xl liquid-glass-pill hover:brightness-110 disabled:opacity-40 text-[#f6f8f9] border border-[#da2bf3]/40 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#da2bf3]" />
                    Spectate
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
