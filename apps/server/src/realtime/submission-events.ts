import { EventEmitter } from "node:events";
import type { StudentSubmissionStatus } from "@classroom/shared";

export interface SubmissionStatusEvent {
  activityId: string;
  studentId: string;
  status: StudentSubmissionStatus;
}

export interface SubmissionStatusEventBus extends EventEmitter {
  emit(event: "submission:status", payload: SubmissionStatusEvent): boolean;
}

export function createSubmissionStatusEventBus(): SubmissionStatusEventBus {
  return new EventEmitter() as SubmissionStatusEventBus;
}
