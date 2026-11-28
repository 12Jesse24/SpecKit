import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  closeTestServer,
  createTestServer,
  seedActivity,
} from "../helpers.js";

describe("activity settlement", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("requires a teacher and settles only after closing and draining", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database, 2);

    const unauthorized = await request(server.app)
      .post("/api/activities/settle")
      .send();
    expect(unauthorized.status).toBe(401);

    const teacher = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacherAuth = { Authorization: `Bearer ${teacher.body.token}` };
    await request(server.app).post("/api/activities/start").set(teacherAuth);
    await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(teacherAuth)
      .send({ state: "Open" });
    const student = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "winner", groupName: "g1" });
    const submission = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${student.body.token}` })
      .send({ answerText: "winning answer" });
    expect(submission.status).toBe(200);
    const lateDuringDrainStudent = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "late-during-drain", groupName: "g2" });

    let releaseDrain!: () => void;
    let signalDrainStarted!: () => void;
    const drainGate = new Promise<void>((resolve) => {
      releaseDrain = resolve;
    });
    const drainStarted = new Promise<void>((resolve) => {
      signalDrainStarted = resolve;
    });
    const originalDrain = server.submissionQueue.drain.bind(
      server.submissionQueue,
    );
    vi.spyOn(server.submissionQueue, "drain").mockImplementation(
      async (questionNumber) => {
        signalDrainStarted();
        await drainGate;
        await originalDrain(questionNumber);
      },
    );
    const settlementRequest = request(server.app)
      .post("/api/activities/settle")
      .set(teacherAuth)
      .send();
    const settlementResponse = settlementRequest.then((response) => response);
    try {
      await drainStarted;
      expect(
        server.database.prepare("SELECT stage FROM Activity").get(),
      ).toEqual({ stage: "Running" });
      const lateDuringDrain = await request(server.app)
        .post("/api/activities/questions/1/submissions")
        .set({
          Authorization: `Bearer ${lateDuringDrainStudent.body.token}`,
        })
        .send({ answerText: "during settlement" });
      expect(lateDuringDrain.status).toBe(409);
    } finally {
      releaseDrain();
    }
    const settled = await settlementResponse;

    expect(settled.status).toBe(200);
    expect(settled.body).toMatchObject({
      activity: { stage: "Settled" },
      winners: [
        { questionNumber: 1, studentId: "WINNER", groupName: "G1" },
        { questionNumber: 2, studentId: null, groupName: null },
      ],
    });
    expect(
      server.database
        .prepare("SELECT stage FROM Activity")
        .get(),
    ).toEqual({ stage: "Settled" });
    expect(
      server.database
        .prepare("SELECT questionNumber, state FROM Question ORDER BY questionNumber")
        .all(),
    ).toEqual([
      { questionNumber: 1, state: "Closed" },
      { questionNumber: 2, state: "Closed" },
    ]);
    expect(
      server.database
        .prepare("SELECT confirmedWinner FROM Submission")
        .get(),
    ).toEqual({ confirmedWinner: 1 });

    const lateStudent = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "late", groupName: "g2" });
    const late = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${lateStudent.body.token}` })
      .send({ answerText: "too late" });
    expect(late.status).toBe(409);
    expect(
      server.database
        .prepare("SELECT COUNT(*) AS count FROM Submission")
        .get(),
    ).toEqual({ count: 1 });
    expect(
      server.database
        .prepare("SELECT COUNT(*) AS count FROM SubmissionQueue")
        .get(),
    ).toEqual({ count: 1 });
  });
});
