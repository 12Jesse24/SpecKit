import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);
dotenv.config({ path: path.join(projectRoot, ".env") });

export type AppEnvironment = "development" | "test" | "stress-test";

export interface AppConfig {
  environment: AppEnvironment;
  databasePath: string;
  port: number;
  stressTestPort: number;
  stressTestDatabasePath: string;
  teacherUsername: string;
  teacherPassword: string;
  googleServiceAccountKeyFile: string;
}

const STRESS_TEST_DATABASE_PATH = "test-data/stress-test.sqlite";

function resolvedPath(value: string, cwd: string): string {
  return path.resolve(cwd, value).toLowerCase();
}

function parsePort(value: string | undefined, name: string, fallback: number) {
  const port = value === undefined ? fallback : Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535`);
  }
  return port;
}

export function loadConfig(
  env: NodeJS.ProcessEnv = process.env,
  cwd = projectRoot,
): AppConfig {
  const environment = env.APP_ENV ?? "development";
  if (
    environment !== "development" &&
    environment !== "test" &&
    environment !== "stress-test"
  ) {
    throw new Error("APP_ENV must be development, test, or stress-test");
  }

  const stressTestDatabasePath =
    env.STRESS_TEST_DB_PATH ?? `./${STRESS_TEST_DATABASE_PATH}`;
  if (
    resolvedPath(stressTestDatabasePath, cwd) !==
    resolvedPath(STRESS_TEST_DATABASE_PATH, cwd)
  ) {
    throw new Error(
      `STRESS_TEST_DB_PATH must resolve to ./${STRESS_TEST_DATABASE_PATH}`,
    );
  }

  const databasePath =
    env.DATABASE_PATH ??
    (environment === "test"
      ? ":memory:"
      : environment === "stress-test"
        ? stressTestDatabasePath
        : "./data/development.sqlite");

  if (environment === "stress-test") {
    if (
      databasePath === ":memory:" ||
      resolvedPath(databasePath, cwd) !==
        resolvedPath(stressTestDatabasePath, cwd)
    ) {
      throw new Error(
        "Stress-test mode refuses to start unless DATABASE_PATH is the isolated stress-test database",
      );
    }
  } else if (
    databasePath !== ":memory:" &&
    resolvedPath(databasePath, cwd) ===
      resolvedPath(stressTestDatabasePath, cwd)
  ) {
    throw new Error(
      `${environment} mode refuses to use the stress-test database`,
    );
  }

  const teacherUsername = env.TEACHER_USERNAME?.trim();
  const teacherPassword = env.TEACHER_PASSWORD;
  const googleServiceAccountKeyFile =
    env.GOOGLE_SERVICE_ACCOUNT_KEY_FILE?.trim();
  if (!teacherUsername) {
    throw new Error("TEACHER_USERNAME is required");
  }
  if (!teacherPassword) {
    throw new Error("TEACHER_PASSWORD is required");
  }
  if (!googleServiceAccountKeyFile) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY_FILE is required");
  }

  const stressTestPort = parsePort(
    env.STRESS_TEST_PORT,
    "STRESS_TEST_PORT",
    3101,
  );
  const port = parsePort(
    environment === "stress-test"
      ? String(stressTestPort)
      : env.PORT,
    environment === "stress-test" ? "STRESS_TEST_PORT" : "PORT",
    3000,
  );

  return {
    environment,
    databasePath,
    port,
    stressTestPort,
    stressTestDatabasePath,
    teacherUsername,
    teacherPassword,
    googleServiceAccountKeyFile: path.resolve(
      cwd,
      googleServiceAccountKeyFile,
    ),
  };
}
