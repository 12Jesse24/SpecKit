import { io as createSocketClient } from "socket.io-client";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { SubmissionReceiptResult } from "@classroom/shared";
import {
  closeTestServer,
  createTestServer,
  listenOnEphemeralPort,
  seedActivity,
} from "../helpers.js";

describe("submission receipt", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];
  const sockets: ReturnType<typeof createSocketClient>[] = [];

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.close());
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("accepts one answer per student and question and records closed attempts", async () => {
    const server = createTestServer();
    servers.push(server);
    const activityId = seedActivity(server.database, 3);
    const teacher = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const authorization = { Authorization: `Bearer ${teacher.body.token}` };
    await request(server.app).post("/api/activities/start").set(authorization);
    await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(authorization)
      .send({ state: "Open" });

    const firstStudent = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "s001", groupName: "g1" });
    const secondStudent = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "s002", groupName: "g1" });
    const closedStudent = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "s003", groupName: "g2" });
    const firstAuth = { Authorization: `Bearer ${firstStudent.body.token}` };
    const secondAuth = { Authorization: `Bearer ${secondStudent.body.token}` };
    const closedAuth = { Authorization: `Bearer ${closedStudent.body.token}` };

    const unauthenticated = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .send({ answerText: "first" });
    expect(unauthenticated.status).toBe(401);

    const accepted = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set(firstAuth)
      .send({
        answerText: "first answer",
        studentId: "SPOOFED",
        groupName: "G99",
      });
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({
      questionNumber: 1,
      answerText: "first answer",
      acceptedState: "Queued",
      message: "已送出",
      locked: true,
    });

    const duplicate = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set(firstAuth)
      .send({ answerText: "replacement answer" });
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.answerText).toBe("first answer");

    const otherMember = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set(secondAuth)
      .send({ answerText: "same group, separate student" });
    expect(otherMember.status).toBe(200);

    const closedQuestion = await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(authorization)
      .send({ state: "Closed" });
    expect(closedQuestion.status).toBe(200);
    const winners = server.database
      .prepare(
        "SELECT studentId, confirmedWinner FROM Submission WHERE questionNumber = 1 ORDER BY sequence",
      )
      .all();
    expect(winners).toEqual([
      { studentId: "S001", confirmedWinner: 1 },
      { studentId: "S002", confirmedWinner: 0 },
    ]);

    await request(server.app)
      .put("/api/activities/questions/2/state")
      .set(authorization)
      .send({ state: "Open" });
    const invalid = await request(server.app)
      .post("/api/activities/questions/2/submissions")
      .set(closedAuth)
      .send({ answerText: "   " });
    expect(invalid.body).toMatchObject({
      questionNumber: 2,
      acceptedState: "Queued",
      message: "已送出",
      locked: true,
    });
    await server.submissionQueue.drain(2);
    const invalidSubmission = server.database
      .prepare(
        "SELECT acceptedState, invalidReason FROM Submission WHERE studentId = ? AND questionNumber = 2",
      )
      .get("S003");
    expect(invalidSubmission).toEqual({
      acceptedState: "Invalid",
      invalidReason: "答案不可空白",
    });

    const closed = await request(server.app)
      .post("/api/activities/questions/3/submissions")
      .set(closedAuth)
      .send({ answerText: "closed question attempt" });
    expect(closed.body).toMatchObject({
      questionNumber: 3,
      acceptedState: "Closed",
      message: "已截止",
      locked: true,
    });

    const submissions = server.database
      .prepare(
        `SELECT studentId, groupName, questionNumber, answerText, sequence, acceptedState
         FROM Submission WHERE activityId = ? ORDER BY sequence`,
      )
      .all(activityId);
    expect(submissions).toHaveLength(4);
    expect(submissions).toMatchObject([
      {
        studentId: "S001",
        groupName: "G1",
        questionNumber: 1,
        answerText: "first answer",
        acceptedState: "Submitted",
      },
      {
        studentId: "S002",
        groupName: "G1",
        questionNumber: 1,
        answerText: "same group, separate student",
        acceptedState: "Submitted",
      },
      {
        studentId: "S003",
        groupName: "G2",
        questionNumber: 2,
        answerText: "   ",
        acceptedState: "Invalid",
      },
      {
        studentId: "S003",
        groupName: "G2",
        questionNumber: 3,
        answerText: "closed question attempt",
        acceptedState: "Closed",
      },
    ]);
  });

  it("accepts authenticated Socket.IO submissions using the session identity", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database);
    const teacher = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const authorization = { Authorization: `Bearer ${teacher.body.token}` };
    await request(server.app).post("/api/activities/start").set(authorization);
    await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(authorization)
      .send({ state: "Open" });
    const student = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "socket-student", groupName: "g3" });
    const baseUrl = await listenOnEphemeralPort(server);
    const socket = createSocketClient(baseUrl, {
      auth: { token: student.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("connect_error", reject);
    });

    const result = await new Promise<SubmissionReceiptResult>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Socket submission acknowledgement timed out")),
        2000,
      );
      socket.emit(
        "student:submit",
        {
          questionNumber: 1,
          answerText: "socket answer",
          studentId: "SPOOFED",
          groupName: "G99",
        },
        (response: SubmissionReceiptResult) => {
          clearTimeout(timer);
          resolve(response);
        },
      );
    });
    expect(result).toMatchObject({
      questionNumber: 1,
      answerText: "socket answer",
      acceptedState: "Queued",
      message: "已送出",
    });
    await server.submissionQueue.drain(1);
    expect(
      server.database
        .prepare("SELECT studentId FROM Submission")
        .get(),
    ).toEqual({ studentId: "SOCKET-STUDENT" });
  });

  it("returns 已截止 for a closed question without creating a queue entry", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database, 1);
    const student = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "closed-student", groupName: "g1" });

    const response = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${student.body.token}` })
      .send({ answerText: "late answer" });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      questionNumber: 1,
      answerText: "late answer",
      acceptedState: "Closed",
      message: "已截止",
      locked: true,
    });
    expect(
      server.database
        .prepare("SELECT COUNT(*) AS count FROM SubmissionQueue")
        .get(),
    ).toEqual({ count: 0 });
  });

  it("ignores a repeated student/question submission and returns the first answer", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database, 1);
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
      .send({ studentId: "repeat-student", groupName: "g1" });
    const studentAuth = { Authorization: `Bearer ${student.body.token}` };

    const first = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set(studentAuth)
      .send({ answerText: "first answer" });
    const repeated = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set(studentAuth)
      .send({ answerText: "replacement answer" });
    await server.submissionQueue.drain(1);

    expect(first.body).toMatchObject({
      questionNumber: 1,
      answerText: "first answer",
      message: "已送出",
    });
    expect(repeated.body).toMatchObject({
      questionNumber: 1,
      answerText: "first answer",
      message: "已送出",
      locked: true,
    });
    expect(
      server.database
        .prepare(
          "SELECT COUNT(*) AS count FROM Submission WHERE studentId = ? AND questionNumber = ?",
        )
        .get("REPEAT-STUDENT", 1),
    ).toEqual({ count: 1 });
    expect(
      server.database
        .prepare(
          "SELECT COUNT(*) AS count FROM SubmissionQueue WHERE submissionId IN (SELECT id FROM Submission WHERE studentId = ? AND questionNumber = ?)",
        )
        .get("REPEAT-STUDENT", 1),
    ).toEqual({ count: 1 });
  });
});
