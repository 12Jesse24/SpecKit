import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeTestServer,
  createTestServer,
  seedActivity,
} from "../helpers.js";

describe("student login and reconnect", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("normalizes identity and group, preserves group on reconnect, and returns waiting state", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database);

    const login = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: " 115522000 ", groupName: " g1 " });
    expect(login.status).toBe(200);
    expect(login.body.state).toMatchObject({
      studentId: "115522000",
      groupName: "G1",
      activityStage: "Preparing",
      questionStates: [
        { questionNumber: 1, state: "Closed" },
        { questionNumber: 2, state: "Closed" },
      ],
      ownSubmissions: [],
    });
    expect(login.body.waitingMessage).toBe("等待老師發布題目");

    server.database
      .prepare(
        `INSERT INTO Submission
         (id, activityId, questionNumber, studentId, groupName, answerText,
          receivedAtNs, sequence, judgedAtNs, acceptedState, invalidReason,
          provisionalWinner, confirmedWinner)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 0)`,
      )
      .run(
        "submission-test",
        "activity-test",
        1,
        "115522000",
        "G1",
        "CPU",
        "100",
        1,
        "100",
        "Submitted",
      );

    const reconnect = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "115522000", groupName: "G1" });
    expect(reconnect.status).toBe(200);
    expect(reconnect.body.state.studentId).toBe("115522000");
    expect(reconnect.body.state.ownSubmissions).toEqual([
      expect.objectContaining({
        questionNumber: 1,
        answerText: "CPU",
        acceptedState: "Submitted",
      }),
    ]);

    const mismatch = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "115522000", groupName: "G2" });
    expect(mismatch.status).toBe(409);
    expect(
      server.database
        .prepare("SELECT groupName FROM Student WHERE studentId = ?")
        .get("115522000"),
    ).toEqual({ groupName: "G1" });
  });

  it("rejects blank credentials and refuses login when no activity exists", async () => {
    const server = createTestServer();
    servers.push(server);

    const blank = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: " ", groupName: "g1" });
    expect(blank.status).toBe(400);

    const noActivity = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "S001", groupName: "g1" });
    expect(noActivity.status).toBe(409);
  });
});
