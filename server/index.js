import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  PLAYER_COLORS,
  createInitialGameState,
  applyRollDice,
  applyMoveToken,
} from '../shared/ludoEngine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

/** @type {Map<string, any>} */
const rooms = new Map();

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  for (let i = 0; i < 6; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(id) ? generateRoomId() : id;
}

function getAvailableColor(room, preferredColorId) {
  const used = new Set(room.lobbyPlayers.map((p) => p.colorId));
  if (preferredColorId && !used.has(preferredColorId)) return preferredColorId;
  const free = PLAYER_COLORS.find((c) => !used.has(c.id));
  return free ? free.id : PLAYER_COLORS[0].id;
}

function serializeRoom(room) {
  return {
    roomId: room.roomId,
    hostSocketId: room.hostSocketId,
    status: room.status, // 'LOBBY' | 'PLAYING'
    locked: Boolean(room.locked),
    teamUpEnabled: Boolean(room.teamUpEnabled),
    lobbyPlayers: room.lobbyPlayers,
    spectators: room.spectators,
    gameState: room.gameState,
    voiceParticipants: Array.from(room.voiceParticipants.values()),
  };
}

function syncTeamUpValidity(room) {
  const count = room.lobbyPlayers.length;
  if (count <= 2 || count % 2 !== 0) {
    room.teamUpEnabled = false;
    room.lobbyPlayers.forEach((p) => {
      p.teamId = null;
    });
  }
}

function broadcastRoom(room) {
  io.to(room.roomId).emit('room_update', serializeRoom(room));
}

io.on('connection', (socket) => {
  socket.on('create_room', ({ name, colorId, clientId }, ack) => {
    const roomId = generateRoomId();
    const cleanName = (name || 'Host').trim().slice(0, 18) || 'Host';
    const chosenColor = PLAYER_COLORS.some((c) => c.id === colorId) ? colorId : PLAYER_COLORS[0].id;
    const cid = clientId || socket.id;

    const room = {
      roomId,
      hostSocketId: socket.id,
      hostClientId: cid,
      status: 'LOBBY',
      locked: false,
      teamUpEnabled: false,
      lobbyPlayers: [
        {
          id: socket.id,
          clientId: cid,
          name: cleanName,
          colorId: chosenColor,
          teamId: null,
          isAI: false,
        },
      ],
      spectators: [],
      gameState: null,
      reactionCooldowns: new Map(),
      voiceParticipants: new Map(),
    };

    rooms.set(roomId, room);
    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.role = 'player';
    socket.data.clientId = cid;

    if (typeof ack === 'function') {
      ack({ ok: true, roomId, role: 'player', selfId: socket.id, room: serializeRoom(room) });
    }
  });

  socket.on('join_room', ({ roomId, name, colorId, asSpectator, clientId }, ack) => {
    const code = (roomId || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Room not found. Check the Game ID.' });
      return;
    }

    const cleanName = (name || (asSpectator ? 'Spectator' : 'Player')).trim().slice(0, 18) || 'Guest';
    const cid = clientId || socket.id;

    if (room.locked) {
      if (typeof ack === 'function') ack({ ok: false, error: 'This room is locked by the host.' });
      return;
    }

    if (asSpectator) {
      const spectator = {
        id: socket.id,
        clientId: cid,
        name: cleanName,
        cheeredPlayerId: null,
      };
      room.spectators.push(spectator);
      socket.join(code);
      socket.data.roomId = code;
      socket.data.role = 'spectator';
      socket.data.clientId = cid;
      broadcastRoom(room);
      if (typeof ack === 'function') {
        ack({ ok: true, roomId: code, role: 'spectator', selfId: socket.id, room: serializeRoom(room) });
      }
      return;
    }

    if (room.status !== 'LOBBY') {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Game already started! You can join as a Spectator instead.' });
      }
      return;
    }

    if (room.lobbyPlayers.length >= 8) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Room is full (8/8 players). You can join as a Spectator!' });
      }
      return;
    }

    const assignedColor = getAvailableColor(room, colorId);
    room.lobbyPlayers.push({
      id: socket.id,
      clientId: cid,
      name: cleanName,
      colorId: assignedColor,
      teamId: null,
      isAI: false,
    });

    socket.join(code);
    socket.data.roomId = code;
    socket.data.role = 'player';
    socket.data.clientId = cid;
    syncTeamUpValidity(room);
    broadcastRoom(room);

    if (typeof ack === 'function') {
      ack({ ok: true, roomId: code, role: 'player', selfId: socket.id, room: serializeRoom(room) });
    }
  });

  socket.on('reconnect_room', ({ roomId, clientId }, ack) => {
    const code = (roomId || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room || !clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Room expired.' });
      return;
    }

    const lobbyPlayer = room.lobbyPlayers.find((p) => p.clientId === clientId);
    if (lobbyPlayer) {
      const oldId = lobbyPlayer.id;
      lobbyPlayer.id = socket.id;
      if (room.hostClientId === clientId || room.hostSocketId === oldId) {
        room.hostSocketId = socket.id;
      }
      if (room.gameState) {
        const gsPlayer = room.gameState.players.find((p) => p.id === oldId || p.id === clientId);
        if (gsPlayer) gsPlayer.id = socket.id;
      }
      socket.join(code);
      socket.data.roomId = code;
      socket.data.role = 'player';
      socket.data.clientId = clientId;
      broadcastRoom(room);
      if (typeof ack === 'function') {
        ack({ ok: true, roomId: code, role: 'player', selfId: socket.id, room: serializeRoom(room) });
      }
      return;
    }

    const spectator = room.spectators.find((s) => s.clientId === clientId);
    if (spectator) {
      spectator.id = socket.id;
      socket.join(code);
      socket.data.roomId = code;
      socket.data.role = 'spectator';
      socket.data.clientId = clientId;
      broadcastRoom(room);
      if (typeof ack === 'function') {
        ack({ ok: true, roomId: code, role: 'spectator', selfId: socket.id, room: serializeRoom(room) });
      }
      return;
    }

    if (typeof ack === 'function') ack({ ok: false, error: 'Session not found in room.' });
  });

  socket.on('update_lobby_player', ({ name, colorId, teamId }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.status !== 'LOBBY') return;
    const player = room.lobbyPlayers.find((p) => p.id === socket.id);
    if (!player) return;

    if (typeof name === 'string') {
      player.name = name.slice(0, 18);
    }
    if (colorId) {
      const takenByOther = room.lobbyPlayers.some((p) => p.id !== socket.id && p.colorId === colorId);
      if (!takenByOther && PLAYER_COLORS.some((c) => c.id === colorId)) {
        player.colorId = colorId;
      }
    }
    if (teamId !== undefined && room.teamUpEnabled) {
      if (teamId) {
        const teamCount = room.lobbyPlayers.filter((p) => p.id !== socket.id && p.teamId === teamId).length;
        if (teamCount < 2) {
          player.teamId = teamId;
        }
      }
    }
    broadcastRoom(room);
  });

  socket.on('toggle_teamup', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    const count = room.lobbyPlayers.length;
    if (!room.teamUpEnabled && (count <= 2 || count % 2 !== 0)) return;
    room.teamUpEnabled = !room.teamUpEnabled;
    if (!room.teamUpEnabled) {
      room.lobbyPlayers.forEach((p) => {
        p.teamId = null;
      });
    } else {
      // Auto-pair all players into 2-member teams (no solo allowed)
      const teamNames = ['A', 'B', 'C', 'D'];
      room.lobbyPlayers.forEach((p, idx) => {
        p.teamId = teamNames[Math.floor(idx / 2)];
      });
    }
    broadcastRoom(room);
  });

  socket.on('start_game', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id || room.status !== 'LOBBY') return;
    if (room.lobbyPlayers.length < 2) return;

    if (room.teamUpEnabled) {
      const count = room.lobbyPlayers.length;
      if (count <= 2 || count % 2 !== 0) return;
      const counts = new Map();
      for (const p of room.lobbyPlayers) {
        if (!p.teamId) return; // No solo allowed
        counts.set(p.teamId, (counts.get(p.teamId) || 0) + 1);
      }
      for (const c of counts.values()) {
        if (c !== 2) return; // Strictly 2 members per team
      }
    }

    room.lobbyPlayers.forEach((p, i) => {
      if (!p.name || !p.name.trim()) p.name = `Player ${i + 1}`;
    });
    room.status = 'PLAYING';
    room.gameState = createInitialGameState(room.lobbyPlayers);
    broadcastRoom(room);
  });

  socket.on('restart_game', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id || room.lobbyPlayers.length < 2) return;
    room.status = 'PLAYING';
    room.gameState = createInitialGameState(room.lobbyPlayers);
    broadcastRoom(room);
  });

  socket.on('toggle_room_lock', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id) return;
    room.locked = !room.locked;
    broadcastRoom(room);
  });

  socket.on('kick_participant', ({ targetId }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.hostSocketId !== socket.id || !targetId || targetId === socket.id) return;
    room.lobbyPlayers = room.lobbyPlayers.filter((p) => p.id !== targetId);
    room.spectators = room.spectators.filter((s) => s.id !== targetId);
    room.voiceParticipants.delete(targetId);
    syncTeamUpValidity(room);
    const targetSocket = io.sockets.sockets.get(targetId);
    if (targetSocket) {
      targetSocket.emit('kicked_from_room');
      targetSocket.leave(room.roomId);
      targetSocket.data.roomId = null;
    }
    broadcastRoom(room);
  });

  socket.on('roll_dice', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.status !== 'PLAYING' || !room.gameState) return;
    const current = room.gameState.players[room.gameState.currentPlayerIndex];
    if (!current || current.id !== socket.id) return;

    const { state, rolled, autoPass } = applyRollDice(room.gameState);
    if (rolled === null) return;
    room.gameState = state;
    io.to(room.roomId).emit('dice_rolled', {
      playerId: socket.id,
      value: rolled,
      autoPass,
      room: serializeRoom(room),
    });
  });

  socket.on('move_token', ({ tokenIndex }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || room.status !== 'PLAYING' || !room.gameState) return;
    const current = room.gameState.players[room.gameState.currentPlayerIndex];
    if (!current || current.id !== socket.id) return;

    const result = applyMoveToken(room.gameState, tokenIndex);
    room.gameState = result.state;
    io.to(room.roomId).emit('token_moved', {
      playerId: socket.id,
      tokenIndex,
      captured: result.captured,
      reachedHome: result.reachedHome,
      bonusTurn: result.bonusTurn,
      room: serializeRoom(room),
    });
  });

  socket.on('send_reaction', ({ emoji }, ack) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !emoji) return;

    const isSpectator = socket.data.role === 'spectator';
    const cooldownMs = isSpectator ? 10000 : 5000;
    const now = Date.now();
    const lastSent = room.reactionCooldowns.get(socket.id) || 0;

    if (now - lastSent < cooldownMs) {
      const remainingMs = cooldownMs - (now - lastSent);
      if (typeof ack === 'function') ack({ ok: false, remainingMs });
      return;
    }

    room.reactionCooldowns.set(socket.id, now);
    const player = room.lobbyPlayers.find((p) => p.id === socket.id);
    const spectator = room.spectators.find((s) => s.id === socket.id);
    const colorObj = player ? PLAYER_COLORS.find((c) => c.id === player.colorId) : null;

    io.to(room.roomId).emit('reaction_received', {
      id: `${socket.id}-${now}`,
      senderId: socket.id,
      senderName: player?.name || spectator?.name || 'Guest',
      role: isSpectator ? 'spectator' : 'player',
      colorHex: colorObj?.hex || '#94a3b8',
      emoji: String(emoji).slice(0, 8),
      timestamp: now,
    });

    if (typeof ack === 'function') ack({ ok: true, cooldownMs });
  });

  socket.on('cheer_player', ({ targetPlayerId }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !room.gameState) return;
    const target = room.gameState.players.find((p) => p.id === targetPlayerId);
    if (!target) return;

    target.cheers = (target.cheers || 0) + 1;
    const spectator = room.spectators.find((s) => s.id === socket.id);
    const player = room.lobbyPlayers.find((p) => p.id === socket.id);
    if (spectator) spectator.cheeredPlayerId = targetPlayerId;

    io.to(room.roomId).emit('player_cheered', {
      targetPlayerId,
      targetPlayerName: target.name,
      cheererName: spectator?.name || player?.name || 'Fan',
      totalCheers: target.cheers,
      room: serializeRoom(room),
    });
  });

  // --- WebRTC Voice Chat Signaling ---
  socket.on('voice_join', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return;
    const isSpectator = socket.data.role === 'spectator';
    const player = room.lobbyPlayers.find((p) => p.id === socket.id);
    const spectator = room.spectators.find((s) => s.id === socket.id);

    const participant = {
      id: socket.id,
      name: player?.name || spectator?.name || 'Guest',
      role: isSpectator ? 'spectator' : 'player',
      canSpeak: !isSpectator,
      muted: isSpectator ? true : false,
    };

    room.voiceParticipants.set(socket.id, participant);
    socket.to(room.roomId).emit('voice_peer_joined', participant);
    broadcastRoom(room);
  });

  socket.on('voice_leave', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return;
    if (room.voiceParticipants.delete(socket.id)) {
      socket.to(room.roomId).emit('voice_peer_left', { id: socket.id });
      broadcastRoom(room);
    }
  });

  socket.on('voice_mute_toggle', ({ muted }) => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return;
    const participant = room.voiceParticipants.get(socket.id);
    if (!participant) return;
    // Spectators cannot unmute
    participant.muted = participant.canSpeak ? Boolean(muted) : true;
    broadcastRoom(room);
  });

  socket.on('webrtc_offer', ({ toPeerId, sdp }) => {
    io.to(toPeerId).emit('webrtc_offer', { fromPeerId: socket.id, sdp });
  });

  socket.on('webrtc_answer', ({ toPeerId, sdp }) => {
    io.to(toPeerId).emit('webrtc_answer', { fromPeerId: socket.id, sdp });
  });

  socket.on('webrtc_ice', ({ toPeerId, candidate }) => {
    io.to(toPeerId).emit('webrtc_ice', { fromPeerId: socket.id, candidate });
  });

  socket.on('disconnect', () => {
    const roomId = socket.data.roomId;
    if (!roomId) return;
    const room = rooms.get(roomId);
    if (!room) return;

    if (room.voiceParticipants.delete(socket.id)) {
      socket.to(roomId).emit('voice_peer_left', { id: socket.id });
    }

    if (socket.data.role === 'spectator') {
      room.spectators = room.spectators.filter((s) => s.id !== socket.id);
    } else if (room.status === 'LOBBY') {
      // Keep room alive briefly or remove if no game in progress
      room.lobbyPlayers = room.lobbyPlayers.filter((p) => p.id !== socket.id);
      if (room.hostSocketId === socket.id && room.lobbyPlayers.length > 0) {
        room.hostSocketId = room.lobbyPlayers[0].id;
        room.hostClientId = room.lobbyPlayers[0].clientId;
      }
      syncTeamUpValidity(room);
    }

    // Only delete empty rooms if they are still in LOBBY; keep PLAYING rooms alive for auto-reconnect
    if (room.status === 'LOBBY' && room.lobbyPlayers.length === 0 && room.spectators.length === 0) {
      rooms.delete(roomId);
    } else {
      broadcastRoom(room);
    }
  });
});

// Serve built frontend in production
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Ludo 3D Arena server listening on port ${PORT}`);
});
