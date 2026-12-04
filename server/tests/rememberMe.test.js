// "Remember me" on login: a 30-day token instead of the normal one.
jest.mock("../config/supabase", () => {
  const { createMockSupabase } = require("./helpers/supabaseMock");
  return createMockSupabase();
});

const request = require("supertest");
const jwt = require("jsonwebtoken");
const { createApp } = require("../src/app");
const { UserRepository } = require("../src/config/db");

const app = createApp();
const DAY = 24 * 60 * 60;
const creds = { email: "remember@example.com", password: "Password123!" };

const lifetime = (token) => {
  const { iat, exp } = jwt.decode(token);
  return exp - iat;
};

beforeAll(async () => {
  UserRepository._reset();
  await request(app).post("/api/auth/register").send({ name: "Remember Test", ...creds });
});

test("remember_me gives a 30-day session", async () => {
  const res = await request(app).post("/api/auth/login").send({ ...creds, remember_me: true });
  expect(res.status).toBe(200);
  expect(lifetime(res.body.token)).toBe(30 * DAY);
});

test("without remember_me the normal (shorter) session is used", async () => {
  const res = await request(app).post("/api/auth/login").send(creds);
  expect(res.status).toBe(200);
  expect(lifetime(res.body.token)).toBeLessThan(30 * DAY);
});
