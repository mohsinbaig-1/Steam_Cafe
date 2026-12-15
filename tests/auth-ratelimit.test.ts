import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCheckRateLimit = vi.fn();

vi.mock("@/lib/server/db", () => ({
  connectToDatabase: vi.fn().mockResolvedValue(undefined)
}));

vi.mock("@/lib/server/redis", () => ({
  checkRateLimit: mockCheckRateLimit
}));

vi.mock("@/models/User", () => ({
  UserModel: {
    init: vi.fn().mockResolvedValue(undefined),
    findOne: vi.fn().mockResolvedValue(null)
  }
}));

describe("Auth Brute-Force Rate Limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 429 on /api/auth/login when rate limit is exceeded", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0 });
    const { POST } = await import("@/app/api/auth/login/route");

    const response = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.10" },
        body: JSON.stringify({ email: "user@example.com", password: "wrongpassword" })
      })
    );

    expect(response.status).toBe(429);
    const data = await response.json();
    expect(data.error).toMatch(/too many login attempts/i);
  });

  it("returns 429 on /api/auth/register when rate limit is exceeded", async () => {
    mockCheckRateLimit.mockResolvedValueOnce({ allowed: false, remaining: 0 });
    const { POST } = await import("@/app/api/auth/register/route");

    const response = await POST(
      new Request("http://localhost/api/auth/register", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.11" },
        body: JSON.stringify({
          fullName: "Test User",
          email: "user@example.com",
          phone: "03001234567",
          password: "password123"
        })
      })
    );

    expect(response.status).toBe(429);
    const data = await response.json();
    expect(data.error).toMatch(/too many registration attempts/i);
  });
});
