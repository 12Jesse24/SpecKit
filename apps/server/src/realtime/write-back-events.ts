import { EventEmitter } from "node:events";
import type { Server as SocketServer } from "socket.io";
import type { WriteBackJob } from "@classroom/shared";
import type { TeacherAuthService } from "../auth/teacher-auth.js";

export interface WriteBackEventBus extends EventEmitter {
  emit(event: "write-back:status", job: WriteBackJob): boolean;
}

export function createWriteBackEventBus(): WriteBackEventBus {
  return new EventEmitter() as WriteBackEventBus;
}

export function installWriteBackEvents(
  socketServer: SocketServer,
  teacherAuth: TeacherAuthService,
  events: WriteBackEventBus,
): void {
  events.on("write-back:status", (job) => {
    for (const socket of socketServer.sockets.sockets.values()) {
      if (teacherAuth.resolveToken(socket.handshake.auth?.token)) {
        socket.emit("write-back:status", job);
      }
    }
  });
}
