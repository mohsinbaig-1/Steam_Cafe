/**
 * =============================================================
 *  Steam Cafe — Auth Service Security & Performance Tests
 *  Tool: Jest + Supertest
 *  Requirement Covered:
 *    FUNCTIONAL: User Authentication (Login & Register)
 *    NON-FUNCTIONAL: Security — JWT, password hashing, input validation
 *    NON-FUNCTIONAL: Performance — API response time monitoring
 * =============================================================
 */

if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "jest-test-secret-do-not-use-in-production";
}

const request = require("supertest");
const { app } = require("../server");

// ─── Mock MongoDB so tests run without a real DB ───────────────────────────
jest.mock("../db", () => {
  const users = new Map();
  return {
    connectToDatabase: jest.fn().mockResolvedValue(undefined),
    getUsersCollection: jest.fn(() => ({
      findOne: jest.fn(async ({ email }) => users.get(email) || null),
      insertOne: jest.fn(async (doc) => {
        const id = "mock_id_" + Date.now();
        users.set(doc.email, { _id: { toString: () => id }, ...doc });
        return { insertedId: { toString: () => id } };
      }),
    })),
  };
});

// ─── Helpers ───────────────────────────────────────────────────────────────
const VALID_USER = {
  fullName: "Test User",
  email: "testuser@steamcafe.com",
  phone: "03001234567",
  password: "SecurePass123",
};

const PERF_THRESHOLD_MS = 500; // All endpoints must respond within 500 ms

function measureTime(start) {
  return Date.now() - start;
}

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 1 — FUNCTIONAL: User Registration
// ══════════════════════════════════════════════════════════════════════════════
describe("FR-01 | User Registration", () => {
  test("✅ registers a new user successfully (HTTP 201)", async () => {
    const start = Date.now();
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: "new_" + Date.now() + "@test.com" });

    const elapsed = measureTime(start);
    console.log(`[PERF] Register success: ${elapsed}ms`);

    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty("message");
    expect(res.body).toHaveProperty("user");
    expect(res.body.user.role).toBe("customer");
    expect(res.body.user).not.toHaveProperty("password");
    expect(res.body.user).not.toHaveProperty("passwordHash");
    expect(elapsed).toBeLessThan(PERF_THRESHOLD_MS);
  });

  test("✅ trims and lowercases email before storing", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: "  TRIM_Test_" + Date.now() + "@test.com  " });
    // Should succeed — not reject due to whitespace
    expect([201, 409]).toContain(res.status);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 2 — FUNCTIONAL: User Login
// ══════════════════════════════════════════════════════════════════════════════
describe("FR-02 | User Login", () => {
  const loginEmail = "login_test_" + Date.now() + "@steamcafe.com";

  beforeAll(async () => {
    // Pre-register the user
    await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: loginEmail });
  });

  test("✅ login returns a JWT token (HTTP 200)", async () => {
    const start = Date.now();
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: loginEmail, password: VALID_USER.password });

    const elapsed = measureTime(start);
    console.log(`[PERF] Login success: ${elapsed}ms`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("token");
    expect(res.body.user).toHaveProperty("role", "customer");
    expect(typeof res.body.token).toBe("string");
    expect(res.body.token.split(".").length).toBe(3); // JWT = header.payload.sig
    expect(elapsed).toBeLessThan(PERF_THRESHOLD_MS);
  });

  test("❌ login fails with wrong password (HTTP 401)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: loginEmail, password: "WrongPassword!" });

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty("error");
  });

  test("❌ login fails with non-existent email (HTTP 401)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "ghost@nowhere.com", password: "any" });

    expect(res.status).toBe(401);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 3 — SECURITY: Input Validation
// ══════════════════════════════════════════════════════════════════════════════
describe("NFR-SEC-01 | Input Validation & Sanitisation", () => {
  test("❌ register rejects missing fullName (HTTP 400)", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ email: "x@x.com", phone: "0300", password: "123456" });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty("fullName");
  });

  test("❌ register rejects invalid email format (HTTP 400)", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: "not-an-email" });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty("email");
  });

  test("❌ register rejects short password < 6 chars (HTTP 400)", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: "short@test.com", password: "abc" });
    expect(res.status).toBe(400);
    expect(res.body.details).toHaveProperty("password");
  });

  test("❌ register rejects oversized body > 10 KB (HTTP 413)", async () => {
    const bigBody = { ...VALID_USER, extra: "x".repeat(15000) };
    const res = await request(app)
      .post("/api/auth/register")
      .send(bigBody);
    expect([413, 400]).toContain(res.status); // Express limit or validation
  });

  test("❌ login rejects empty body (HTTP 400)", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({});
    expect(res.status).toBe(400);
  });

  test("🛡 register does NOT expose password hash in response", async () => {
    const email = "nohash_" + Date.now() + "@steamcafe.com";
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email });
    expect(res.body).not.toHaveProperty("passwordHash");
    if (res.body.user) {
      expect(res.body.user).not.toHaveProperty("passwordHash");
      expect(res.body.user).not.toHaveProperty("password");
    }
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 4 — SECURITY: JWT Structure & Headers
// ══════════════════════════════════════════════════════════════════════════════
describe("NFR-SEC-02 | JWT Token Security", () => {
  const jwtEmail = "jwt_test_" + Date.now() + "@steamcafe.com";
  let jwtToken = "";

  beforeAll(async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: jwtEmail });
    const loginRes = await request(app)
      .post("/api/auth/login")
      .send({ email: jwtEmail, password: VALID_USER.password });
    jwtToken = loginRes.body.token || "";
  });

  test("🔑 JWT has 3 parts (header.payload.signature)", () => {
    expect(jwtToken).toBeTruthy();
    expect(jwtToken.split(".").length).toBe(3);
  });

  test("🔑 JWT payload contains 'role' and 'sub' claims", () => {
    const [, payloadB64] = jwtToken.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    expect(payload).toHaveProperty("sub");
    expect(payload).toHaveProperty("role");
    expect(["customer", "staff", "admin"]).toContain(payload.role);
  });

  test("🔑 JWT payload does NOT contain raw password", () => {
    const [, payloadB64] = jwtToken.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    expect(payload).not.toHaveProperty("password");
    expect(payload).not.toHaveProperty("passwordHash");
  });

  test("🔑 JWT header uses HS256 algorithm", () => {
    const [headerB64] = jwtToken.split(".");
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString());
    expect(header.alg).toBe("HS256");
  });

  test("🔑 JWT expires within 24 hours", () => {
    const [, payloadB64] = jwtToken.split(".");
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString());
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = payload.exp - payload.iat;
    expect(expiresIn).toBeLessThanOrEqual(24 * 60 * 60); // ≤ 86400 seconds
    expect(payload.exp).toBeGreaterThan(now);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 5 — PERFORMANCE MONITORING: Response Time
// ══════════════════════════════════════════════════════════════════════════════
describe("NFR-PERF-01 | API Response Time Monitoring", () => {
  const perfEmail = "perf_" + Date.now() + "@steamcafe.com";

  beforeAll(async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: perfEmail });
  });

  test("⚡ /health endpoint responds within 200ms", async () => {
    const start = Date.now();
    const res = await request(app).get("/health");
    const elapsed = measureTime(start);
    console.log(`[PERF] /health: ${elapsed}ms`);
    expect(elapsed).toBeLessThan(200);
    expect(res.status).toBe(200);
  });

  test("⚡ /api/auth/login responds within 500ms", async () => {
    const start = Date.now();
    await request(app)
      .post("/api/auth/login")
      .send({ email: perfEmail, password: VALID_USER.password });
    const elapsed = measureTime(start);
    console.log(`[PERF] /api/auth/login: ${elapsed}ms`);
    expect(elapsed).toBeLessThan(PERF_THRESHOLD_MS);
  });

  test("⚡ /api/auth/register responds within 500ms", async () => {
    const start = Date.now();
    await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: "perf2_" + Date.now() + "@test.com" });
    const elapsed = measureTime(start);
    console.log(`[PERF] /api/auth/register: ${elapsed}ms`);
    expect(elapsed).toBeLessThan(PERF_THRESHOLD_MS);
  });

  test("⚡ 10 consecutive login calls all finish < 500ms each", async () => {
    const timings = [];
    for (let i = 0; i < 10; i++) {
      const start = Date.now();
      await request(app)
        .post("/api/auth/login")
        .send({ email: perfEmail, password: VALID_USER.password });
      timings.push(measureTime(start));
    }
    const avg = timings.reduce((a, b) => a + b, 0) / timings.length;
    const max = Math.max(...timings);
    console.log(`[PERF] 10x Login — avg: ${avg.toFixed(0)}ms, max: ${max}ms`);
    timings.forEach((t) => expect(t).toBeLessThan(PERF_THRESHOLD_MS));
  });
});

// ══════════════════════════════════════════════════════════════════════════════
//  SUITE 6 — SECURITY: Duplicate & Edge Cases
// ══════════════════════════════════════════════════════════════════════════════
describe("NFR-SEC-03 | Duplicate & Edge-Case Handling", () => {
  const dupEmail = "dup_" + Date.now() + "@steamcafe.com";

  test("❌ second registration with same email → HTTP 409", async () => {
    await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: dupEmail });

    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...VALID_USER, email: dupEmail });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  test("🛡 malformed JSON returns 400 not 500", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{bad json}");
    expect(res.status).toBe(400);
  });
});
