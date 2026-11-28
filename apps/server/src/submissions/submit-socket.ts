import type { Server as SocketServer, Socket } from "socket.io";
import type { SubmissionReceiptResult } from "@classroom/shared";
import { HttpError } from "../http-error.js";
import type { StudentSessions } from "../students/student-session.js";
import { SubmissionReceiveService } from "./receive-service.js";

interface SubmissionSocketError {
  error: {
    code: string;
    message: string;
  };
}

type SubmissionSocketReply = SubmissionReceiptResult | SubmissionSocketError;
type AcknowledgeSubmission = (response: SubmissionSocketReply) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isAcknowledgeSubmission(
  value: unknown,
): value is AcknowledgeSubmission {
  return typeof value === "function";
}

function isSubmissionPayload(
  value: unknown,
): value is { questionNumber: number; answerText: string } {
  return (
    isRecord(value) &&
    typeof value.questionNumber === "number" &&
    Number.isSafeInteger(value.questionNumber) &&
    value.questionNumber > 0 &&
    typeof value.answerText === "string"
  );
}

function sendError(
  socket: Socket,
  acknowledge: unknown,
  error: unknown,
): void {
  const response: SubmissionSocketError =
    error instanceof HttpError
      ? { error: { code: error.code, message: error.message } }
      : {
          error: {
            code: "SUBMISSION_FAILED",
            message: "The submission could not be processed",
          },
        };
  if (isAcknowledgeSubmission(acknowledge)) {
    acknowledge(response);
    return;
  }
  socket.emit("operation:error", response.error);
}

export function installSubmissionSocketHandler(
  socketServer: SocketServer,
  studentSessions: StudentSessions,
  receive: SubmissionReceiveService,
): void {
  socketServer.on("connection", (socket) => {
    socket.on(
      "student:submit",
      (payload: unknown, acknowledge?: AcknowledgeSubmission) => {
        const student = studentSessions.resolveToken(
          socket.handshake.auth?.token,
        );
        if (!student) {
          sendError(
            socket,
            acknowledge,
            new HttpError(
              401,
              "AUTHENTICATION_REQUIRED",
              "Student authentication is required",
            ),
          );
          return;
        }
        if (!isSubmissionPayload(payload)) {
          sendError(
            socket,
            acknowledge,
            new HttpError(
              400,
              "INVALID_SUBMISSION",
              "A positive question number and answer text are required",
            ),
          );
          return;
        }

        try {
          const result = receive.receive(
            student,
            payload.questionNumber,
            payload.answerText,
          );
          if (acknowledge) {
            acknowledge(result);
          } else {
            socket.emit("student:submission-status", result);
          }
        } catch (error) {
          sendError(socket, acknowledge, error);
        }
      },
    );
  });
}
