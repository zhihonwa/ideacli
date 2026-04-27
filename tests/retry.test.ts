import { describe, it, expect, vi } from "vitest";
import { retryRequest } from "../src/fetcher/retry.js";
import { NetworkError } from "../src/errors/index.js";

describe("RetryStrategy", () => {
  it("returns result on first success", async () => {
    const fn = vi.fn().mockResolvedValue("ok");
    const result = await retryRequest(fn, 2);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("retries on failure and succeeds", async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(new Error("fail"))
      .mockResolvedValue("ok");
    const result = await retryRequest(fn, 2);
    expect(result).toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("throws NetworkError after all retries exhausted", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(retryRequest(fn, 2)).rejects.toThrow(NetworkError);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("respects maxRetries=0 (no retry)", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("fail"));
    await expect(retryRequest(fn, 0)).rejects.toThrow(NetworkError);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
