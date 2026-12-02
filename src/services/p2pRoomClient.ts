import Peer, { DataConnection, MediaConnection } from 'peerjs';
import {
  PLAYER_COLORS,
  GameState,
  createInitialGameState,
  applyRollDice,
  applyMoveToken,
} from '../../shared/ludoEngine.js';

type EventHandler = (...args: any[]) => void;

const PEER_PREFIX = 'ludo25d-room-';

function generateRoomId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return id;
}

export class P2PRoomClient {
  public id: string | undefined = undefined;
  private peer: Peer | null = null;
  private hostConn: DataConnection | null = null;
  private clientConns: Map<string, DataConnection> = new Map();
  private listeners: Map<string, Set<EventHandler>> = new Map();
  private isHost = false;
  private role: 'player' | 'spectator' = 'player';
  private room: any = null;
  private reactionCooldowns: Map<string, number> = new Map();
  private voiceParticipants: Map<string, any> = new Map();

  // Voice media connections
  private localStream: MediaStream | null = null;
  private mediaCalls: Map<string, MediaConnection> = new Map();
  private audioEls: Map<string, HTMLAudioElement> = new Map();
  private inVoice = false;

  on(event: string, fn: EventHandler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
  }

  off(event: string, fn: EventHandler) {
    this.listeners.get(event)?.delete(fn);
  }

  private triggerLocal(event: string, ...args: any[]) {
    this.listeners.get(event)?.forEach((fn) => fn(...args));
  }

  private serializeRoom() {
    if (!this.room) return null;
    return {
      roomId: this.room.roomId,
      hostSocketId: this.room.hostSocketId,
      status: this.room.status,
      locked: Boolean(this.room.locked),
      teamUpEnabled: Boolean(this.room.teamUpEnabled),
      lobbyPlayers: this.room.lobbyPlayers,
      spectators: this.room.spectators,
      gameState: this.room.gameState,
      voiceParticipants: Array.from(this.voiceParticipants.values()),
    };
  }

  private syncTeamUpValidity() {
    if (!this.room) return;
    const count = this.room.lobbyPlayers.length;
    if (count <= 2 || count % 2 !== 0) {
      this.room.teamUpEnabled = false;
      this.room.lobbyPlayers.forEach((p: any) => {
        p.teamId = null;
      });
    }
  }

  private broadcast(event: string, payload: any) {
    this.triggerLocal(event, payload);
    this.clientConns.forEach((conn) => {
      if (conn.open) {
        conn.send({ type: 'event', event, payload });
      }
    });
  }

  private broadcastRoom() {
    const serialized = this.serializeRoom();
    if (serialized) this.broadcast('room_update', serialized);
  }

  private setupMediaListeners(peer: Peer) {
    peer.on('call', (call) => {
      // Spectators answer without local audio (listen-only); players share mic if in voice
      if (this.localStream && this.role === 'player') {
        call.answer(this.localStream);
      } else {
        call.answer();
      }
      this.mediaCalls.set(call.peer, call);
      call.on('stream', (remoteStream) => {
        this.attachAudio(call.peer, remoteStream);
      });
      call.on('close', () => this.cleanupMediaPeer(call.peer));
    });
  }

  private attachAudio(peerId: string, stream: MediaStream) {
    let audio = this.audioEls.get(peerId);
    if (!audio) {
      audio = document.createElement('audio');
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      document.body.appendChild(audio);
      this.audioEls.set(peerId, audio);
    }
    audio.srcObject = stream;
    audio.play().catch(() => {});
  }

  private cleanupMediaPeer(peerId: string) {
    const call = this.mediaCalls.get(peerId);
    if (call) {
      call.close();
      this.mediaCalls.delete(peerId);
    }
    const audio = this.audioEls.get(peerId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      this.audioEls.delete(peerId);
    }
  }

  async joinVoiceP2P(role: 'player' | 'spectator'): Promise<{ muted: boolean; error: string | null }> {
    if (!this.peer || this.inVoice) return { muted: role === 'spectator', error: null };
    let error: string | null = null;
    let muted = role === 'spectator';

    if (role === 'player') {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        muted = false;
      } catch {
        error = 'Microphone permission denied. Joined in listen-only mode.';
        muted = true;
      }
    }

    this.inVoice = true;
    this.emit('voice_join');

    // Call existing voice participants if we have a mic stream
    if (this.localStream && role === 'player' && this.room) {
      const participants: any[] = Array.from(this.voiceParticipants.values());
      participants.forEach((vp) => {
        if (vp.id !== this.id && !this.mediaCalls.has(vp.id) && this.peer) {
          const call = this.peer.call(vp.id, this.localStream!);
          this.mediaCalls.set(vp.id, call);
          call.on('stream', (rs) => this.attachAudio(vp.id, rs));
          call.on('close', () => this.cleanupMediaPeer(vp.id));
        }
      });
    }
    return { muted, error };
  }

  leaveVoiceP2P() {
    this.emit('voice_leave');
    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    Array.from(this.mediaCalls.keys()).forEach((id) => this.cleanupMediaPeer(id));
    this.inVoice = false;
  }

  toggleMuteP2P(nextMuted: boolean) {
    if (this.role !== 'player' || !this.localStream) return;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    this.emit('voice_mute_toggle', { muted: nextMuted });
  }

  emit(event: string, data?: any, ack?: (res: any) => void) {
    if (event === 'create_room') {
      const roomId = generateRoomId();
      const hostPeerId = `${PEER_PREFIX}${roomId}`;
      const peer = new Peer(hostPeerId);
      this.peer = peer;
      this.isHost = true;
      this.role = 'player';
      this.setupMediaListeners(peer);

      peer.on('open', (id) => {
        this.id = id;
        const cleanName = (data?.name || 'Host').trim().slice(0, 18) || 'Host';
        const chosenColor = PLAYER_COLORS.some((c) => c.id === data?.colorId)
          ? data.colorId
          : PLAYER_COLORS[0].id;

        this.room = {
          roomId,
          hostSocketId: id,
          status: 'LOBBY',
          locked: false,
          teamUpEnabled: false,
          lobbyPlayers: [
            {
              id,
              clientId: data?.clientId || id,
              name: cleanName,
              colorId: chosenColor,
              teamId: null,
              isAI: false,
            },
          ],
          spectators: [],
          gameState: null,
        };

        this.triggerLocal('connect');
        ack?.({ ok: true, roomId, role: 'player', selfId: id, room: this.serializeRoom() });
      });

      peer.on('connection', (conn) => {
        conn.on('open', () => {
          this.clientConns.set(conn.peer, conn);
        });
        conn.on('data', (msg: any) => {
          if (msg?.type === 'rpc') {
            this.handleHostAction(conn.peer, msg.event, msg.data, (res) => {
              if (conn.open) conn.send({ type: 'ack', reqId: msg.reqId, res });
            });
          }
        });
        conn.on('close', () => {
          this.clientConns.delete(conn.peer);
          if (this.voiceParticipants.delete(conn.peer)) {
            this.broadcast('voice_peer_left', { id: conn.peer });
          }
          if (this.room?.status === 'LOBBY') {
            this.room.lobbyPlayers = this.room.lobbyPlayers.filter((p: any) => p.id !== conn.peer);
            this.room.spectators = this.room.spectators.filter((s: any) => s.id !== conn.peer);
            this.syncTeamUpValidity();
            this.broadcastRoom();
          }
        });
      });

      peer.on('error', (err) => {
        ack?.({ ok: false, error: err.message || 'Could not create P2P room.' });
      });
      return;
    }

    if (event === 'join_room' || event === 'reconnect_room') {
      const code = (data?.roomId || '').trim().toUpperCase();
      if (!code) {
        ack?.({ ok: false, error: 'Enter a valid Game ID.' });
        return;
      }
      const hostPeerId = `${PEER_PREFIX}${code}`;
      const peer = new Peer();
      this.peer = peer;
      this.isHost = false;
      this.setupMediaListeners(peer);

      const timeout = setTimeout(() => {
        ack?.({ ok: false, error: 'Room not found or Host is offline.' });
      }, 9000);

      peer.on('open', (id) => {
        this.id = id;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          const reqId = `${Date.now()}-${Math.random()}`;
          const onData = (msg: any) => {
            if (msg?.type === 'ack' && msg.reqId === reqId) {
              clearTimeout(timeout);
              if (msg.res?.role) this.role = msg.res.role;
              ack?.(msg.res);
            } else if (msg?.type === 'event') {
              if (msg.event === 'voice_peer_joined' && this.inVoice && this.localStream && this.role === 'player') {
                const vp = msg.payload;
                if (vp?.id && vp.id !== this.id && !this.mediaCalls.has(vp.id)) {
                  const call = peer.call(vp.id, this.localStream);
                  this.mediaCalls.set(vp.id, call);
                  call.on('stream', (rs) => this.attachAudio(vp.id, rs));
                  call.on('close', () => this.cleanupMediaPeer(vp.id));
                }
              }
              this.triggerLocal(msg.event, msg.payload);
            }
          };
          conn.on('data', onData);
          conn.send({ type: 'rpc', reqId, event, data });
        });

        conn.on('close', () => {
          this.triggerLocal('disconnect');
        });
      });

      peer.on('error', () => {
        clearTimeout(timeout);
        ack?.({ ok: false, error: 'Room not found. Check the Game ID.' });
      });
      return;
    }

    // All other actions: execute directly if host, or send RPC to host
    if (this.isHost && this.id) {
      this.handleHostAction(this.id, event, data, ack);
    } else if (this.hostConn?.open) {
      const reqId = `${Date.now()}-${Math.random()}`;
      if (ack) {
        const onceHandler = (msg: any) => {
          if (msg?.type === 'ack' && msg.reqId === reqId) {
            this.hostConn?.off('data', onceHandler);
            ack(msg.res);
          }
        };
        this.hostConn.on('data', onceHandler);
      }
      this.hostConn.send({ type: 'rpc', reqId, event, data });
    }
  }

  private handleHostAction(senderId: string, event: string, data: any, ack?: (res: any) => void) {
    if (!this.room) return;

    if (event === 'join_room') {
      if (this.room.locked) {
        ack?.({ ok: false, error: 'This room is locked by the host.' });
        return;
      }
      const asSpectator = Boolean(data?.asSpectator);
      const cleanName = (data?.name || (asSpectator ? 'Spectator' : 'Player')).trim().slice(0, 18) || 'Guest';

      if (asSpectator) {
        this.room.spectators.push({ id: senderId, clientId: data?.clientId || senderId, name: cleanName, cheeredPlayerId: null });
        this.broadcastRoom();
        ack?.({ ok: true, roomId: this.room.roomId, role: 'spectator', selfId: senderId, room: this.serializeRoom() });
        return;
      }

      if (this.room.status !== 'LOBBY') {
        ack?.({ ok: false, error: 'Game already started! Join as Spectator instead.' });
        return;
      }
      if (this.room.lobbyPlayers.length >= 8) {
        ack?.({ ok: false, error: 'Room is full (8/8). Join as Spectator!' });
        return;
      }

      const used = new Set(this.room.lobbyPlayers.map((p: any) => p.colorId));
      const colorId = data?.colorId && !used.has(data.colorId)
        ? data.colorId
        : PLAYER_COLORS.find((c) => !used.has(c.id))?.id || PLAYER_COLORS[0].id;

      this.room.lobbyPlayers.push({
        id: senderId,
        clientId: data?.clientId || senderId,
        name: cleanName,
        colorId,
        teamId: null,
        isAI: false,
      });
      this.syncTeamUpValidity();
      this.broadcastRoom();
      ack?.({ ok: true, roomId: this.room.roomId, role: 'player', selfId: senderId, room: this.serializeRoom() });
      return;
    }

    if (event === 'reconnect_room') {
      const lp = this.room.lobbyPlayers.find((p: any) => p.clientId === data?.clientId);
      if (lp) {
        const oldId = lp.id;
        lp.id = senderId;
        if (this.room.gameState) {
          const gp = this.room.gameState.players.find((p: any) => p.id === oldId || p.id === data?.clientId);
          if (gp) gp.id = senderId;
        }
        this.broadcastRoom();
        ack?.({ ok: true, roomId: this.room.roomId, role: 'player', selfId: senderId, room: this.serializeRoom() });
        return;
      }
      ack?.({ ok: false, error: 'Session not found in room.' });
      return;
    }

    if (event === 'update_lobby_player' && this.room.status === 'LOBBY') {
      const player = this.room.lobbyPlayers.find((p: any) => p.id === senderId);
      if (!player) return;
      if (typeof data?.name === 'string') player.name = data.name.slice(0, 18);
      if (data?.colorId) {
        const taken = this.room.lobbyPlayers.some((p: any) => p.id !== senderId && p.colorId === data.colorId);
        if (!taken && PLAYER_COLORS.some((c) => c.id === data.colorId)) player.colorId = data.colorId;
      }
      if (data?.teamId !== undefined && this.room.teamUpEnabled && data.teamId) {
        const count = this.room.lobbyPlayers.filter((p: any) => p.id !== senderId && p.teamId === data.teamId).length;
        if (count < 2) player.teamId = data.teamId;
      }
      this.broadcastRoom();
      return;
    }

    if (event === 'toggle_teamup' && senderId === this.room.hostSocketId && this.room.status === 'LOBBY') {
      const count = this.room.lobbyPlayers.length;
      if (!this.room.teamUpEnabled && (count <= 2 || count % 2 !== 0)) return;
      this.room.teamUpEnabled = !this.room.teamUpEnabled;
      if (!this.room.teamUpEnabled) {
        this.room.lobbyPlayers.forEach((p: any) => (p.teamId = null));
      } else {
        const teams = ['A', 'B', 'C', 'D'];
        this.room.lobbyPlayers.forEach((p: any, idx: number) => (p.teamId = teams[Math.floor(idx / 2)]));
      }
      this.broadcastRoom();
      return;
    }

    if (event === 'start_game' && senderId === this.room.hostSocketId && this.room.status === 'LOBBY') {
      if (this.room.lobbyPlayers.length < 2) return;
      if (this.room.teamUpEnabled) {
        const c = this.room.lobbyPlayers.length;
        if (c <= 2 || c % 2 !== 0) return;
        const map = new Map<string, number>();
        for (const p of this.room.lobbyPlayers) {
          if (!p.teamId) return;
          map.set(p.teamId, (map.get(p.teamId) || 0) + 1);
        }
        for (const v of map.values()) if (v !== 2) return;
      }
      this.room.lobbyPlayers.forEach((p: any, i: number) => {
        if (!p.name || !p.name.trim()) p.name = `Player ${i + 1}`;
      });
      this.room.status = 'PLAYING';
      this.room.gameState = createInitialGameState(this.room.lobbyPlayers);
      this.broadcastRoom();
      return;
    }

    if (event === 'restart_game' && senderId === this.room.hostSocketId && this.room.lobbyPlayers.length >= 2) {
      this.room.status = 'PLAYING';
      this.room.gameState = createInitialGameState(this.room.lobbyPlayers);
      this.broadcastRoom();
      return;
    }

    if (event === 'toggle_room_lock' && senderId === this.room.hostSocketId) {
      this.room.locked = !this.room.locked;
      this.broadcastRoom();
      return;
    }

    if (event === 'kick_participant' && senderId === this.room.hostSocketId && data?.targetId) {
      this.room.lobbyPlayers = this.room.lobbyPlayers.filter((p: any) => p.id !== data.targetId);
      this.room.spectators = this.room.spectators.filter((s: any) => s.id !== data.targetId);
      this.voiceParticipants.delete(data.targetId);
      const targetConn = this.clientConns.get(data.targetId);
      if (targetConn?.open) {
        targetConn.send({ type: 'event', event: 'kicked_from_room', payload: {} });
        targetConn.close();
      }
      this.syncTeamUpValidity();
      this.broadcastRoom();
      return;
    }

    if (event === 'roll_dice' && this.room.status === 'PLAYING' && this.room.gameState) {
      const gs: GameState = this.room.gameState;
      const curr = gs.players[gs.currentPlayerIndex];
      if (!curr || curr.id !== senderId) return;
      const { state, rolled, autoPass } = applyRollDice(gs);
      if (rolled === null) return;
      this.room.gameState = state;
      this.broadcast('dice_rolled', { playerId: senderId, value: rolled, autoPass, room: this.serializeRoom() });
      return;
    }

    if (event === 'move_token' && this.room.status === 'PLAYING' && this.room.gameState) {
      const gs: GameState = this.room.gameState;
      const curr = gs.players[gs.currentPlayerIndex];
      if (!curr || curr.id !== senderId) return;
      const res = applyMoveToken(gs, data?.tokenIndex);
      this.room.gameState = res.state;
      this.broadcast('token_moved', {
        playerId: senderId,
        tokenIndex: data?.tokenIndex,
        captured: res.captured,
        reachedHome: res.reachedHome,
        bonusTurn: res.bonusTurn,
        room: this.serializeRoom(),
      });
      return;
    }

    if (event === 'send_reaction' && data?.emoji) {
      const isSpec = this.room.spectators.some((s: any) => s.id === senderId);
      const cooldownMs = isSpec ? 10000 : 5000;
      const now = Date.now();
      const last = this.reactionCooldowns.get(senderId) || 0;
      if (now - last < cooldownMs) {
        ack?.({ ok: false, remainingMs: cooldownMs - (now - last) });
        return;
      }
      this.reactionCooldowns.set(senderId, now);
      const player = this.room.lobbyPlayers.find((p: any) => p.id === senderId);
      const spec = this.room.spectators.find((s: any) => s.id === senderId);
      const colorObj = player ? PLAYER_COLORS.find((c) => c.id === player.colorId) : null;
      this.broadcast('reaction_received', {
        id: `${senderId}-${now}`,
        senderId,
        senderName: player?.name || spec?.name || 'Guest',
        role: isSpec ? 'spectator' : 'player',
        colorHex: colorObj?.hex || '#94a3b8',
        emoji: String(data.emoji).slice(0, 8),
        timestamp: now,
      });
      ack?.({ ok: true, cooldownMs });
      return;
    }

    if (event === 'cheer_player' && this.room.gameState) {
      const target = this.room.gameState.players.find((p: any) => p.id === data?.targetPlayerId);
      if (!target) return;
      target.cheers = (target.cheers || 0) + 1;
      const spec = this.room.spectators.find((s: any) => s.id === senderId);
      const player = this.room.lobbyPlayers.find((p: any) => p.id === senderId);
      this.broadcast('player_cheered', {
        targetPlayerId: target.id,
        targetPlayerName: target.name,
        cheererName: spec?.name || player?.name || 'Fan',
        totalCheers: target.cheers,
        room: this.serializeRoom(),
      });
      return;
    }

    if (event === 'voice_join') {
      const isSpec = this.room.spectators.some((s: any) => s.id === senderId);
      const player = this.room.lobbyPlayers.find((p: any) => p.id === senderId);
      const spec = this.room.spectators.find((s: any) => s.id === senderId);
      const participant = {
        id: senderId,
        name: player?.name || spec?.name || 'Guest',
        role: isSpec ? 'spectator' : 'player',
        canSpeak: !isSpec,
        muted: isSpec,
      };
      this.voiceParticipants.set(senderId, participant);
      this.broadcast('voice_peer_joined', participant);
      this.broadcastRoom();
      return;
    }

    if (event === 'voice_leave') {
      if (this.voiceParticipants.delete(senderId)) {
        this.broadcast('voice_peer_left', { id: senderId });
        this.broadcastRoom();
      }
      return;
    }

    if (event === 'voice_mute_toggle') {
      const vp = this.voiceParticipants.get(senderId);
      if (vp) {
        vp.muted = vp.canSpeak ? Boolean(data?.muted) : true;
        this.broadcastRoom();
      }
    }
  }

  disconnect() {
    this.leaveVoiceP2P();
    this.clientConns.forEach((c) => c.close());
    this.clientConns.clear();
    this.hostConn?.close();
    this.peer?.destroy();
    this.peer = null;
    this.room = null;
  }
}
