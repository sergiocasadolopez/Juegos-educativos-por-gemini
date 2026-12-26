import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  OrdenClientToServerMessage,
  OrdenServerToClientMessage,
} from './protocol';

export function getOrdenWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws-orden`;
}

export function useOrdenSocket(
  onMessage: (msg: OrdenServerToClientMessage) => void,
  onReconnect?: () => void,
) {
  const wsRef = useRef<WebSocket | null>(null);
  const onMessageRef = useRef(onMessage);
  const onReconnectRef = useRef(onReconnect);
  const hadConnectedRef = useRef(false);
  const closedByUserRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    onMessageRef.current = onMessage;
  }, [onMessage]);

  useEffect(() => {
    onReconnectRef.current = onReconnect;
  }, [onReconnect]);

  const connect = useCallback(() => {
    if (closedByUserRef.current) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const ws = new WebSocket(getOrdenWebSocketUrl());
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      if (hadConnectedRef.current) {
        onReconnectRef.current?.();
      }
      hadConnectedRef.current = true;
    };

    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as OrdenServerToClientMessage;
        onMessageRef.current(parsed);
      } catch {
        // Ignore malformed server payload
      }
    };

    ws.onclose = () => {
      setConnected(false);
      if (!closedByUserRef.current) {
        reconnectTimerRef.current = window.setTimeout(() => {
          connect();
        }, 1800);
      }
    };

    ws.onerror = () => {
      ws.close();
    };
  }, []);

  useEffect(() => {
    closedByUserRef.current = false;
    connect();
    return () => {
      closedByUserRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [connect]);

  const send = useCallback((msg: OrdenClientToServerMessage): boolean => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return false;
    }
    wsRef.current.send(JSON.stringify(msg));
    return true;
  }, []);

  return { connected, send };
}
