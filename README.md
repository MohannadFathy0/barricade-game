# BARRICADE — Real-Time Multiplayer Strategy Board Game

A full-stack, server-authoritative multiplayer **Barricade (Quoridor-style)** strategy board game built with **React (Vite + TypeScript + Tailwind CSS)** and **Node.js (Express + Socket.io)**.

## Features

- **Two Game Modes:**
  - **1v1 Classic (9×9):** Race to reach any tile on the opponent's starting edge. Supports orthogonal movement, straight jumps, and diagonal jump fallbacks over adjacent pawns.
  - **4v4 King of the Hill (13×13):** Two teams of up to 4 players (Red vs. Blue) battle to control the highlighted **3×3 Center Hill Zone**. Teams score points each turn they outnumber the opponent inside the Hill until reaching the target score (12 points).
- **Server-Authoritative Rules & Anti-Trap Validation:**
  - Configurable barricade limit per player (**5, 7, or 9 walls**).
  - Prevents overlapping or intersecting barricades.
  - Runs **Breadth-First Search (BFS)** on every wall placement to guarantee every player retains at least one valid path to their win condition.
- **Lobby, Rooms & Matchmaking:**
  - Live-updating Public Rooms browser with Mode and Wall Limit filters.
  - Private rooms hidden from the public list with unique room codes and one-click shareable invite links (`/room/:roomId`).
  - Waiting Lobby with team switching (4v4), Ready status, and host controls.
- **Interactive UI & Polish:**
  - Dark-mode tactical aesthetic with SVG-based responsive board.
  - Highlighted valid pawn moves, translucent green/red ghost wall preview on hover, and `R` hotkey to rotate walls.
  - 30-second turn timer, remaining barricades HUD, Hill Control score bar, real-time room chat, and graceful disconnect/reconnection handling.

## Project Structure

```text
├── server/
│   ├── src/
│   │   ├── index.js          # Express + Socket.io entrypoint
│   │   ├── gameLogic.js      # Authoritative 1v1 & 4v4 game state machine
│   │   ├── pathfinding.js    # Wall geometry & BFS anti-trap validation
│   │   └── roomManager.js    # Rooms, matchmaking, teams, timers, reconnects
│   ├── tests/
│   │   └── gameEngine.test.js
│   └── package.json
└── client/
    ├── src/
    │   ├── context/SocketContext.tsx
    │   ├── components/
    │   │   ├── Lobby.tsx
    │   │   ├── CreateRoomModal.tsx
    │   │   ├── WaitingRoom.tsx
    │   │   ├── GameBoard.tsx
    │   │   ├── HUD.tsx
    │   │   └── ChatSidebar.tsx
    │   ├── types/game.ts
    │   ├── utils/gameValidation.ts
    │   └── App.tsx
    └── package.json
```

## Running Locally

### 1. Start the Backend Server

```bash
cd server
npm install
npm run dev
```

The server starts on `http://localhost:3001`.

### 2. Start the Frontend Client

In a second terminal:

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173` in two or more browser tabs/windows to play locally.

### 3. Run Backend Unit Tests

```bash
cd server
npm test
```
