import { createContext, ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { API_BASE } from './api';
import { useAuth } from './auth';

interface LiveState { socket: Socket | null; online: number }
const LiveContext = createContext<LiveState>({ socket: null, online: 0 });

/** One authenticated WebSocket for the whole app. The server pushes events; pages just re-fetch. */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [online, setOnline] = useState(0);

  useEffect(() => {
    if (!token) {
      setSocket(null);
      setOnline(0);
      return;
    }
    const s = io(API_BASE || undefined, { auth: { token } });
    s.on('presence', setOnline);
    setSocket(s);
    return () => {
      s.disconnect();
    };
  }, [token]);

  return <LiveContext.Provider value={{ socket, online }}>{children}</LiveContext.Provider>;
}

export const useOnline = () => useContext(LiveContext).online;

/** Run `handler` whenever the server emits `event`. */
export function useLive(event: string, handler: () => void) {
  const { socket } = useContext(LiveContext);
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!socket) return;
    const fn = () => latest.current();
    socket.on(event, fn);
    return () => {
      socket.off(event, fn);
    };
  }, [socket, event]);
}
