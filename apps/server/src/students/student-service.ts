import type { ReconnectState } from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { SqliteDatabase } from "../persistence/database.js";
import { StudentSessions } from "./student-session.js";
import { getReconnectState } from "./reconnect-service.js";

export interface StudentLoginResult {
  token: string;
  state: ReconnectState;
  waitingMessage: string | null;
}

export interface StudentReconnectResult {
  state: ReconnectState;
  waitingMessage: string | null;
}

export class StudentService {
  readonly sessions = new StudentSessions();

  constructor(private readonly database: SqliteDatabase) {}

  login(studentIdInput: unknown, groupNameInput: unknown): StudentLoginResult {
    if (
      typeof studentIdInput !== "string" ||
      typeof groupNameInput !== "string" ||
      !studentIdInput.trim() ||
      !groupNameInput.trim()
    ) {
      throw new HttpError(
        400,
        "INVALID_STUDENT_IDENTITY",
        "Student ID and group name are required",
      );
    }

    const studentId = studentIdInput.trim().toUpperCase();
    const groupName = groupNameInput.trim().toUpperCase();
    const activity = this.database
      .prepare("SELECT id, stage FROM Activity ORDER BY createdAt DESC LIMIT 1")
      .get() as { id: string; stage: ReconnectState["activityStage"] } | undefined;
    if (!activity) {
      throw new HttpError(409, "NO_CURRENT_ACTIVITY", "No current activity is available");
    }

    const existing = this.database
      .prepare(
        "SELECT groupName FROM Student WHERE activityId = ? AND studentId = ?",
      )
      .get(activity.id, studentId) as { groupName: string } | undefined;
    if (existing && existing.groupName !== groupName) {
      throw new HttpError(
        409,
        "GROUP_MISMATCH",
        "This student ID is already registered to a different group",
      );
    }
    if (!existing) {
      this.database
        .prepare(
          "INSERT INTO Student (studentId, groupName, activityId) VALUES (?, ?, ?)",
        )
        .run(studentId, groupName, activity.id);
    }

    const state = getReconnectState(this.database, studentId, activity.id);
    const token = this.sessions.create({
      role: "student",
      studentId,
      groupName,
      activityId: activity.id,
    });
    const hasOpenQuestion = state.questionStates.some(
      ({ state: questionState }) => questionState === "Open",
    );

    return {
      token,
      state,
      waitingMessage: hasOpenQuestion ? null : "等待老師發布題目",
    };
  }

  reconnect(studentId: string, activityId: string): StudentReconnectResult {
    const state = getReconnectState(this.database, studentId, activityId);
    const hasOpenQuestion = state.questionStates.some(
      ({ state: questionState }) => questionState === "Open",
    );
    return {
      state,
      waitingMessage: hasOpenQuestion ? null : "等待老師發布題目",
    };
  }
}
