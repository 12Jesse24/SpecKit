import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeTestServer,
  createTestServer,
} from "../helpers.js";

describe("teacher authentication", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("rejects unauthenticated teacher operations", async () => {
    const server = createTestServer();
    servers.push(server);

    const response = await request(server.app)
      .post("/api/guided-notes/import")
      .send({ spreadsheetId: "not-used-without-auth" });

    expect(response.status).toBe(401);
    expect(response.body.message).toMatch(/authentication/i);
  });

  it("accepts only configured credentials and returns a usable session token", async () => {
    const server = createTestServer();
    servers.push(server);

    const invalid = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "wrong" });
    expect(invalid.status).toBe(401);

    const login = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    expect(login.status).toBe(200);
    expect(login.body.token).toEqual(expect.any(String));

    const currentActivity = await request(server.app)
      .get("/api/activities/current")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(currentActivity.status).toBe(200);
  });
});
