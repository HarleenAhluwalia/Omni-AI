// Omni AI's view of the calendar: local times, all-day items, and study blocks.
const mockCreate = jest.fn();

jest.mock("@anthropic-ai/sdk", () =>
  jest.fn().mockImplementation(() => ({
    beta: { messages: { create: mockCreate } },
  }))
);

jest.mock("../config/supabase", () => {
  const { createMockSupabase } = require("./helpers/supabaseMock");
  return createMockSupabase();
});

const request = require("supertest");
const {
  askAI,
  describeWhen,
  buildTaskContext,
  buildScheduleContext,
} = require("../services/aiService");

const LA = "America/Los_Angeles";

describe("describeWhen", () => {
  test("an all-day due date is that calendar day, with no clock time", () => {
    // stored as end of day UTC, which is 4:59 PM in Los Angeles
    expect(describeWhen("2026-10-12T23:59:59Z", LA, true)).toBe("Monday, Oct 12, 2026 (all day)");
  });

  test("a timed item is shown in the student's zone", () => {
    expect(describeWhen("2026-12-13T01:00:00Z", LA)).toBe("Saturday, Dec 12, 2026, 5:00 PM");
    expect(describeWhen("2026-07-01T16:30:00Z", LA)).toBe("Wednesday, Jul 1, 2026, 9:30 AM");
  });

  test("missing or invalid values are Unknown", () => {
    expect(describeWhen(null, LA)).toBe("Unknown");
    expect(describeWhen("not a date", LA)).toBe("Unknown");
  });
});

describe("buildTaskContext", () => {
  test("uses local times and never passes a raw UTC timestamp", () => {
    const text = buildTaskContext(
      [
        { id: "a", title: "Final Report", due_date: "2026-12-12T23:59:59Z", has_due_time: false },
        {
          id: "b",
          title: "Practice",
          due_date: "2026-12-13T01:00:00Z",
          start_time: "2026-12-13T00:00:00Z",
          has_due_time: true,
        },
      ],
      LA
    );

    expect(text).toContain("Due: Saturday, Dec 12, 2026 (all day)");
    expect(text).toContain("Due: Saturday, Dec 12, 2026, 5:00 PM");
    expect(text).toContain("Starts: Saturday, Dec 12, 2026, 4:00 PM");
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
  });
});

describe("buildScheduleContext", () => {
  test("lists blocks as local time ranges", () => {
    expect(
      buildScheduleContext(
        [{ start_time: "2026-12-11T00:01:00Z", end_time: "2026-12-11T00:41:00Z", task_title: "Study Session" }],
        LA
      )
    ).toBe("- Thursday, Dec 10, 2026, 4:01 PM to 4:41 PM: Study Session");
  });

  test("says so when nothing is scheduled", () => {
    expect(buildScheduleContext([], LA)).toMatch(/No study blocks/);
  });
});

describe("askAI prompt", () => {
  beforeEach(() => mockCreate.mockReset());

  test("includes study blocks and tells Claude the times are already local", async () => {
    mockCreate.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "ok" }],
      usage: {},
    });

    await askAI("what's on Dec 10?", [], 60, "text", {
      timeZone: LA,
      schedules: [
        { start_time: "2026-12-11T00:01:00Z", end_time: "2026-12-11T00:41:00Z", task_title: "Study Session" },
      ],
    });

    const { system } = mockCreate.mock.calls[0][0];
    expect(system).toContain("Scheduled Study Blocks (next 14 days)");
    expect(system).toContain("Thursday, Dec 10, 2026, 4:01 PM to 4:41 PM: Study Session");
    expect(system).toContain("already in the student's time zone");
    expect(system).not.toContain("stored in UTC");
  });
});

describe("POST /api/ai/chat", () => {
  const { createApp } = require("../src/app");
  const supabase = require("../config/supabase");
  const { signToken } = require("../src/middleware/auth");

  const USER = "11111111-1111-4111-8111-111111111111";
  const auth = `Bearer ${signToken({ id: USER, email: "student@example.com" })}`;
  const iso = (offsetDays) => new Date(Date.now() + offsetDays * 86400000).toISOString();

  test("tells Claude only about study blocks from yesterday through the next 14 days", async () => {
    supabase.__reset();
    supabase.__store.tasks.push({ id: "t1", user_id: USER, title: "Essay", completion_status: "not_started" });
    supabase.__store.schedules.push(
      { id: "old", user_id: USER, start_time: iso(-10), end_time: iso(-9.9), tasks: { title: "Old Block" } },
      { id: "soon", user_id: USER, start_time: iso(2), end_time: iso(2.03), tasks: { title: "Soon Block" } },
      { id: "far", user_id: USER, start_time: iso(30), end_time: iso(30.03), tasks: { title: "Far Block" } },
      { id: "theirs", user_id: "someone-else", start_time: iso(1), end_time: iso(1.03), tasks: { title: "Not Yours" } }
    );
    mockCreate.mockReset().mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [{ type: "text", text: "ok" }],
      usage: {},
    });

    const res = await request(createApp())
      .post("/api/ai/chat")
      .set("Authorization", auth)
      .send({ message: "what's coming up?", time_zone: LA });

    expect(res.status).toBe(200);
    const { system } = mockCreate.mock.calls[0][0];
    expect(system).toContain("Soon Block");
    expect(system).not.toContain("Old Block");
    expect(system).not.toContain("Far Block");
    expect(system).not.toContain("Not Yours");
  });
});
