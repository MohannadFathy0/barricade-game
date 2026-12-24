import crypto from 'crypto';
import {
  BOARD_CONFIG,
  createGameState,
  applyPawnMove,
  applyWallPlacement,
  applyTrickCard,
  applyTurnTimeout,
  TURN_DURATION_MS,
} from './gameLogic.js';
import { chooseBotAction, chooseProHint } from './botAI.js';

const RECONNECT_GRACE_MS = 20_000;
const BOT_THINK_MS = 650;
const BOT_NAMES = ['Nova', 'Atlas', 'Vanguard', 'Kronos', 'Helios', 'Cipher'];

function generateRoomId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let id = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    id += chars[bytes[i] % chars.length];
  }
  return id;
}

export class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map(); // roomId -> room
    this.socketToPlayer = new Map(); // socketId -> { roomId, playerId }
  }

  /**
   * Returns a sanitized snapshot of a room safe to send to a specific viewer.
   * Unused trick card details are hidden from opponents.
   */
  serializeRoom(room, viewerPlayerId = null) {
    let serializedGameState = room.gameState;
    if (room.gameState && room.gameState.mode === 'koth') {
      serializedGameState = {
        ...room.gameState,
        players: room.gameState.players.map((p) => {
          if (!p.trickCard) return p;
          if (p.id === viewerPlayerId || p.trickCard.used) {
            return p;
          }
          return {
            ...p,
            trickCard: {
              id: null,
              name: 'Secret Card',
              shortDesc: 'Hidden until played',
              needsTarget: null,
              used: false,
              hidden: true,
            },
          };
        }),
      };
    }

    return {
      id: room.id,
      name: room.name,
      mode: room.mode,
      wallLimit: room.wallLimit,
      isPrivate: room.isPrivate,
      allowHostHints: Boolean(room.allowHostHints),
      hostId: room.hostId,
      status: room.status, // 'waiting' | 'playing' | 'finished'
      maxPlayers: BOARD_CONFIG[room.mode].maxPlayers,
      players: room.players.map((p) => ({
        id: p.id,
        nickname: p.nickname,
        team: p.team,
        ready: p.ready,
        connected: p.connected,
        isBot: Boolean(p.isBot),
        botLevel: p.botLevel || null,
      })),
      gameState: serializedGameState,
      chat: room.chat.slice(-60),
      createdAt: room.createdAt,
    };
  }

  /**
   * Returns public rooms for the lobby browser.
   */
  getPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      if (!room.isPrivate && room.status === 'waiting') {
        list.push({
          id: room.id,
          name: room.name,
          mode: room.mode,
          wallLimit: room.wallLimit,
          playerCount: room.players.length,
          maxPlayers: BOARD_CONFIG[room.mode].maxPlayers,
          hostName: room.players.find((p) => p.id === room.hostId)?.nickname || 'Host',
          status: room.status,
          createdAt: room.createdAt,
        });
      }
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  broadcastLobbyList() {
    this.io.emit('lobby:list', this.getPublicRooms());
  }

  broadcastRoomUpdate(room) {
    for (const p of room.players) {
      if (p.socketId) {
        this.io.to(p.socketId).emit('room:state', this.serializeRoom(room, p.id));
      }
    }
  }

  addSystemMessage(room, text) {
    const msg = {
      id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: 'system',
      senderName: 'System',
      team: 'system',
      text,
      timestamp: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 100) room.chat.shift();
    this.io.to(room.id).emit('chat:message', msg);
  }

  createRoom({ socket, playerId, nickname, name, mode, wallLimit, isPrivate, allowHostHints }) {
    const validMode = mode === 'koth' ? 'koth' : '1v1';
    const validWallLimit = [5, 7, 9].includes(Number(wallLimit)) ? Number(wallLimit) : 7;
    const roomName = (name || `${nickname}'s Arena`).trim().slice(0, 36);

    let roomId = generateRoomId();
    while (this.rooms.has(roomId)) {
      roomId = generateRoomId();
    }

    const hostPlayer = {
      id: playerId,
      socketId: socket.id,
      nickname: (nickname || 'Commander').trim().slice(0, 20),
      team: validMode === 'koth' ? 'ffa' : 'gold',
      ready: true,
      connected: true,
      disconnectTimer: null,
    };

    const room = {
      id: roomId,
      name: roomName,
      mode: validMode,
      wallLimit: validWallLimit,
      isPrivate: Boolean(isPrivate),
      allowHostHints: Boolean(allowHostHints),
      hostId: playerId,
      status: 'waiting',
      players: [hostPlayer],
      gameState: null,
      chat: [],
      turnTimer: null,
      botTimer: null,
      createdAt: Date.now(),
    };

    this.rooms.set(roomId, room);
    this.socketToPlayer.set(socket.id, { roomId, playerId });
    socket.join(roomId);

    this.addSystemMessage(room, `${hostPlayer.nickname} created the room.`);
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();

    return { ok: true, room: this.serializeRoom(room, playerId) };
  }

  joinRoom({ socket, roomId, playerId, nickname }) {
    const cleanId = (roomId || '').trim().toUpperCase();
    const room = this.rooms.get(cleanId);
    if (!room) {
      return { ok: false, error: 'Room not found. Check the room code or invite link.' };
    }

    // Check if player is reconnecting
    const existing = room.players.find((p) => p.id === playerId);
    if (existing) {
      if (existing.disconnectTimer) {
        clearTimeout(existing.disconnectTimer);
        existing.disconnectTimer = null;
      }
      existing.socketId = socket.id;
      existing.connected = true;
      if (nickname) existing.nickname = nickname.trim().slice(0, 20);
      if (room.gameState) {
        const gp = room.gameState.players.find((p) => p.id === playerId);
        if (gp) gp.connected = true;
      }
      this.socketToPlayer.set(socket.id, { roomId: room.id, playerId });
      socket.join(room.id);
      this.addSystemMessage(room, `${existing.nickname} reconnected.`);
      this.broadcastRoomUpdate(room);
      return { ok: true, room: this.serializeRoom(room, playerId) };
    }

    if (room.status !== 'waiting') {
      return { ok: false, error: 'Match is already in progress.' };
    }

    const maxPlayers = BOARD_CONFIG[room.mode].maxPlayers;
    if (room.players.length >= maxPlayers) {
      return { ok: false, error: 'Room is full.' };
    }

    // Assign team/role
    let team = 'cyan';
    if (room.mode === 'koth') {
      team = 'ffa';
    } else {
      team = room.players.length === 0 ? 'gold' : 'cyan';
    }

    const newPlayer = {
      id: playerId,
      socketId: socket.id,
      nickname: (nickname || 'Player').trim().slice(0, 20),
      team,
      ready: false,
      connected: true,
      disconnectTimer: null,
    };

    room.players.push(newPlayer);
    this.socketToPlayer.set(socket.id, { roomId: room.id, playerId });
    socket.join(room.id);

    this.addSystemMessage(room, `${newPlayer.nickname} joined the room.`);
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();

    return { ok: true, room: this.serializeRoom(room, playerId) };
  }

  switchTeam(socketId, targetTeam) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || room.status !== 'waiting' || room.mode !== '4v4') {
      return { ok: false, error: 'Team switching is only available in 4v4 waiting rooms.' };
    }
    if (targetTeam !== 'red' && targetTeam !== 'blue') {
      return { ok: false, error: 'Invalid team.' };
    }

    const teamCount = room.players.filter((p) => p.team === targetTeam).length;
    if (teamCount >= 4) {
      return { ok: false, error: `${targetTeam === 'red' ? 'Red' : 'Blue'} Team is full (4/4).` };
    }

    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    player.team = targetTeam;
    this.broadcastRoomUpdate(room);
    return { ok: true };
  }

  toggleReady(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || room.status !== 'waiting') return { ok: false, error: 'Room not in waiting state.' };

    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) return { ok: false, error: 'Player not found.' };

    player.ready = !player.ready;
    this.broadcastRoomUpdate(room);
    return { ok: true };
  }

  addBot(socketId, difficulty = 'medium') {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || room.status !== 'waiting') return { ok: false, error: 'Can only add bots in the waiting lobby.' };
    if (room.hostId !== ref.playerId) return { ok: false, error: 'Only the host can add bots.' };

    const maxPlayers = BOARD_CONFIG[room.mode].maxPlayers;
    if (room.players.length >= maxPlayers) {
      return { ok: false, error: 'Room is already full.' };
    }

    const level = ['easy', 'medium', 'hard'].includes(difficulty) ? difficulty : 'medium';
    const label = level.charAt(0).toUpperCase() + level.slice(1);
    const botIndex = room.players.filter((p) => p.isBot).length;
    const baseName = BOT_NAMES[botIndex % BOT_NAMES.length];
    const botId = `bot_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

    const botPlayer = {
      id: botId,
      socketId: null,
      nickname: `Bot ${baseName} (${label})`,
      team: room.mode === 'koth' ? 'ffa' : 'cyan',
      ready: true,
      connected: true,
      isBot: true,
      botLevel: level,
      disconnectTimer: null,
    };

    room.players.push(botPlayer);
    this.addSystemMessage(room, `${botPlayer.nickname} joined the arena.`);
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();
    return { ok: true };
  }

  removeBot(socketId, botId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || room.status !== 'waiting') return { ok: false, error: 'Can only remove bots in the waiting lobby.' };
    if (room.hostId !== ref.playerId) return { ok: false, error: 'Only the host can remove bots.' };

    const idx = room.players.findIndex((p) => p.id === botId && p.isBot);
    if (idx === -1) return { ok: false, error: 'Bot not found.' };

    const [removed] = room.players.splice(idx, 1);
    this.addSystemMessage(room, `${removed.nickname} was removed.`);
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();
    return { ok: true };
  }

  startGame(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room) return { ok: false, error: 'Room not found.' };

    if (room.hostId !== ref.playerId) {
      return { ok: false, error: 'Only the room host can start the match.' };
    }

    if (room.mode === '1v1' && room.players.length < 2) {
      return { ok: false, error: '1v1 Classic requires 2 players to start.' };
    }

    if (room.mode === 'koth' && room.players.length < 2) {
      return { ok: false, error: 'King of the Hill requires at least 2 players (up to 5) to start.' };
    }

    const unready = room.players.filter((p) => p.id !== room.hostId && !p.ready);
    if (unready.length > 0) {
      return { ok: false, error: `Waiting for ${unready.map((p) => p.nickname).join(', ')} to ready up.` };
    }

    room.status = 'playing';
    room.gameState = createGameState({
      mode: room.mode,
      wallLimit: room.wallLimit,
      lobbyPlayers: room.players,
    });

    this.scheduleTurnTimer(room);
    this.addSystemMessage(
      room,
      room.mode === 'koth'
        ? 'Match started! Each commander received 1 secret balanced trick card.'
        : 'Match started! Good luck, commanders.'
    );
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();

    return { ok: true };
  }

  scheduleTurnTimer(room) {
    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }

    if (!room.gameState || room.gameState.status !== 'playing') return;

    const currentPlayer = room.gameState.players[room.gameState.currentTurnIndex];

    // If it's a bot's turn, schedule its AI action shortly
    if (currentPlayer?.isBot) {
      room.botTimer = setTimeout(() => {
        if (!room.gameState || room.gameState.status !== 'playing') return;
        const active = room.gameState.players[room.gameState.currentTurnIndex];
        if (!active || active.id !== currentPlayer.id) return;

        const action = chooseBotAction(room.gameState, active.id, active.botLevel || 'medium');
        let result = { ok: false };
        if (action?.type === 'wall') {
          result = applyWallPlacement(
            room.gameState,
            active.id,
            action.row,
            action.col,
            action.orientation
          );
        } else if (action?.type === 'move') {
          result = applyPawnMove(room.gameState, active.id, action.row, action.col);
        }

        if (!result.ok) {
          applyTurnTimeout(room.gameState);
        }

        if (room.gameState.status === 'finished') {
          room.status = 'finished';
          this.addSystemMessage(room, `Victory! ${room.gameState.winner.reason}`);
        } else {
          this.scheduleTurnTimer(room);
        }
        this.broadcastRoomUpdate(room);
      }, BOT_THINK_MS);
      return;
    }

    room.turnTimer = setTimeout(() => {
      if (!room.gameState || room.gameState.status !== 'playing') return;
      const timedOutPlayer = room.gameState.players[room.gameState.currentTurnIndex];
      applyTurnTimeout(room.gameState);
      this.addSystemMessage(room, `${timedOutPlayer?.nickname || 'Player'} timed out — auto-moved to best position.`);

      if (room.gameState.status === 'finished') {
        room.status = 'finished';
      } else {
        this.scheduleTurnTimer(room);
      }
      this.broadcastRoomUpdate(room);
    }, TURN_DURATION_MS + 350);
  }

  handleMovePawn(socketId, { row, col }) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || !room.gameState) return { ok: false, error: 'No active game.' };

    const result = applyPawnMove(room.gameState, ref.playerId, row, col);
    if (!result.ok) return result;

    if (result.skippedNames?.length) {
      for (const name of result.skippedNames) {
        this.addSystemMessage(room, `${name}'s turn was skipped (Frozen)!`);
      }
    }

    if (room.gameState.status === 'finished') {
      room.status = 'finished';
      if (room.turnTimer) clearTimeout(room.turnTimer);
      this.addSystemMessage(room, `Victory! ${room.gameState.winner.reason}`);
    } else if (!result.doubleStepContinuing) {
      this.scheduleTurnTimer(room);
    }

    this.broadcastRoomUpdate(room);
    return { ok: true };
  }

  handlePlaceWall(socketId, { row, col, orientation }) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || !room.gameState) return { ok: false, error: 'No active game.' };

    const result = applyWallPlacement(room.gameState, ref.playerId, row, col, orientation);
    if (!result.ok) return result;

    if (result.skippedNames?.length) {
      for (const name of result.skippedNames) {
        this.addSystemMessage(room, `${name}'s turn was skipped (Frozen)!`);
      }
    }

    if (room.gameState.status === 'finished') {
      room.status = 'finished';
      if (room.turnTimer) clearTimeout(room.turnTimer);
      this.addSystemMessage(room, `Victory! ${room.gameState.winner.reason}`);
    } else {
      this.scheduleTurnTimer(room);
    }

    this.broadcastRoomUpdate(room);
    return { ok: true };
  }

  handleUseTrickCard(socketId, payload) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || !room.gameState) return { ok: false, error: 'No active game.' };

    const result = applyTrickCard(room.gameState, ref.playerId, payload || {});
    if (!result.ok) return result;

    if (result.summary) {
      this.addSystemMessage(room, result.summary);
    }
    this.broadcastRoomUpdate(room);
    return { ok: true, summary: result.summary };
  }

  handleRequestHint(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room || !room.gameState || room.gameState.status !== 'playing') {
      return { ok: false, error: 'No active game.' };
    }
    if (!room.allowHostHints) {
      return { ok: false, error: 'Host hints are disabled in this room.' };
    }
    if (room.hostId !== ref.playerId) {
      return { ok: false, error: 'Hints are available to the room host only.' };
    }
    const current = room.gameState.players[room.gameState.currentTurnIndex];
    if (!current || current.id !== ref.playerId) {
      return { ok: false, error: 'You can only request a hint on your turn.' };
    }

    const hint = chooseProHint(room.gameState, ref.playerId);
    if (!hint) return { ok: false, error: 'No hint available.' };
    return { ok: true, hint };
  }

  handleChat(socketId, text) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return;
    const room = this.rooms.get(ref.roomId);
    if (!room) return;
    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) return;

    const cleanText = String(text || '').trim().slice(0, 300);
    if (!cleanText) return;

    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderId: player.id,
      senderName: player.nickname,
      team: player.team,
      text: cleanText,
      timestamp: Date.now(),
    };
    room.chat.push(msg);
    if (room.chat.length > 100) room.chat.shift();
    this.io.to(room.id).emit('chat:message', msg);
  }

  resetToLobby(socketId) {
    const ref = this.socketToPlayer.get(socketId);
    if (!ref) return { ok: false, error: 'Not in a room.' };
    const room = this.rooms.get(ref.roomId);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostId !== ref.playerId) {
      return { ok: false, error: 'Only the host can return the room to lobby.' };
    }

    if (room.turnTimer) {
      clearTimeout(room.turnTimer);
      room.turnTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }

    room.status = 'waiting';
    room.gameState = null;
    room.players = room.players.filter((p) => p.connected || p.isBot);
    for (const p of room.players) {
      p.ready = p.id === room.hostId || Boolean(p.isBot);
    }

    this.addSystemMessage(room, 'Returned to waiting lobby for a rematch.');
    this.broadcastRoomUpdate(room);
    this.broadcastLobbyList();
    return { ok: true };
  }

  leaveRoom(socket) {
    const ref = this.socketToPlayer.get(socket.id);
    if (!ref) return;
    const room = this.rooms.get(ref.roomId);
    this.socketToPlayer.delete(socket.id);
    socket.leave(ref.roomId);

    if (!room) return;

    const playerIdx = room.players.findIndex((p) => p.id === ref.playerId);
    if (playerIdx === -1) return;
    const [player] = room.players.splice(playerIdx, 1);

    if (player.disconnectTimer) {
      clearTimeout(player.disconnectTimer);
    }

    if (room.status === 'playing' && room.gameState) {
      this.handleForfeitCheck(room, player);
    }

    const hasHumans = room.players.some((p) => !p.isBot);
    if (room.players.length === 0 || !hasHumans) {
      if (room.turnTimer) clearTimeout(room.turnTimer);
      if (room.botTimer) clearTimeout(room.botTimer);
      this.rooms.delete(room.id);
    } else {
      if (room.hostId === player.id) {
        const nextHost = room.players.find((p) => !p.isBot) || room.players[0];
        room.hostId = nextHost.id;
        nextHost.ready = true;
        this.addSystemMessage(room, `${nextHost.nickname} is now the room host.`);
      }
      this.addSystemMessage(room, `${player.nickname} left the room.`);
      this.broadcastRoomUpdate(room);
    }

    this.broadcastLobbyList();
  }

  handleDisconnect(socket) {
    const ref = this.socketToPlayer.get(socket.id);
    if (!ref) return;
    const room = this.rooms.get(ref.roomId);
    this.socketToPlayer.delete(socket.id);

    if (!room) return;
    const player = room.players.find((p) => p.id === ref.playerId);
    if (!player) return;

    // If waiting in lobby, remove immediately
    if (room.status === 'waiting') {
      room.players = room.players.filter((p) => p.id !== player.id);
      if (room.players.length === 0) {
        this.rooms.delete(room.id);
      } else {
        if (room.hostId === player.id) {
          room.hostId = room.players[0].id;
          room.players[0].ready = true;
        }
        this.addSystemMessage(room, `${player.nickname} disconnected.`);
        this.broadcastRoomUpdate(room);
      }
      this.broadcastLobbyList();
      return;
    }

    // In-game: mark disconnected & give grace period to reconnect
    player.connected = false;
    if (room.gameState) {
      const gp = room.gameState.players.find((p) => p.id === player.id);
      if (gp) gp.connected = false;
    }

    this.addSystemMessage(
      room,
      `${player.nickname} disconnected. Waiting ${RECONNECT_GRACE_MS / 1000}s for reconnection...`
    );
    this.broadcastRoomUpdate(room);

    player.disconnectTimer = setTimeout(() => {
      if (player.connected) return;
      this.handleForfeitCheck(room, player);
      const anyConnected = room.players.some((p) => p.connected);
      if (!anyConnected) {
        if (room.turnTimer) clearTimeout(room.turnTimer);
        this.rooms.delete(room.id);
        this.broadcastLobbyList();
      } else {
        this.broadcastRoomUpdate(room);
      }
    }, RECONNECT_GRACE_MS);
  }

  handleForfeitCheck(room, disconnectedPlayer) {
    if (!room.gameState || room.gameState.status !== 'playing') return;

    if (room.mode === '1v1') {
      const opponent = room.gameState.players.find((p) => p.id !== disconnectedPlayer.id);
      if (opponent) {
        room.gameState.status = 'finished';
        room.status = 'finished';
        if (room.turnTimer) clearTimeout(room.turnTimer);
        room.gameState.winner = {
          type: 'player',
          id: opponent.id,
          name: opponent.nickname,
          team: opponent.team,
          reason: `${disconnectedPlayer.nickname} forfeited (disconnected).`,
        };
        this.addSystemMessage(room, `${opponent.nickname} wins by forfeit!`);
      }
    } else if (room.mode === 'koth') {
      const alive = room.players.filter((p) => p.connected);
      if (alive.length === 1) {
        const survivor = alive[0];
        room.gameState.status = 'finished';
        room.status = 'finished';
        if (room.turnTimer) clearTimeout(room.turnTimer);
        room.gameState.winner = {
          type: 'player',
          id: survivor.id,
          name: survivor.nickname,
          team: survivor.team,
          reason: `${survivor.nickname} is the last commander standing!`,
        };
        this.addSystemMessage(room, `${survivor.nickname} wins by forfeit!`);
      }
    }
  }
}
