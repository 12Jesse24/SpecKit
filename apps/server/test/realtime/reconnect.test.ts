import { io as createSocketClient } from "socket.io-client";
import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import {
  closeTestServer,
  createTestServer,
  listenOnEphemeralPort,
  seedActivity,
} from "../helpers.js";

describe("authenticated realtime reconnect state", () => {
  const servers: ReturnType<typeof createTestServer>[] = [];

  afterEach(async () => {
    await Promise.all(servers.splice(0).map(closeTestServer));
  });

  it("rejects anonymous sockets and restores student state after authenticated reconnection", async () => {
    const server = createTestServer();
    servers.push(server);
    seedActivity(server.database);
    const baseUrl = await listenOnEphemeralPort(server);

    const anonymous = createSocketClient(baseUrl, {
      transports: ["websocket"],
      reconnection: false,
    });
    const rejected = new Promise<string>((resolve, reject) => {
      anonymous.once("connect_error", (error) => resolve(error.message));
      anonymous.once("connect", () => reject(new Error("Anonymous socket connected")));
    });
    await expect(rejected).resolves.toMatch(/authentication/i);
    anonymous.close();

    const login = await request(server.app)
      .post("/api/students/login")
      .send({ studentId: "S-RECONNECT", groupName: "g2" });
    const studentSocket = createSocketClient(baseUrl, {
      auth: { token: login.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      studentSocket.once("connect", resolve);
      studentSocket.once("connect_error", reject);
    });

    const restored = await request(server.app)
      .get("/api/students/reconnect")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(restored.status).toBe(200);
    expect(restored.body.state).toMatchObject({
      studentId: "S-RECONNECT",
      groupName: "G2",
      activityStage: "Preparing",
      ownSubmissions: [],
    });

    const teacherLogin = await request(server.app)
      .post("/api/auth/teacher/login")
      .send({ username: "teacher-test", password: "password-test" });
    const teacherSocket = createSocketClient(baseUrl, {
      auth: { token: teacherLogin.body.token },
      transports: ["websocket"],
      reconnection: false,
    });
    await new Promise<void>((resolve, reject) => {
      teacherSocket.once("connect", resolve);
      teacherSocket.once("connect_error", reject);
    });

    const stageChanged = new Promise<{ stage: string }>((resolve) => {
      studentSocket.once("activity:stage-changed", resolve);
    });
    const start = await request(server.app)
      .post("/api/activities/start")
      .set("Authorization", `Bearer ${teacherLogin.body.token}`);
    expect(start.status).toBe(200);
    await expect(stageChanged).resolves.toEqual({ stage: "Running" });

    const questionChanged = new Promise<{
      questionNumber: number;
      state: string;
    }>((resolve) => {
      studentSocket.once("question:state-changed", resolve);
    });
    const openQuestion = await request(server.app)
      .put("/api/activities/questions/1/state")
      .set("Authorization", `Bearer ${teacherLogin.body.token}`)
      .send({ state: "Open" });
    expect(openQuestion.status).toBe(200);
    await expect(questionChanged).resolves.toMatchObject({
      questionNumber: 1,
      state: "Open",
    });

    const stateAfterBroadcast = await request(server.app)
      .get("/api/students/reconnect")
      .set("Authorization", `Bearer ${login.body.token}`);
    expect(stateAfterBroadcast.body.state).toMatchObject({
      activityStage: "Running",
      questionStates: [{ questionNumber: 1, state: "Open" }, { questionNumber: 2, state: "Closed" }],
    });

    studentSocket.close();
    teacherSocket.close();
  });
});
