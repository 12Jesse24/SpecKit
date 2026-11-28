import { randomBytes, timingSafeEqual } from "node:crypto";
import type { Express, Request, Response } from "express";
import type { AppConfig } from "../config.js";

export interface TeacherSession {
  role: "teacher";
  username: string;
}

function equalSecret(actual: string, expected: string): boolean {
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return (
    actualBytes.length === expectedBytes.length &&
    timingSafeEqual(actualBytes, expectedBytes)
  );
}

export class TeacherAuthService {
  private readonly tokens = new Map<string, TeacherSession>();

  constructor(
    private readonly username: string,
    private readonly password: string,
  ) {}

  login(username: unknown, password: unknown): string | null {
    if (
      typeof username !== "string" ||
      typeof password !== "string" ||
      !equalSecret(username, this.username) ||
      !equalSecret(password, this.password)
    ) {
      return null;
    }

    const token = randomBytes(32).toString("base64url");
    this.tokens.set(token, { role: "teacher", username: this.username });
    return token;
  }

  resolveToken(token: unknown): TeacherSession | undefined {
    return typeof token === "string" ? this.tokens.get(token) : undefined;
  }
}

export function registerTeacherLoginRoute(
  app: Express,
  config: AppConfig,
  auth: TeacherAuthService,
): void {
  app.post(
    "/api/auth/teacher/login",
    (request: Request, response: Response) => {
      const { username, password } = request.body ?? {};
      const token = auth.login(username, password);
      if (!token) {
        response.status(401).json({
          code: "INVALID_CREDENTIALS",
          message: "Invalid teacher credentials",
        });
        return;
      }

      response.json({ token, username: config.teacherUsername });
    },
  );
}
