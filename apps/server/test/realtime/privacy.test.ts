import { io as createSocketClient } from "socket.io-client";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeTestServer,
  createTestServer,
  listenOnEphemeralPort,
  seedActivity,
} from "../helpers.js";

describe("pre-settlement submission privacy", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];
  const sockets: ReturnType<typeof createSocketClient>[] = [];

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.close());
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("sends background status only to the matching student's socket", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database);
    const teacher = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacherAuth = { Authorization: `Bearer ${teacher.body.token}` };
    await request(server.app).post("/api/activities/start").set(teacherAuth);
    await request(server.app)
      .put("/api/activities/questions/1/state")
      .set(teacherAuth)
      .send({ state: "Open" });

    const first = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "private-one", groupName: "g1" });
    const second = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "private-two", groupName: "g2" });
    const baseUrl = await listenOnEphemeralPort(server);
    const firstSocket = createSocketClient(baseUrl, {
      auth: { token: first.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    const secondSocket = createSocketClient(baseUrl, {
      auth: { token: second.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    const teacherSocket = createSocketClient(baseUrl, {
      auth: { token: teacher.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(firstSocket, secondSocket, teacherSocket);
    await Promise.all(
      [firstSocket, secondSocket, teacherSocket].map(
        (socket) =>
          new Promise<void>((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
          }),
      ),
    );

    const firstEvents: unknown[] = [];
    const secondEvents: unknown[] = [];
    const teacherEvents: unknown[] = [];
    firstSocket.on("student:submission-status", (event) => firstEvents.push(event));
    secondSocket.on("student:submission-status", (event) => secondEvents.push(event));
    teacherSocket.on("student:submission-status", (event) => teacherEvents.push(event));
    const firstStatus = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("First student's status event timed out")),
        2000,
      );
      firstSocket.once("student:submission-status", (event) => {
        clearTimeout(timer);
        resolve(event);
      });
    });
    const secondStatus = new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Second student's status event timed out")),
        2000,
      );
      secondSocket.once("student:submission-status", (event) => {
        clearTimeout(timer);
        resolve(event);
      });
    });

    const firstResponse = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${first.body.token}` })
      .send({ answerText: "private answer one" });
    const secondResponse = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${second.body.token}` })
      .send({ answerText: "private answer two" });
    await server.submissionQueue.drain(1);

    expect(firstResponse.body.answerText).toBe("private answer one");
    expect(secondResponse.body.answerText).toBe("private answer two");
    expect(
      server.database
        .prepare(
          "SELECT studentId, acceptedState FROM Submission ORDER BY sequence",
        )
        .all(),
    ).toEqual([
      { studentId: "PRIVATE-ONE", acceptedState: "Submitted" },
      { studentId: "PRIVATE-TWO", acceptedState: "Submitted" },
    ]);
    await Promise.all([firstStatus, secondStatus]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(firstEvents).toHaveLength(1);
    expect(firstEvents[0]).toMatchObject({
      questionNumber: 1,
      answerText: "private answer one",
      acceptedState: "Submitted",
    });
    expect(secondEvents).toHaveLength(1);
    expect(secondEvents[0]).toMatchObject({
      questionNumber: 1,
      answerText: "private answer two",
      acceptedState: "Submitted",
    });
    expect(teacherEvents).toEqual([]);
    expect(firstEvents[0]).not.toHaveProperty("studentId");
    expect(firstEvents[0]).not.toHaveProperty("groupName");
    expect(firstEvents[0]).not.toHaveProperty("rank");
  });
});
