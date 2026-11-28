import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
export const projectRoot = path.resolve(scriptDirectory, "../..");
export const STRESS_TEST_PORT = 3101;
export const STRESS_TEST_DB_PATH = "./test-data/stress-test.sqlite";

function normalizedPath(value, cwd) {
  return path.resolve(cwd, value).toLowerCase();
}

export function resolveStressTestConfig(env = process.env, cwd = projectRoot) {
  if (env.APP_ENV && env.APP_ENV !== "stress-test") {
    throw new Error("Stress test refuses APP_ENV other than stress-test");
  }
  if (
    env.STRESS_TEST_PORT &&
    Number(env.STRESS_TEST_PORT) !== STRESS_TEST_PORT
  ) {
    throw new Error("Stress test requires STRESS_TEST_PORT=3101");
  }

  const expectedDatabasePath = path.resolve(cwd, STRESS_TEST_DB_PATH);
  const configuredStressPath = env.STRESS_TEST_DB_PATH ?? STRESS_TEST_DB_PATH;
  if (
    normalizedPath(configuredStressPath, cwd) !==
    normalizedPath(expectedDatabasePath, cwd)
  ) {
    throw new Error(
      "Stress test refuses any STRESS_TEST_DB_PATH except ./test-data/stress-test.sqlite",
    );
  }
  if (
    env.DATABASE_PATH &&
    normalizedPath(env.DATABASE_PATH, cwd) !==
      normalizedPath(expectedDatabasePath, cwd)
  ) {
    throw new Error(
      "Stress test refuses to use a development or formal DATABASE_PATH",
    );
  }

  return {
    port: STRESS_TEST_PORT,
    databasePath: expectedDatabasePath,
    relativeDatabasePath: STRESS_TEST_DB_PATH,
  };
}
