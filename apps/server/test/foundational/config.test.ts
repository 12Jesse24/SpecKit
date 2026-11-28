import { describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { resolveStressTestConfig } from "../../../../scripts/stress-test/config.js";

const baseEnvironment = {
  TEACHER_USERNAME: "teacher",
  TEACHER_PASSWORD: "test-password",
  GOOGLE_SERVICE_ACCOUNT_KEY_FILE: "secrets/test-key.json",
};

describe("environment-specific database configuration", () => {
  it("refuses to start stress-test mode with a development database", () => {
    expect(() =>
      loadConfig(
        {
          ...baseEnvironment,
          APP_ENV: "stress-test",
          DATABASE_PATH: "./data/development.sqlite",
        },
        "C:\\classroom",
      ),
    ).toThrow(/isolated stress-test database/);
  });

  it("refuses to start development mode with the stress-test database", () => {
    expect(() =>
      loadConfig(
        {
          ...baseEnvironment,
          APP_ENV: "development",
          DATABASE_PATH: "./test-data/stress-test.sqlite",
        },
        "C:\\classroom",
      ),
    ).toThrow(/refuses to use the stress-test database/);
  });

  it("selects the isolated stress-test database and port by default", () => {
    const config = loadConfig(
      { ...baseEnvironment, APP_ENV: "stress-test" },
      "C:\\classroom",
    );

    expect(config.port).toBe(3101);
    expect(config.databasePath).toBe("./test-data/stress-test.sqlite");
  });

  it("refuses stress runner settings that target development data", () => {
    expect(() =>
      resolveStressTestConfig(
        {
          APP_ENV: "stress-test",
          DATABASE_PATH: "./data/development.sqlite",
        },
        "C:\\classroom",
      ),
    ).toThrow(/refuses to use a development or formal DATABASE_PATH/);
    expect(() =>
      resolveStressTestConfig(
        {
          APP_ENV: "stress-test",
          STRESS_TEST_DB_PATH: "./data/development.sqlite",
        },
        "C:\\classroom",
      ),
    ).toThrow(/refuses any STRESS_TEST_DB_PATH/);
  });
});
