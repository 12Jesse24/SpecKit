import { describe, expect, it } from "vitest";
import { ApiError } from "./api.js";
import { retrySubmission } from "./retry.js";

describe("submission retry", () => {
  it("retries the same student and question key until the server responds", async () => {
    const identity = { studentId: "S001", questionNumber: 2 };
    const receivedKeys: typeof identity[] = [];
    const controller = new AbortController();
    let attempts = 0;

    const result = await retrySubmission(
      identity,
      async (key) => {
        receivedKeys.push({ ...key });
        attempts += 1;
        if (attempts < 3) {
          throw new TypeError("Network unavailable");
        }
        return "reply";
      },
      controller.signal,
      1,
      2,
    );

    expect(result).toBe("reply");
    expect(receivedKeys).toEqual([identity, identity, identity]);
  });

  it("does not retry after an explicit HTTP error response", async () => {
    const controller = new AbortController();
    let attempts = 0;

    await expect(
      retrySubmission(
        { studentId: "S001", questionNumber: 1 },
        async () => {
          attempts += 1;
          throw new ApiError("Closed", 409);
        },
        controller.signal,
        1,
        2,
      ),
    ).rejects.toThrow("Closed");
    expect(attempts).toBe(1);
  });
});
