import React, { useEffect, useState } from 'react';
import { Mic, MicOff, PhoneCall, PhoneOff, Heart, Eye, Copy, Check } from 'lucide-react';
import { PlayerState } from '../../shared/ludoEngine.js';
import { VoiceParticipant } from '../hooks/useVoiceChat';

export interface ReactionBubble {
  id: string;
  senderName: string;
  role: 'player' | 'spectator';
  colorHex: string;
  emoji: string;
}

interface OnlineOverlayProps {
  roomId: string;
  role: 'player' | 'spectator';
  players: PlayerState[];
  spectatorCount: number;
  reactions: ReactionBubble[];
  cooldownUntil: number;
  onSendReaction: (emoji: string) => void;
  onCheerPlayer: (playerId: string) => void;
  voice: {
    inVoice: boolean;
    isMuted: boolean;
    micError: string | null;
    joinVoice: () => void;
    leaveVoice: () => void;
    toggleMute: () => void;
  };
  voiceParticipants: VoiceParticipant[];
}

const REACTION_EMOJIS = ['👍', '😂', '🔥', '😱', '👏', '💀'];

export const OnlineOverlay: React.FC<OnlineOverlayProps> = ({
  roomId,
  role,
  players,
  spectatorCount,
  reactions,
  cooldownUntil,
  onSendReaction,
  onCheerPlayer,
  voice,
  voiceParticipants,
}) => {
  const [remainingSec, setRemainingSec] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const update = () => {
      const diff = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
      setRemainingSec(diff);
    };
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [cooldownUntil]);

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/?room=${roomId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <>
      {/* Floating Reaction Bubbles */}
      <div className="pointer-events-none fixed inset-x-0 bottom-28 z-30 flex justify-center gap-4">
        {reactions.map((r) => (
          <div
            key={r.id}
            className="animate-float-up flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-900/90 border border-slate-700 shadow-xl backdrop-blur-md"
          >
            <span className="text-2xl">{r.emoji}</span>
            <span className="text-xs font-semibold text-white">
              {r.senderName}
              {r.role === 'spectator' && (
                <span className="ml-1 text-[10px] text-sky-400">(Spectator)</span>
              )}
            </span>
          </div>
        ))}
      </div>

      {/* Mobile & Tablet Compact Bottom Bar (< lg) */}
      <div className="lg:hidden fixed bottom-2.5 inset-x-2.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
        {/* Compact Voice & Room Pill */}
        <div className="pointer-events-auto flex items-center gap-1.5 liquid-glass-pill border border-[#f6f8f9]/15 rounded-2xl px-2.5 py-1.5">
          <span className="text-[11px] font-mono font-bold text-[#99c323]">{roomId}</span>
          {!voice.inVoice ? (
            <button
              onClick={voice.joinVoice}
              className="p-1.5 rounded-xl bg-[#99c323]/20 text-[#99c323] cursor-pointer"
              title={role === 'spectator' ? 'Listen to Voice' : 'Join Voice'}
            >
              <PhoneCall className="w-3.5 h-3.5" />
            </button>
          ) : (
            <>
              {role === 'player' ? (
                <button
                  onClick={voice.toggleMute}
                  className={`p-1.5 rounded-xl cursor-pointer ${
                    voice.isMuted ? 'bg-rose-500/20 text-rose-300' : 'bg-[#99c323]/20 text-[#99c323]'
                  }`}
                >
                  {voice.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
              ) : (
                <MicOff className="w-3.5 h-3.5 text-sky-300 mx-1" />
              )}
              <button
                onClick={voice.leaveVoice}
                className="p-1.5 rounded-xl bg-rose-500/20 text-rose-300 cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </>
          )}
        </div>

        {/* Compact Quick Reactions */}
        <div className="pointer-events-auto flex items-center gap-1 liquid-glass-pill border border-[#f6f8f9]/15 rounded-2xl px-2 py-1 overflow-x-auto modern-scroll max-w-[60vw]">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              disabled={remainingSec > 0}
              onClick={() => onSendReaction(emoji)}
              className="w-8 h-8 rounded-lg bg-[#020100]/40 disabled:opacity-40 text-base flex items-center justify-center shrink-0 cursor-pointer"
            >
              {emoji}
            </button>
          ))}
          {remainingSec > 0 && (
            <span className="px-1.5 font-mono text-[11px] font-bold text-[#da2bf3]">{remainingSec}s</span>
          )}
        </div>
      </div>

      {/* Desktop Bottom-Left Online Voice & Room Bar (>= lg) */}
      <div className="hidden lg:flex fixed bottom-4 left-4 z-20 flex-col gap-2 max-w-xs">
        <div className="liquid-glass rounded-2xl p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/30">
                {roomId}
              </span>
              <span className="text-xs text-slate-400 flex items-center gap-1">
                <Eye className="w-3.5 h-3.5 text-sky-400" /> {spectatorCount}
              </span>
            </div>
            <button
              onClick={copyLink}
              className="text-xs text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Invite'}
            </button>
          </div>

          {/* Voice Chat Controls */}
          <div className="flex items-center gap-2">
            {!voice.inVoice ? (
              <button
                onClick={voice.joinVoice}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition cursor-pointer"
              >
                <PhoneCall className="w-3.5 h-3.5" />
                {role === 'spectator' ? 'Listen to Voice Chat' : 'Join Voice Chat'}
              </button>
            ) : (
              <>
                {role === 'player' ? (
                  <button
                    onClick={voice.toggleMute}
                    className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                      voice.isMuted
                        ? 'bg-rose-500/20 border-rose-500/30 text-rose-300'
                        : 'bg-emerald-500/20 border-emerald-500/30 text-emerald-300'
                    }`}
                  >
                    {voice.isMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {voice.isMuted ? 'Mic Muted' : 'Mic Live'}
                  </button>
                ) : (
                  <div className="flex-1 flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-medium">
                    <MicOff className="w-3.5 h-3.5" />
                    Listen-Only (Spectator)
                  </div>
                )}
                <button
                  onClick={voice.leaveVoice}
                  className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 transition cursor-pointer"
                  title="Leave Voice"
                >
                  <PhoneOff className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          {voice.micError && <p className="text-[11px] text-amber-300">{voice.micError}</p>}

          {voiceParticipants.length > 0 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {voiceParticipants.map((vp) => (
                <span
                  key={vp.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-800 text-[10px] text-slate-300"
                >
                  {vp.canSpeak && !vp.muted ? (
                    <Mic className="w-2.5 h-2.5 text-emerald-400" />
                  ) : (
                    <MicOff className="w-2.5 h-2.5 text-slate-500" />
                  )}
                  {vp.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Spectator Cheer Panel */}
        {role === 'spectator' && (
          <div className="bg-slate-900/90 backdrop-blur-xl border border-sky-500/30 rounded-2xl p-3 shadow-xl">
            <p className="text-[11px] font-semibold text-sky-300 mb-2 flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-400" />
              Cheer Your Favourite Player
            </p>
            <div className="flex flex-wrap gap-1.5">
              {players.map((p) => (
                <button
                  key={p.id}
                  onClick={() => onCheerPlayer(p.id)}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-white transition cursor-pointer"
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.colorHex }} />
                  <span>{p.name}</span>
                  <span className="text-rose-400 font-bold">♥ {p.cheers || 0}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Desktop Bottom-Right Quick Reactions Bar (>= lg) */}
      <div className="hidden lg:flex fixed bottom-4 right-4 z-20 liquid-glass rounded-2xl p-2.5 items-center gap-1.5">
        {REACTION_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            disabled={remainingSec > 0}
            onClick={() => onSendReaction(emoji)}
            className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xl flex items-center justify-center transition hover:scale-110 cursor-pointer"
            title={
              remainingSec > 0
                ? `Cooldown: ${remainingSec}s`
                : `Send ${emoji} (${role === 'spectator' ? '10s' : '5s'} cooldown)`
            }
          >
            {emoji}
          </button>
        ))}
        {remainingSec > 0 && (
          <span className="ml-1 px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 font-mono text-xs font-bold">
            {remainingSec}s
          </span>
        )}
      </div>
    </>
  );
};
