import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  BotLevel,
  ChatMessage,
  GameMode,
  HintAction,
  PublicRoomSummary,
  RoomState,
  WallLimit,
  WallOrientation,
} from '../types/game';

interface Toast {
  id: string;
  type: 'error' | 'info' | 'success';
  message: string;
}

interface SocketContextValue {
  connected: boolean;
  playerId: string;
  nickname: string;
  setNickname: (name: string) => void;
  publicRooms: PublicRoomSummary[];
  room: RoomState | null;
  toasts: Toast[];
  pushToast: (message: string, type?: 'error' | 'info' | 'success') => void;
  createRoom: (opts: {
    name: string;
    mode: GameMode;
    wallLimit: WallLimit;
    isPrivate: boolean;
    allowHostHints: boolean;
  }) => Promise<{ ok: boolean; room?: RoomState; error?: string }>;
  joinRoom: (roomId: string, overrideNickname?: string) => Promise<{ ok: boolean; room?: RoomState; error?: string }>;
  leaveRoom: () => void;
  switchTeam: (team: 'red' | 'blue') => Promise<void>;
  toggleReady: () => Promise<void>;
  addBot: (difficulty: BotLevel) => Promise<void>;
  removeBot: (botId: string) => Promise<void>;
  startGame: () => Promise<void>;
  rematch: () => Promise<void>;
  movePawn: (row: number, col: number) => Promise<boolean>;
  placeWall: (row: number, col: number, orientation: WallOrientation) => Promise<boolean>;
  useTrickCard: (payload?: { targetPlayerId?: string; wallId?: string }) => Promise<boolean>;
  requestHint: () => Promise<HintAction | null>;
  sendChat: (text: string) => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

function getOrCreatePlayerId(): string {
  const key = 'barricade_player_id';
  let id = localStorage.getItem(key);
  if (!id) {
    id = `pl_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

const SERVER_URL = import.meta.env.VITE_SERVER_URL || undefined;

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [playerId] = useState<string>(() => getOrCreatePlayerId());
  const [nickname, setNicknameState] = useState<string>(
    () => localStorage.getItem('barricade_nickname') || ''
  );
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const pushToast = useCallback((message: string, type: 'error' | 'info' | 'success' = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const setNickname = useCallback((name: string) => {
    const clean = name.trim().slice(0, 20);
    setNicknameState(clean);
    localStorage.setItem('barricade_nickname', clean);
  }, []);

  useEffect(() => {
    const socket = io(SERVER_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('lobby:get');
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('lobby:list', (list: PublicRoomSummary[]) => {
      setPublicRooms(list);
    });

    socket.on('room:state', (updatedRoom: RoomState) => {
      setRoom(updatedRoom);
    });

    socket.on('chat:message', (msg: ChatMessage) => {
      setRoom((prev) => {
        if (!prev) return prev;
        if (prev.chat.some((m) => m.id === msg.id)) return prev;
        return { ...prev, chat: [...prev.chat.slice(-79), msg] };
      });
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  const createRoom = useCallback(
    (opts: {
      name: string;
      mode: GameMode;
      wallLimit: WallLimit;
      isPrivate: boolean;
      allowHostHints: boolean;
    }) => {
      return new Promise<{ ok: boolean; room?: RoomState; error?: string }>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: 'Not connected to server.' });
        socket.emit(
          'room:create',
          { ...opts, playerId, nickname: nickname || 'Commander' },
          (res: { ok: boolean; room?: RoomState; error?: string }) => {
            if (res.ok && res.room) {
              setRoom(res.room);
              window.history.pushState({}, '', `/room/${res.room.id}`);
            } else if (res.error) {
              pushToast(res.error, 'error');
            }
            resolve(res);
          }
        );
      });
    },
    [playerId, nickname, pushToast]
  );

  const joinRoom = useCallback(
    (roomId: string, overrideNickname?: string) => {
      return new Promise<{ ok: boolean; room?: RoomState; error?: string }>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, error: 'Not connected to server.' });
        const effectiveName = (overrideNickname ?? nickname) || 'Player';
        socket.emit(
          'room:join',
          { roomId, playerId, nickname: effectiveName },
          (res: { ok: boolean; room?: RoomState; error?: string }) => {
            if (res.ok && res.room) {
              setRoom(res.room);
              window.history.pushState({}, '', `/room/${res.room.id}`);
            } else if (res.error) {
              pushToast(res.error, 'error');
            }
            resolve(res);
          }
        );
      });
    },
    [playerId, nickname, pushToast]
  );

  const leaveRoom = useCallback(() => {
    socketRef.current?.emit('room:leave');
    setRoom(null);
    window.history.pushState({}, '', '/');
  }, []);

  const switchTeam = useCallback(
    (team: 'red' | 'blue') => {
      return new Promise<void>((resolve) => {
        socketRef.current?.emit('room:switch_team', { team }, (res: { ok: boolean; error?: string }) => {
          if (!res?.ok && res?.error) pushToast(res.error, 'error');
          resolve();
        });
      });
    },
    [pushToast]
  );

  const toggleReady = useCallback(() => {
    return new Promise<void>((resolve) => {
      socketRef.current?.emit('room:toggle_ready', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) pushToast(res.error, 'error');
        resolve();
      });
    });
  }, [pushToast]);

  const addBot = useCallback(
    (difficulty: BotLevel) => {
      return new Promise<void>((resolve) => {
        socketRef.current?.emit(
          'room:add_bot',
          { difficulty },
          (res: { ok: boolean; error?: string }) => {
            if (!res?.ok && res?.error) pushToast(res.error, 'error');
            resolve();
          }
        );
      });
    },
    [pushToast]
  );

  const removeBot = useCallback(
    (botId: string) => {
      return new Promise<void>((resolve) => {
        socketRef.current?.emit(
          'room:remove_bot',
          { botId },
          (res: { ok: boolean; error?: string }) => {
            if (!res?.ok && res?.error) pushToast(res.error, 'error');
            resolve();
          }
        );
      });
    },
    [pushToast]
  );

  const startGame = useCallback(() => {
    return new Promise<void>((resolve) => {
      socketRef.current?.emit('room:start', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) pushToast(res.error, 'error');
        resolve();
      });
    });
  }, [pushToast]);

  const rematch = useCallback(() => {
    return new Promise<void>((resolve) => {
      socketRef.current?.emit('room:rematch', {}, (res: { ok: boolean; error?: string }) => {
        if (!res?.ok && res?.error) pushToast(res.error, 'error');
        resolve();
      });
    });
  }, [pushToast]);

  const movePawn = useCallback(
    (row: number, col: number) => {
      return new Promise<boolean>((resolve) => {
        socketRef.current?.emit(
          'game:move_pawn',
          { row, col },
          (res: { ok: boolean; error?: string }) => {
            if (!res?.ok && res?.error) pushToast(res.error, 'error');
            resolve(Boolean(res?.ok));
          }
        );
      });
    },
    [pushToast]
  );

  const placeWall = useCallback(
    (row: number, col: number, orientation: WallOrientation) => {
      return new Promise<boolean>((resolve) => {
        socketRef.current?.emit(
          'game:place_wall',
          { row, col, orientation },
          (res: { ok: boolean; error?: string }) => {
            if (!res?.ok && res?.error) pushToast(res.error, 'error');
            resolve(Boolean(res?.ok));
          }
        );
      });
    },
    [pushToast]
  );

  const useTrickCard = useCallback(
    (payload: { targetPlayerId?: string; wallId?: string } = {}) => {
      return new Promise<boolean>((resolve) => {
        socketRef.current?.emit(
          'game:use_trick',
          payload,
          (res: { ok: boolean; error?: string; summary?: string }) => {
            if (!res?.ok && res?.error) {
              pushToast(res.error, 'error');
            } else if (res?.summary) {
              pushToast(res.summary, 'success');
            }
            resolve(Boolean(res?.ok));
          }
        );
      });
    },
    [pushToast]
  );

  const requestHint = useCallback(() => {
    return new Promise<HintAction | null>((resolve) => {
      socketRef.current?.emit(
        'game:request_hint',
        {},
        (res: { ok: boolean; hint?: HintAction; error?: string }) => {
          if (!res?.ok && res?.error) pushToast(res.error, 'error');
          resolve(res?.ok && res.hint ? res.hint : null);
        }
      );
    });
  }, [pushToast]);

  const sendChat = useCallback((text: string) => {
    socketRef.current?.emit('chat:send', { text });
  }, []);

  return (
    <SocketContext.Provider
      value={{
        connected,
        playerId,
        nickname,
        setNickname,
        publicRooms,
        room,
        toasts,
        pushToast,
        createRoom,
        joinRoom,
        leaveRoom,
        switchTeam,
        toggleReady,
        addBot,
        removeBot,
        startGame,
        rematch,
        movePawn,
        placeWall,
        useTrickCard,
        requestHint,
        sendChat,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket must be used within SocketProvider');
  return ctx;
}
