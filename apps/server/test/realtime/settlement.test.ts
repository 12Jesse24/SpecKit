import { io as createSocketClient } from "socket.io-client";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import {
  closeTestServer,
  createTestServer,
  listenOnEphemeralPort,
  seedActivity,
} from "../helpers.js";

function waitForEvent(
  socket: ReturnType<typeof createSocketClient>,
  eventName: string,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`${eventName} event timed out`)),
      2000,
    );
    socket.once(eventName, (payload: unknown) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe("settlement privacy and results", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];
  const sockets: ReturnType<typeof createSocketClient>[] = [];

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.close());
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("reveals per-student group results only after settlement and on reconnect", async () => {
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
    const first = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "winner", groupName: "g1" });
    const second = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "other", groupName: "g2" });
    const baseUrl = await listenOnEphemeralPort(server);
    const teacherSocket = createSocketClient(baseUrl, {
      auth: { token: teacher.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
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
    sockets.push(teacherSocket, firstSocket, secondSocket);
    await Promise.all(
      [teacherSocket, firstSocket, secondSocket].map(
        (socket) =>
          new Promise<void>((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
          }),
      ),
    );

    const teacherResults: unknown[] = [];
    const firstResults: unknown[] = [];
    const secondResults: unknown[] = [];
    teacherSocket.on("settlement:available", (result) =>
      teacherResults.push(result),
    );
    firstSocket.on("settlement:available", (result) =>
      firstResults.push(result),
    );
    secondSocket.on("settlement:available", (result) =>
      secondResults.push(result),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(teacherResults).toEqual([]);
    expect(firstResults).toEqual([]);
    expect(secondResults).toEqual([]);

    const submission = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${first.body.token}` })
      .send({ answerText: "winning answer" });
    expect(submission.status).toBe(200);
    await server.submissionQueue.drain(1);

    const teacherResult = waitForEvent(teacherSocket, "settlement:available");
    const firstResult = waitForEvent(firstSocket, "settlement:available");
    const secondResult = waitForEvent(secondSocket, "settlement:available");
    const settled = await request(server.app)
      .post("/api/activities/settle")
      .set(teacherAuth)
      .send();

    expect(settled.status).toBe(200);
    expect(await teacherResult).toMatchObject({
      activityStage: "Settled",
      winners: [
        { questionNumber: 1, studentId: "WINNER", groupName: "G1" },
      ],
      ownGroupWins: null,
    });
    expect(await firstResult).toMatchObject({
      activityStage: "Settled",
      ownGroupWins: [{ questionNumber: 1, won: true }],
    });
    expect(await secondResult).toMatchObject({
      activityStage: "Settled",
      ownGroupWins: [{ questionNumber: 1, won: false }],
    });

    const lateSubmission = await request(server.app)
      .post("/api/activities/questions/1/submissions")
      .set({ Authorization: `Bearer ${second.body.token}` })
      .send({ answerText: "after settlement" });
    expect(lateSubmission.status).toBe(409);
    expect(
      server.database
        .prepare("SELECT COUNT(*) AS count FROM Submission")
        .get(),
    ).toEqual({ count: 1 });

    const reconnectedSocket = createSocketClient(baseUrl, {
      auth: { token: second.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(reconnectedSocket);
    const reconnectedResult = waitForEvent(
      reconnectedSocket,
      "settlement:available",
    );
    await new Promise<void>((resolve, reject) => {
      reconnectedSocket.once("connect", resolve);
      reconnectedSocket.once("connect_error", reject);
      reconnectedSocket.connect();
    });
    expect(await reconnectedResult).toMatchObject({
      activityStage: "Settled",
      ownGroupWins: [{ questionNumber: 1, won: false }],
    });
  });
});
