import { EventEmitter } from "node:events";
import type { Server as SocketServer, Socket } from "socket.io";
import type { SettlementAvailable, SettlementSnapshot } from "@classroom/shared";
import type { TeacherAuthService } from "../auth/teacher-auth.js";
import type { StudentSessions } from "../students/student-session.js";

export interface SettlementEventBus extends EventEmitter {
  emit(event: "settlement:available", snapshot: SettlementSnapshot): boolean;
}

export function createSettlementEventBus(): SettlementEventBus {
  return new EventEmitter() as SettlementEventBus;
}

export function installSettlementEvents(
  socketServer: SocketServer,
  teacherAuth: TeacherAuthService,
  studentSessions: StudentSessions,
  events: SettlementEventBus,
  getCurrentSnapshot: () => SettlementSnapshot | null,
): void {
  const sendToSocket = (
    socket: Socket,
    snapshot: SettlementSnapshot,
  ): void => {
    const token = socket.handshake.auth?.token;
    if (teacherAuth.resolveToken(token)) {
      const payload: SettlementAvailable = {
        activityStage: "Settled",
        winners: snapshot.winners,
        ownGroupWins: null,
      };
      socket.emit("settlement:available", payload);
      return;
    }

    const student = studentSessions.resolveToken(token);
    if (!student || student.activityId !== snapshot.activity.id) {
      return;
    }
    const payload: SettlementAvailable = {
      activityStage: "Settled",
      winners: snapshot.winners,
      ownGroupWins: snapshot.winners.map((winner) => ({
        questionNumber: winner.questionNumber,
        won: winner.groupName === student.groupName,
      })),
    };
    socket.emit("settlement:available", payload);
  };

  events.on("settlement:available", (snapshot) => {
    for (const socket of socketServer.sockets.sockets.values()) {
      sendToSocket(socket, snapshot);
    }
  });

  socketServer.on("connection", (socket) => {
    const snapshot = getCurrentSnapshot();
    if (snapshot) {
      sendToSocket(socket, snapshot);
    }
  });
}
