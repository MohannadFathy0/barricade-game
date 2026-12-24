import express from 'express';
import http from 'http';
import cors from 'cors';
import { Server } from 'socket.io';
import { RoomManager } from './roomManager.js';

const PORT = process.env.PORT || 3001;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || true;

const app = express();
app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
app.use(express.json());

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: CLIENT_ORIGIN,
    methods: ['GET', 'POST'],
  },
});

const roomManager = new RoomManager(io);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', rooms: roomManager.rooms.size });
});

app.get('/api/rooms', (_req, res) => {
  res.json(roomManager.getPublicRooms());
});

io.on('connection', (socket) => {
  // Send initial public rooms list on connect
  socket.emit('lobby:list', roomManager.getPublicRooms());

  socket.on('lobby:get', () => {
    socket.emit('lobby:list', roomManager.getPublicRooms());
  });

  socket.on('room:create', (payload, callback) => {
    const res = roomManager.createRoom({ socket, ...payload });
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:join', (payload, callback) => {
    const res = roomManager.joinRoom({ socket, ...payload });
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:leave', () => {
    roomManager.leaveRoom(socket);
  });

  socket.on('room:switch_team', ({ team }, callback) => {
    const res = roomManager.switchTeam(socket.id, team);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:toggle_ready', (_payload, callback) => {
    const res = roomManager.toggleReady(socket.id);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:add_bot', ({ difficulty }, callback) => {
    const res = roomManager.addBot(socket.id, difficulty);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:remove_bot', ({ botId }, callback) => {
    const res = roomManager.removeBot(socket.id, botId);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:start', (_payload, callback) => {
    const res = roomManager.startGame(socket.id);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('room:rematch', (_payload, callback) => {
    const res = roomManager.resetToLobby(socket.id);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('game:move_pawn', ({ row, col }, callback) => {
    const res = roomManager.handleMovePawn(socket.id, { row, col });
    if (typeof callback === 'function') callback(res);
  });

  socket.on('game:place_wall', ({ row, col, orientation }, callback) => {
    const res = roomManager.handlePlaceWall(socket.id, { row, col, orientation });
    if (typeof callback === 'function') callback(res);
  });

  socket.on('game:use_trick', (payload, callback) => {
    const res = roomManager.handleUseTrickCard(socket.id, payload);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('game:request_hint', (_payload, callback) => {
    const res = roomManager.handleRequestHint(socket.id);
    if (typeof callback === 'function') callback(res);
  });

  socket.on('chat:send', ({ text }) => {
    roomManager.handleChat(socket.id, text);
  });

  socket.on('disconnect', () => {
    roomManager.handleDisconnect(socket);
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[Barricade Server] Listening on http://0.0.0.0:${PORT}`);
});
