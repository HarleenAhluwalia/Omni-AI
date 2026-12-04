// Omni AI adding tasks to the calendar: input checks, time zones and the tool loop.
const mockCreate = jest.fn();
const mockInsert = jest.fn();

jest.mock("@anthropic-ai/sdk", () =>
  jest.fn().mockImplementation(() => ({
    beta: { messages: { create: mockCreate } },
  }))
);

jest.mock("../config/supabase", () => ({
  from: () => ({
    insert: (rows) => {
      mockInsert(rows);
      return {
        select: () => ({
          single: async () => ({ data: { id: "task-1", ...rows[0] }, error: null }),
        }),
      };
    },
  }),
}));

const { askAI } = require("../services/aiService");
const {
  buildTaskFromToolInput,
  makeAddTask,
  zonedTimeToUtc,
} = require("../services/aiTaskService");

const LA = "America/Los_Angeles";

describe("zonedTimeToUtc", () => {
  test("converts winter and summer times in Los Angeles", () => {
    expect(zonedTimeToUtc("2026-12-18", "15:00", LA)).toBe("2026-12-18T23:00:00.000Z");
    expect(zonedTimeToUtc("2026-07-01", "09:30", LA)).toBe("2026-07-01T16:30:00.000Z");
  });

  test("handles the day clocks spring forward", () => {
    expect(zonedTimeToUtc("2026-03-08", "03:30", "America/New_York")).toBe(
      "2026-03-08T07:30:00.000Z"
    );
  });
});

describe("buildTaskFromToolInput", () => {
  test("all-day items use the end of the UTC day like the Add Task form", () => {
    const { fields } = buildTaskFromToolInput({ title: "Read Chapter 5", date: "2026-12-18" }, LA);
    expect(fields).toMatchObject({
      title: "Read Chapter 5",
      due_date: "2026-12-18T23:59:59Z",
      has_due_time: false,
      start_time: null,
      priority: "medium",
    });
  });

  test("a start time with no end defaults to the effort, else one hour", () => {
    const oneHour = buildTaskFromToolInput(
      { title: "  Study   Session ", date: "2026-12-18", start_time: "15:00" },
      LA
    ).fields;
    expect(oneHour.title).toBe("Study Session");
    expect(oneHour.start_time).toBe("2026-12-18T23:00:00.000Z");
    expect(oneHour.due_date).toBe("2026-12-19T00:00:00.000Z");

    const ninety = buildTaskFromToolInput(
      { title: "Lab", date: "2026-12-18", start_time: "15:00", estimated_effort_minutes: 90 },
      LA
    ).fields;
    expect(ninety.due_date).toBe("2026-12-19T00:30:00.000Z");
  });

  test.each([
    [{ title: "", date: "2026-12-18" }, /title/],
    [{ title: "x", date: "2026-02-30" }, /real day/],
    [{ title: "x", date: "12/18/2026" }, /YYYY-MM-DD/],
    [{ title: "x", date: "2026-12-18", start_time: "25:00" }, /HH:MM/],
    [{ title: "x", date: "2026-12-18", start_time: "15:00", end_time: "14:00" }, /later/],
    [{ title: "x", date: "2026-12-18", priority: "urgent" }, /priority/],
    [{ title: "x", date: "2026-12-18", estimated_effort_minutes: -5 }, /positive/],
  ])("rejects %j", (input, message) => {
    expect(buildTaskFromToolInput(input, LA).error).toMatch(message);
  });
});

describe("makeAddTask", () => {
  beforeEach(() => mockInsert.mockReset());

  test("saves the task for the signed-in user and records it", async () => {
    const created = [];
    const addTask = makeAddTask({ userId: "user-1", timeZone: LA, created });

    const result = await addTask({ title: "Gym", date: "2026-12-18", start_time: "07:00", end_time: "08:00" });

    expect(result.ok).toBe(true);
    expect(mockInsert).toHaveBeenCalledWith([
      expect.objectContaining({ title: "Gym", user_id: "user-1", has_due_time: true }),
    ]);
    expect(created).toHaveLength(1);
  });

  test("does not save invalid input", async () => {
    const created = [];
    const result = await makeAddTask({ userId: "user-1", timeZone: LA, created })({
      title: "Gym",
      date: "tomorrow",
    });

    expect(result.ok).toBe(false);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(created).toHaveLength(0);
  });
});

describe("askAI with add_task", () => {
  beforeEach(() => mockCreate.mockReset());

  test("runs the tool, sends the result back and returns Claude's confirmation", async () => {
    mockCreate
      .mockResolvedValueOnce({
        stop_reason: "tool_use",
        content: [
          { type: "tool_use", id: "tu_1", name: "add_task", input: { title: "Gym", date: "2026-12-18" } },
        ],
        usage: {},
      })
      .mockResolvedValueOnce({
        stop_reason: "end_turn",
        content: [{ type: "text", text: "Added Gym on Friday, December 18." }],
        usage: {},
      });

    const addTask = jest.fn().mockResolvedValue({ ok: true, task: { title: "Gym" } });

    const reply = await askAI("add gym friday", [], 60, "text", { timeZone: LA, addTask });

    expect(reply).toBe("Added Gym on Friday, December 18.");
    expect(addTask).toHaveBeenCalledWith({ title: "Gym", date: "2026-12-18" });
    expect(mockCreate).toHaveBeenCalledTimes(2);

    const first = mockCreate.mock.calls[0][0];
    expect(first.tools[0].name).toBe("add_task");
    expect(first.system).toContain("(America/Los_Angeles)");

    const toolResult = mockCreate.mock.calls[1][0].messages.at(-1).content[0];
    expect(toolResult).toMatchObject({ type: "tool_result", tool_use_id: "tu_1" });
  });

  test("schedule mode never offers the tool", async () => {
    mockCreate.mockResolvedValueOnce({
      stop_reason: "end_turn",
      content: [{ type: "text", text: '{"message":"ok","schedule":[]}' }],
      usage: {},
    });

    await askAI("plan", [], 60, "schedule", { timeZone: LA, addTask: jest.fn() });

    expect(mockCreate.mock.calls[0][0].tools).toBeUndefined();
  });
});

describe("task types", () => {
  test("defaults to assignment and accepts known types", () => {
    expect(buildTaskFromToolInput({ title: "Essay", date: "2026-12-18" }, LA).fields.task_type).toBe("assignment");
    expect(buildTaskFromToolInput({ title: "Final", date: "2026-12-18", task_type: "exam" }, LA).fields.task_type).toBe("exam");
    expect(buildTaskFromToolInput({ title: "x", date: "2026-12-18", task_type: "party" }, LA).error).toMatch(/task_type/);
  });
});
