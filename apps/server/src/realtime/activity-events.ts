import { EventEmitter } from "node:events";
import type { Server as SocketServer } from "socket.io";
import type { ActivityStage, QuestionState } from "@classroom/shared";

export interface ActivityEventBus extends EventEmitter {
  emit(event: "activity:stage-changed", payload: { stage: ActivityStage }): boolean;
  emit(
    event: "question:state-changed",
    payload: {
      questionNumber: number;
      state: QuestionState;
      stateChangedAt: string | null;
    },
  ): boolean;
}

export function createActivityEventBus(): ActivityEventBus {
  return new EventEmitter() as ActivityEventBus;
}

export function installActivityEventBroadcasts(
  socketServer: SocketServer,
  events: ActivityEventBus,
): void {
  events.on("activity:stage-changed", (payload) => {
    socketServer.emit("activity:stage-changed", payload);
  });
  events.on("question:state-changed", (payload) => {
    socketServer.emit("question:state-changed", payload);
  });
}
