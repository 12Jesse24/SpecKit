import type { ReconnectState } from "@classroom/shared";
import type { SqliteDatabase } from "../persistence/database.js";
import { HttpError } from "../http-error.js";

interface ReconnectRow {
  studentId: string;
  groupName: string;
  activityStage: ReconnectState["activityStage"];
  questionStates: string;
  ownSubmissions: string;
}

export function getReconnectState(
  database: SqliteDatabase,
  studentId: string,
  activityId: string,
): ReconnectState {
  const row = database
    .prepare(
      `SELECT ReconnectState.studentId, ReconnectState.groupName,
              ReconnectState.activityStage, ReconnectState.questionStates,
              ReconnectState.ownSubmissions
       FROM ReconnectState
       JOIN Student ON Student.studentId = ReconnectState.studentId
       JOIN Activity ON Activity.id = Student.activityId
       WHERE ReconnectState.studentId = ? AND Activity.id = ?`,
    )
    .get(studentId, activityId) as ReconnectRow | undefined;

  if (!row) {
    throw new HttpError(409, "ACTIVITY_CHANGED", "Student session is no longer active");
  }

  return {
    studentId: row.studentId,
    groupName: row.groupName,
    activityStage: row.activityStage,
    questionStates: JSON.parse(row.questionStates) as ReconnectState["questionStates"],
    ownSubmissions: JSON.parse(row.ownSubmissions) as ReconnectState["ownSubmissions"],
  };
}
