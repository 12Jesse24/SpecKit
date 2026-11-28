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

describe("teacher live ranking integration", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];
  const sockets: ReturnType<typeof createSocketClient>[] = [];

  afterEach(async () => {
    sockets.splice(0).forEach((socket) => socket.close());
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("pushes a 300 ms aggregate only to the authenticated teacher", async () => {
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

    const students = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        request(server.app)
          .post("/api/students/login")
          .send({ studentId: `student-${index}`, groupName: `g${index}` }),
      ),
    );
    const baseUrl = await listenOnEphemeralPort(server);
    const teacherSocket = createSocketClient(baseUrl, {
      auth: { token: teacher.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    const studentSocket = createSocketClient(baseUrl, {
      auth: { token: students[0].body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(teacherSocket, studentSocket);
    await Promise.all(
      [teacherSocket, studentSocket].map(
        (socket) =>
          new Promise<void>((resolve, reject) => {
            socket.once("connect", resolve);
            socket.once("connect_error", reject);
          }),
      ),
    );

    const teacherSnapshots: unknown[] = [];
    const studentEvents: unknown[] = [];
    teacherSocket.on("teacher:ranking", (snapshot) =>
      teacherSnapshots.push(snapshot),
    );
    studentSocket.on("teacher:ranking", (snapshot) =>
      studentEvents.push(snapshot),
    );
    await waitForEvent(teacherSocket, "teacher:ranking");
    teacherSnapshots.length = 0;

    await Promise.all(
      students.map((student, index) =>
        request(server.app)
          .post("/api/activities/questions/1/submissions")
          .set({ Authorization: `Bearer ${student.body.token}` })
          .send({ answerText: `answer-${index}` }),
      ),
    );
    await server.submissionQueue.drain(1);
    await new Promise((resolve) => setTimeout(resolve, 650));

    expect(teacherSnapshots.length).toBeGreaterThan(0);
    expect(teacherSnapshots.length).toBeLessThan(students.length);
    expect(teacherSnapshots.at(-1)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          questionNumber: 1,
          rank: 1,
          studentId: "STUDENT-0",
          groupName: "G0",
          answerText: "answer-0",
        }),
        expect.objectContaining({
          questionNumber: 1,
          rank: 5,
          studentId: "STUDENT-4",
          groupName: "G4",
          answerText: "answer-4",
        }),
      ]),
    );
    expect(studentEvents).toEqual([]);
  });
});
