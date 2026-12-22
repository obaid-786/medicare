import { useCallback, useEffect, useRef, useState } from 'react';

// Close codes the backend uses for "do not retry" (4404 unknown patient, 4409 room full).
const FATAL_CODES = [4404, 4409];
const MAX_DELAY_MS = 15000;

/**
 * WebSocket with automatic reconnect + exponential backoff (free hosting sleeps when idle).
 * status: 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed'
 */
export function useReconnectingWebSocket({ url, enabled = true, onMessage, onOpen }) {
  const [status, setStatus] = useState(enabled ? 'connecting' : 'idle');
  const [attempts, setAttempts] = useState(0);
  const [closeCode, setCloseCode] = useState(null);
  const socketRef = useRef(null);
  const handlersRef = useRef({ onMessage, onOpen });
  handlersRef.current = { onMessage, onOpen };

  useEffect(() => {
    if (!enabled || !url) {
      setStatus('idle');
      return undefined;
    }
    let disposed = false;
    let retry = 0;
    let timer = null;

    const connect = () => {
      setStatus(retry === 0 ? 'connecting' : 'reconnecting');
      const ws = new WebSocket(url);
      socketRef.current = ws;

      ws.onopen = () => {
        retry = 0;
        setAttempts(0);
        setCloseCode(null);
        setStatus('open');
        if (handlersRef.current.onOpen) handlersRef.current.onOpen(ws);
      };
      ws.onmessage = (event) => {
        let data;
        try {
          data = JSON.parse(event.data);
        } catch {
          return;
        }
        if (handlersRef.current.onMessage) handlersRef.current.onMessage(data);
      };
      ws.onerror = () => ws.close();
      ws.onclose = (event) => {
        if (socketRef.current === ws) socketRef.current = null;
        if (disposed) return;
        if (FATAL_CODES.includes(event.code)) {
          setCloseCode(event.code);
          setStatus('closed');
          return;
        }
        retry += 1;
        setAttempts(retry);
        setStatus('reconnecting');
        const delay = Math.min(1000 * 2 ** (retry - 1), MAX_DELAY_MS) + Math.random() * 500;
        timer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      disposed = true;
      clearTimeout(timer);
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws) {
        ws.onclose = null;
        ws.onerror = null;
        ws.close();
      }
    };
  }, [url, enabled]);

  const send = useCallback((payload) => {
    const ws = socketRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }, []);

  return { status, attempts, closeCode, send };
}