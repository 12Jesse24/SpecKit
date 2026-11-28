import type { Server as SocketServer } from "socket.io";
import type { StudentSessions } from "../students/student-session.js";
import type { SubmissionStatusEventBus } from "./submission-events.js";

export function installSubmissionPrivacyFilter(
  socketServer: SocketServer,
  studentSessions: StudentSessions,
  events: SubmissionStatusEventBus,
): void {
  events.on("submission:status", ({ activityId, studentId, status }) => {
    for (const socket of socketServer.sockets.sockets.values()) {
      const student = studentSessions.resolveToken(socket.handshake.auth?.token);
      if (
        student &&
        student.activityId === activityId &&
        student.studentId === studentId
      ) {
        socket.emit("student:submission-status", status);
      }
    }
  });
}
