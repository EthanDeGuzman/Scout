import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, errorMessage } from "@/api/client";

function respond(body: BodyInit | null, init: ResponseInit) {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(body, init)));
}

afterEach(() => vi.unstubAllGlobals());

describe("request", () => {
  it("maps the error body to an ApiError", async () => {
    respond(
      JSON.stringify({
        error: {
          code: "CONFLICT",
          message: "Already there",
          details: { a: 1 },
        },
      }),
      { status: 409, statusText: "Conflict" },
    );

    const err = await api.me().catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      code: "CONFLICT",
      message: "Already there",
      details: { a: 1 },
    });
  });

  it("turns a proxy 502 with no JSON into UNREACHABLE", async () => {
    respond("Bad Gateway", { status: 502 });

    const err = await api.me().catch((e: unknown) => e);

    expect(err).toMatchObject({ status: 502, code: "UNREACHABLE" });
  });

  it("gives other failures without a body the UNKNOWN code", async () => {
    respond("", { status: 500, statusText: "Server Error" });

    const err = await api.me().catch((e: unknown) => e);

    expect(err).toMatchObject({
      status: 500,
      code: "UNKNOWN",
      message: "Server Error",
    });
  });

  it("turns a rejected fetch into NETWORK_ERROR", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));

    const err = await api.me().catch((e: unknown) => e);

    expect(err).toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("returns undefined for 204", async () => {
    respond(null, { status: 204 });

    await expect(api.logout()).resolves.toBeUndefined();
  });

  it("returns the parsed body on success", async () => {
    respond(JSON.stringify({ id: "u1" }), { status: 200 });

    await expect(api.me()).resolves.toEqual({ id: "u1" });
  });
});

describe("errorMessage", () => {
  it("uses the server's message, or the fallback for anything else", () => {
    expect(
      errorMessage(new ApiError(400, "VALIDATION_ERROR", "Bad", null), "x"),
    ).toBe("Bad");
    expect(errorMessage(new Error("boom"), "Couldn't do it")).toBe(
      "Couldn't do it",
    );
  });
});
