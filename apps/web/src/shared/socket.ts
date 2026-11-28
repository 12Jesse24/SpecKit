import type { ReconnectState } from "@classroom/shared";
import { useCallback, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";

export function createSocket(url?: string): Socket {
  return io(url, { autoConnect: true, reconnection: true });
}

export function useReconnectState(
  socket: Socket,
  restoreState: () => Promise<ReconnectState>,
) {
  const [state, setState] = useState<ReconnectState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const restore = useCallback(async () => {
    try {
      setState(await restoreState());
      setError(null);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Reconnect state restore failed",
      );
    }
  }, [restoreState]);

  useEffect(() => {
    socket.on("connect", restore);
    if (socket.connected) {
      void restore();
    }
    return () => {
      socket.off("connect", restore);
    };
  }, [restore, socket]);

  return { state, error };
}
