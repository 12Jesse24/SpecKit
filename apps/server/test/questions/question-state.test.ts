import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeTestServer,
  createTestServer,
  seedActivity,
} from "../helpers.js";

describe("teacher question control", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("requires teacher authentication and changes only the selected question after start", async () => {
    const server = createTestServer();
    servers.push(server);
    const activityId = seedActivity(server.database);

    const unauthorized = await request(server.app)
      .put("/api/activities/questions/1/state")
      .send({ state: "Open" });
    expect(unauthorized.status).toBe(401);

    const login = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const authorization = { Authorization: `Bearer ${login.body.token}` };

    const premature = await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(authorization)
      .send({ state: "Open" });
    expect(premature.status).toBe(409);

    const started = await request(server.app)
      .post("/api/activities/start")
      .set(authorization);
    expect(started.status).toBe(200);

    const opened = await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(authorization)
      .send({ state: "Open" });
    expect(opened.status).toBe(200);
    expect(opened.body.question.state).toBe("Open");

    const rows = server.database
      .prepare(
        "SELECT questionNumber, state FROM Question WHERE activityId = ? ORDER BY questionNumber",
      )
      .all(activityId);
    expect(rows).toEqual([
      { questionNumber: 1, state: "Open" },
      { questionNumber: 2, state: "Closed" },
    ]);
  });
});
