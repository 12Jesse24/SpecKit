import type {
  ReconnectState,
  SettlementAvailable,
  StudentSubmissionStatus,
} from "@classroom/shared";
import { useCallback, useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";

export function createSocket(url?: string, token?: string): Socket {
  return io(url, {
    autoConnect: false,
    reconnection: true,
    auth: token ? { token } : undefined,
  });
}

export function useReconnectState(
  socket: Socket,
  restoreState: () => Promise<ReconnectState>,
  initialState: ReconnectState | null = null,
) {
  const [state, setState] = useState<ReconnectState | null>(initialState);
  const [settlement, setSettlement] =
    useState<SettlementAvailable | null>(null);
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

  const updateSubmission = useCallback((status: StudentSubmissionStatus) => {
    setState((current) => {
      if (!current) {
        return current;
      }
      const ownSubmission = {
        questionNumber: status.questionNumber,
        answerText: status.answerText,
        acceptedState: status.acceptedState,
        invalidReason: status.invalidReason,
        confirmedWinner: false,
      };
      return {
        ...current,
        ownSubmissions: [
          ...current.ownSubmissions.filter(
            ({ questionNumber }) =>
              questionNumber !== status.questionNumber,
          ),
          ownSubmission,
        ],
      };
    });
  }, []);

  const onSubmissionStatus = useCallback(
    (status: StudentSubmissionStatus) => updateSubmission(status),
    [updateSubmission],
  );

  useEffect(() => {
    const onActivityStageChanged = (payload: {
      stage: ReconnectState["activityStage"];
    }) => {
      setState((current) =>
        current ? { ...current, activityStage: payload.stage } : current,
      );
    };
    const onQuestionStateChanged = (payload: {
      questionNumber: number;
      state: ReconnectState["questionStates"][number]["state"];
    }) => {
      setState((current) =>
        current
          ? {
              ...current,
              questionStates: current.questionStates.map((question) =>
                question.questionNumber === payload.questionNumber
                  ? { ...question, state: payload.state }
                  : question,
              ),
            }
          : current,
      );
    };
    const onConnectionError = (reason: Error) => {
      setError(reason.message);
    };
    const onSettlementAvailable = (result: SettlementAvailable) => {
      setSettlement(result);
      setState((current) =>
        current
          ? { ...current, activityStage: result.activityStage }
          : current,
      );
    };

    socket.on("connect", restore);
    socket.on("connect_error", onConnectionError);
    socket.on("activity:stage-changed", onActivityStageChanged);
    socket.on("question:state-changed", onQuestionStateChanged);
    socket.on("student:submission-status", onSubmissionStatus);
    socket.on("settlement:available", onSettlementAvailable);
    if (!socket.connected) {
      socket.connect();
    } else {
      void restore();
    }
    return () => {
      socket.off("connect", restore);
      socket.off("connect_error", onConnectionError);
      socket.off("activity:stage-changed", onActivityStageChanged);
      socket.off("question:state-changed", onQuestionStateChanged);
      socket.off("student:submission-status", onSubmissionStatus);
      socket.off("settlement:available", onSettlementAvailable);
      socket.disconnect();
    };
  }, [onSubmissionStatus, restore, socket]);

  return { state, error, updateSubmission, settlement };
}
