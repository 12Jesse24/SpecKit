import { afterEach, describe, expect, it } from "vitest";
import { loadConfig } from "../../src/config.js";
import { createServer } from "../../src/server.js";

describe("test server startup", () => {
  let server: ReturnType<typeof createServer> | undefined;

  afterEach(async () => {
    if (!server) {
      return;
    }
    server.socketServer.close();
    server.database.close();
    server = undefined;
  });

  it("starts independently on an ephemeral port with an in-memory database", async () => {
    const config = loadConfig({
      APP_ENV: "test",
      DATABASE_PATH: ":memory:",
      TEACHER_USERNAME: "teacher",
      TEACHER_PASSWORD: "test-password",
      GOOGLE_SERVICE_ACCOUNT_KEY_FILE: "secrets/test-key.json",
    });
    server = createServer(config);

    await new Promise<void>((resolve, reject) => {
      server!.httpServer.once("error", reject);
      server!.httpServer.listen(0, resolve);
    });

    const address = server.httpServer.address();
    expect(address).not.toBeNull();
    expect(typeof address === "object" && address?.port).toBeGreaterThan(0);
  });
});
