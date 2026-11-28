import type { RequestHandler } from "express";
import type { StudentSession, StudentSessions } from "../students/student-session.js";

declare global {
  namespace Express {
    interface Request {
      studentSession?: StudentSession;
    }
  }
}

export function requireStudent(sessions: StudentSessions): RequestHandler {
  return (request, response, next) => {
    const authorization = request.header("authorization");
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    const session = sessions.resolveToken(token);
    if (!session) {
      response.status(401).json({
        code: "AUTHENTICATION_REQUIRED",
        message: "Student authentication is required",
      });
      return;
    }
    request.studentSession = session;
    next();
  };
}
