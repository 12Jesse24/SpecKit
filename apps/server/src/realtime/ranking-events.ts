import type { Server as SocketServer } from "socket.io";
import type { TeacherRankingRow } from "@classroom/shared";
import type { TeacherAuthService } from "../auth/teacher-auth.js";

export function publishTeacherRanking(
  socketServer: SocketServer,
  teacherAuth: TeacherAuthService,
  rows: TeacherRankingRow[],
): void {
  for (const socket of socketServer.sockets.sockets.values()) {
    const teacher = teacherAuth.resolveToken(socket.handshake.auth?.token);
    if (teacher) {
      socket.emit("teacher:ranking", rows);
    }
  }
}
