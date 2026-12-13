import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const KEY = Buffer.alloc(32, 1).toString("base64");

describe("config", () => {
  it("PUBLIC_BASE_URL hat den Default http://localhost:8095", () => {
    const c = loadConfig({ TOKEN_ENCRYPTION_KEY: KEY });
    expect(c.publicBaseUrl).toBe("http://localhost:8095");
    expect(c.redirectUri).toBe("http://localhost:8095/oauth/callback");
    expect(c.allowedHostnames).toContain("localhost");
  });
});
