export type GameMode = '1v1' | 'koth';
export type WallLimit = 5 | 7 | 9;
export type WallOrientation = 'H' | 'V';
export type TeamId = 'gold' | 'cyan' | 'ffa';

export interface Position {
  row: number;
  col: number;
}

export interface Wall {
  id?: string;
  row: number;
  col: number;
  orientation: WallOrientation;
  placedBy?: string;
  team?: TeamId;
  color?: string;
}

export type BotLevel = 'easy' | 'medium' | 'hard';

export type TrickCardId =
  | 'double_step'
  | 'phase_walk'
  | 'freeze'
  | 'wall_breaker'
  | 'fortify'
  | 'diagonal_dash'
  | 'knockback'
  | 'wall_snatch'
  | 'shield';

export interface TrickCardState {
  id: TrickCardId | null;
  name: string;
  shortDesc: string;
  needsTarget: 'opponent' | 'wall' | null;
  used: boolean;
  hidden?: boolean;
}

export interface ActiveTrickState {
  playerId: string;
  cardId: TrickCardId;
  step?: 1 | 2;
  blockCenterWin?: boolean;
}

export type HintAction =
  | { type: 'move'; row: number; col: number }
  | { type: 'wall'; row: number; col: number; orientation: WallOrientation };

export interface LobbyPlayer {
  id: string;
  nickname: string;
  team: TeamId;
  ready: boolean;
  connected: boolean;
  isBot?: boolean;
  botLevel?: BotLevel | null;
  trickCard?: TrickCardState;
  skipNextTurn?: boolean;
  shielded?: boolean;
}

export interface GamePlayer {
  id: string;
  nickname: string;
  team: TeamId;
  color: string;
  pos: Position;
  targetRow: number | null;
  wallsRemaining: number;
  connected: boolean;
  isBot?: boolean;
  botLevel?: BotLevel | null;
  trickCard?: TrickCardState;
  skipNextTurn?: boolean;
  shielded?: boolean;
}

export interface HillZone {
  minRow: number;
  maxRow: number;
  minCol: number;
  maxCol: number;
}

export interface WinnerInfo {
  type: 'player' | 'team';
  id: string;
  name: string;
  team: TeamId;
  reason: string;
}

export interface GameState {
  mode: GameMode;
  boardSize: number;
  hillZone: HillZone | null;
  wallLimit: WallLimit;
  players: GamePlayer[];
  walls: Wall[];
  currentTurnIndex: number;
  turnNumber: number;
  turnStartedAt: number;
  turnDurationMs: number;
  scores: Record<string, number> | null;
  targetScore: number | null;
  hillControl: {
    occupants: string[];
    controllerId: string | null;
    controllerName: string | null;
  } | null;
  activeTrick?: ActiveTrickState | null;
  winner: WinnerInfo | null;
  lastAction: {
    type: 'move' | 'wall' | 'timeout' | 'trick';
    playerId?: string;
    nickname: string;
    summary?: string;
    cardId?: TrickCardId;
    cardName?: string;
    timestamp: number;
  } | null;
  status: 'playing' | 'finished';
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  team: TeamId | 'system';
  text: string;
  timestamp: number;
}

export interface RoomState {
  id: string;
  name: string;
  mode: GameMode;
  wallLimit: WallLimit;
  isPrivate: boolean;
  allowHostHints?: boolean;
  hostId: string;
  status: 'waiting' | 'playing' | 'finished';
  maxPlayers: number;
  players: LobbyPlayer[];
  gameState: GameState | null;
  chat: ChatMessage[];
  createdAt: number;
}

export interface PublicRoomSummary {
  id: string;
  name: string;
  mode: GameMode;
  wallLimit: WallLimit;
  playerCount: number;
  maxPlayers: number;
  hostName: string;
  status: string;
  createdAt: number;
}
