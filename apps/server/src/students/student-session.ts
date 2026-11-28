import { randomBytes } from "node:crypto";

export interface StudentSession {
  role: "student";
  studentId: string;
  groupName: string;
  activityId: string;
}

export class StudentSessions {
  private readonly sessions = new Map<string, StudentSession>();

  create(session: StudentSession): string {
    const token = randomBytes(32).toString("base64url");
    this.sessions.set(token, session);
    return token;
  }

  resolveToken(token: unknown): StudentSession | undefined {
    return typeof token === "string" ? this.sessions.get(token) : undefined;
  }

  clear(): void {
    this.sessions.clear();
  }
}
