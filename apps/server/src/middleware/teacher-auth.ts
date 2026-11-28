import type { RequestHandler } from "express";
import { TeacherAuthService } from "../auth/teacher-auth.js";

export function requireTeacher(auth: TeacherAuthService): RequestHandler {
  return (request, response, next) => {
    const authorization = request.header("authorization");
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!auth.resolveToken(token)) {
      response.status(401).json({
        code: "AUTHENTICATION_REQUIRED",
        message: "Teacher authentication is required",
      });
      return;
    }
    next();
  };
}
