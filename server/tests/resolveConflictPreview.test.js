// Resolve Conflict preview: shows the proposed move without saving it.
jest.mock("../config/supabase", () => {
  const { createMockSupabase } = require("./helpers/supabaseMock");
  return createMockSupabase();
});

const request = require("supertest");
const { createApp } = require("../src/app");
const supabase = require("../config/supabase");
const { signToken } = require("../src/middleware/auth");

const app = createApp();
const USER_ID = "11111111-1111-4111-8111-111111111111";
const auth = `Bearer ${signToken({ id: USER_ID, email: "owner@example.com" })}`;

const block = (id, start, end) => ({
  id,
  user_id: USER_ID,
  task_id: null,
  start_time: start,
  end_time: end,
  schedule_type: "study_block",
  status: "scheduled",
});

const A = block("77777777-7777-4777-8777-777777777777", "2026-10-25T09:00:00.000Z", "2026-10-25T10:00:00.000Z");
const B = block("88888888-8888-4888-8888-888888888888", "2026-10-25T09:30:00.000Z", "2026-10-25T10:30:00.000Z");

beforeEach(() => {
  supabase.__reset();
  supabase.__store.schedules.push({ ...A }, { ...B });
});

const send = (body) =>
  request(app)
    .post("/api/schedules/resolve-conflict")
    .set("Authorization", auth)
    .send({ schedule_a_id: A.id, schedule_b_id: B.id, ...body });

test("preview returns the proposed move and leaves both blocks unchanged", async () => {
  const res = await send({ preview: true });

  expect(res.status).toBe(200);
  expect(res.body.data).toMatchObject({ conflict: true, preview: true });
  expect(res.body.data.rescheduledTask.start_time).toBeTruthy();
  expect(res.body.data.updatedSchedule).toBeUndefined();
  expect(supabase.__store.schedules).toEqual([A, B]);
});

test("without preview the move is saved", async () => {
  const res = await send({});

  expect(res.status).toBe(200);
  const moved = res.body.data.updatedSchedule;
  expect(moved.start_time).toBe(res.body.data.rescheduledTask.start_time);
  expect(supabase.__store.schedules).not.toEqual([A, B]);
});
