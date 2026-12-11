// Settings > Account: freeze and delete.
jest.mock("../config/supabase", () => {
  const { createMockSupabase } = require("./helpers/supabaseMock");
  return createMockSupabase();
});

const request = require("supertest");
const { createApp } = require("../src/app");
const { UserRepository } = require("../src/config/db");
const supabase = require("../config/supabase");
const { signToken } = require("../src/middleware/auth");

const app = createApp();
const USER = { id: "11111111-1111-4111-8111-111111111111", name: "Sam", email: "sam@example.com" };
const OTHER = "22222222-2222-4222-8222-222222222222";
const auth = `Bearer ${signToken(USER)}`;

beforeEach(() => {
  UserRepository._reset();
  UserRepository.create({ ...USER, createdAt: new Date().toISOString() });
  supabase.__reset();
  supabase.__store.tasks.push({ id: "t1", user_id: USER.id }, { id: "t2", user_id: OTHER });
  supabase.__store.schedules.push({ id: "s1", user_id: USER.id }, { id: "s2", user_id: OTHER });
});

test("freezing blocks the existing session until the user logs in again", async () => {
  expect((await request(app).get("/api/auth/me").set("Authorization", auth)).status).toBe(200);

  const res = await request(app).post("/api/auth/account/freeze").set("Authorization", auth);
  expect(res.body).toEqual({ frozen: true });

  expect((await request(app).get("/api/auth/me").set("Authorization", auth)).status).toBe(403);
});

test("delete needs the account email typed exactly", async () => {
  const res = await request(app)
    .delete("/api/auth/account")
    .set("Authorization", auth)
    .send({ confirm_email: "wrong@example.com" });

  expect(res.status).toBe(400);
  expect(UserRepository.findById(USER.id)).not.toBeNull();
  expect(supabase.__store.tasks).toHaveLength(2);
});

test("delete removes only this user's data and login", async () => {
  const res = await request(app)
    .delete("/api/auth/account")
    .set("Authorization", auth)
    .send({ confirm_email: "SAM@example.com" });

  expect(res.body).toEqual({ deleted: true });
  expect(supabase.__store.tasks).toEqual([{ id: "t2", user_id: OTHER }]);
  expect(supabase.__store.schedules).toEqual([{ id: "s2", user_id: OTHER }]);
  expect(supabase.auth.admin.deleteUser).toHaveBeenCalledWith(USER.id);
  expect(UserRepository.findById(USER.id)).toBeNull();
});

test("account routes require login", async () => {
  expect((await request(app).post("/api/auth/account/freeze")).status).toBe(401);
  expect((await request(app).delete("/api/auth/account")).status).toBe(401);
});
