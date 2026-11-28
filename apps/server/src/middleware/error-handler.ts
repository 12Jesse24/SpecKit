import type { ErrorRequestHandler } from "express";

export const errorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  _next,
) => {
  const status =
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
      ? error.status
      : 500;
  const message = error instanceof Error ? error.message : "Request failed";
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "INTERNAL_ERROR";
  const isExpectedError = code !== "INTERNAL_ERROR";

  response.status(status).json({
    code,
    message: status >= 500 && !isExpectedError ? "Internal Server Error" : message,
  });
};
