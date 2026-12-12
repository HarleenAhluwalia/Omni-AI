const Anthropic = require("@anthropic-ai/sdk");

const CLAUDE_MODEL =
  process.env.CLAUDE_MODEL || "claude-sonnet-5-5";

// schedule mode must come back in exactly this shape, so the API enforces it
const SCHEDULE_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    schedule: {
      type: "array",
      items: {
        type: "object",
        properties: {
          task_id: { type: "string" },
          allocated_minutes: { type: "integer" },
        },
        required: ["task_id", "allocated_minutes"],
        additionalProperties: false,
      },
    },
  },
  required: ["message", "schedule"],
  additionalProperties: false,
};

const SYSTEM_PROMPT = `
You are Omni AI, a student planning assistant.

General rules:
- Use only the information supplied by Omni AI or the user.
- Do not invent task information or student activity.
- Consider deadlines, estimated effort, user priority,
  point value, and available study time.
- Never recommend completed tasks.
- Explain recommendations concisely.
- If a due date is missing, say it is unknown.
- If estimated effort is missing, say it is unknown.
- Do not assume the user has more available study time
  than the application supplies.
- Treat Omni AI's overall priority score as a combined
  ranking signal, not simply an urgency score.
- Do not provide chain-of-thought.

Schedule-generation rules:
- Only schedule the supplied incomplete tasks.
- Use Omni AI's calculated priority score as a
  primary ranking signal.
- Consider deadline urgency, task priority,
  estimated effort, and point value.
- Earlier due dates generally deserve more urgency,
  while other priority factors may affect the order.
- Never schedule a completed task.
- Never allocate more total minutes than are available.
- Never allocate more minutes to a task than its
  estimated effort when that effort is known.
- Allocate positive whole numbers of minutes.
- Use each task no more than once in a schedule.
- You may schedule one task or multiple tasks.
- Do not divide time equally by default.
- Never create a task ID.
- Return concise explanations.
`;

// Claude calls this to put something on the student's calendar. The controller
// validates and saves it; the schema here only shapes what Claude sends.
const ADD_TASK_TOOL = {
  name: "add_task",
  description:
    "Add a task, study session or event to the student's Omni AI calendar. " +
    "Use it only when the student asks to add, schedule, book or put something " +
    "on a day or time. Call it once per item. If the day, or what to add, is " +
    "unclear, ask the student instead of guessing.",
  input_schema: {
    type: "object",
    properties: {
      title: {
        type: "string",
        description:
          "Short, clean title in Title Case with spelling fixed, e.g. " +
          "\"Study for CPSC 481 Midterm\". No dates or times in the title.",
      },
      date: {
        type: "string",
        description:
          "Day in YYYY-MM-DD, resolved from today's date in the student's time zone.",
      },
      start_time: {
        type: "string",
        description: "Start time as 24-hour HH:MM. Omit for an all-day item.",
      },
      end_time: {
        type: "string",
        description:
          "End time as 24-hour HH:MM. Omit if the student gave no end; " +
          "the app then uses the estimated effort, or one hour.",
      },
      description: {
        type: "string",
        description: "Any extra details the student gave, in clean sentences.",
      },
      priority: { type: "string", enum: ["low", "medium", "high"] },
      task_type: {
        type: "string",
        enum: ["assignment", "exam", "project", "study", "event"],
        description:
          "assignment = something the student turns in (homework, essay, lab); " +
          "exam = a test, quiz or final; project = longer project work with nothing " +
          "due that day; study = a study session; event = anything else.",
      },
      estimated_effort_minutes: { type: "integer" },
    },
    required: ["title", "date"],
    additionalProperties: false,
  },
};

const MAX_TOOL_ROUNDS = 5;

// "Thursday, December 3, 2026 at 5:15 PM" in the student's zone
function describeNow(timeZone, now = new Date()) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(now);
}

// A stored time as the student reads it. All-day due dates are a UTC calendar
// day (end of day UTC), so they are shown as that day, never as a clock time.
function describeWhen(iso, timeZone, allDay = false) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return "Unknown";

  const day = { weekday: "long", month: "short", day: "numeric", year: "numeric" };
  if (allDay) {
    return `${new Intl.DateTimeFormat("en-US", { ...day, timeZone: "UTC" }).format(date)} (all day)`;
  }
  return new Intl.DateTimeFormat("en-US", {
    ...day,
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

const timeOnly = (iso, timeZone) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(
    new Date(iso)
  );

// Study blocks already on the student's calendar, in their time zone.
function buildScheduleContext(schedules, timeZone) {
  if (!schedules.length) {
    return "No study blocks are scheduled in the next 14 days.";
  }

  return schedules
    .map(
      (block) =>
        `- ${describeWhen(block.start_time, timeZone)} to ${timeOnly(block.end_time, timeZone)}: ` +
        `${block.task_title || "Study block"}`
    )
    .join("\n");
}

function buildTaskContext(tasks, timeZone = "UTC") {
  if (!tasks.length) {
    return "The user currently has no incomplete tasks.";
  }

  return tasks
    .map((task, index) => {
      return `
Task ${index + 1}
Task ID: ${task.id}
Title: ${task.title}
Due: ${describeWhen(task.due_date, timeZone, task.has_due_time === false)}${
        task.start_time ? `\nStarts: ${describeWhen(task.start_time, timeZone)}` : ""
      }
User Priority: ${task.priority ?? "Unknown"}
Point Value: ${task.point_value ?? "Unknown"}
Estimated Effort: ${
        task.estimated_effort_minutes ?? "Unknown"
      } minutes
Completion Status: ${
        task.completion_status ?? "Unknown"
      }
Omni AI Overall Priority Score: ${
        task.calculated_priority_score ?? "Unknown"
      }

Priority Score Breakdown:
Deadline: ${
        task.priority_breakdown?.deadline ?? "Unknown"
      }
User Priority: ${
        task.priority_breakdown?.userPriority ?? "Unknown"
      }
Point Value: ${
        task.priority_breakdown?.pointValue ?? "Unknown"
      }
Available Time: ${
        task.priority_breakdown?.availableTime ?? "Unknown"
      }
`;
    })
    .join("\n");
}

// options.timeZone: the student's IANA zone (default UTC)
// options.schedules: study blocks on the student's calendar ({ start_time, end_time, task_title })
// options.addTask(input): saves a task and returns a short result for Claude;
//   when given, chat mode can add tasks to the calendar.
async function askAI(
  userMessage,
  tasks,
  availableMinutes,
  responseMode = "text",
  options = {}
) {
  if (!["text", "schedule"].includes(responseMode)) {
    throw new Error("Invalid response mode.");
  }

  const timeZone = options.timeZone || "UTC";
  const taskContext = buildTaskContext(tasks, timeZone);
  const scheduleContext = buildScheduleContext(options.schedules || [], timeZone);

  const formatInstruction =
    responseMode === "schedule"
      ? `
Return valid JSON only, without markdown.

Use exactly this structure:

{
  "message": "A brief explanation of the schedule",
  "schedule": [
    {
      "task_id": "an exact supplied Task ID",
      "allocated_minutes": 30
    }
  ]
}

Rules:
- Use only task IDs provided in the task context.
- allocated_minutes must be a positive whole number.
- Total allocated_minutes must not exceed available time.
- Respect known estimated effort limits.
- Do not include completed tasks.
- Do not repeat a task ID.
- If no task should be scheduled, return an empty array.
`
      : `
Return a concise, helpful natural-language response that is easy to skim.
The chat window renders this small Markdown subset, and nothing else:
- **bold** for task names, dates, times and the key takeaway
- "### " short headings, only when the answer has two or more sections
- "- " bullet points for lists, "1. " for ordered steps or rankings
Start with a one-sentence answer, then the details. Keep paragraphs short.
No tables, links, images, code blocks or nested lists.
Do not include chain-of-thought.
`;

  const canAddTasks =
    responseMode === "text" && typeof options.addTask === "function";

  const calendarInstruction = canAddTasks
    ? `
Adding to the calendar:
- When the student asks to add, schedule or put something on their calendar,
  call add_task once per item, then confirm in one or two sentences what you
  added, with the day and time written out (e.g. "Friday, December 18, 3:00-4:00 PM").
- Resolve words like "today", "tomorrow" or "next Friday" from the current date above.
- Fix spelling and capitalization in titles; keep them short.
- If something with the same title is already due that day, do not add it again; say so.
- If add_task returns an error, tell the student plainly what to change.
- Never say something was added unless add_task succeeded.
`
    : "";


  const client = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
    maxRetries: 1,
    timeout: 60000,
  });

  const isSchedule = responseMode === "schedule";

  const messages = [{ role: "user", content: userMessage }];
  const request = {
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    // chat stays quick; scheduling gets a bit more reasoning
    output_config: isSchedule
      ? {
          effort: "medium",
          format: { type: "json_schema", schema: SCHEDULE_SCHEMA },
        }
      : { effort: "low" },
    // if Sonnet declines, Anthropic retries on its recommended fallback model
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",

    system: `
${SYSTEM_PROMPT}

${formatInstruction}
${calendarInstruction}
Current date and time for the student: ${describeNow(timeZone)} (${timeZone}).
Every date and time below is already in the student's time zone: repeat them as
written, never convert them or show UTC or ISO timestamps. An item marked "(all day)"
has no time; never give it one.
The student's calendar is their tasks plus their scheduled study blocks. When asked
what is on a day, include both.

Current Omni AI Task Information

Available Study Time: ${availableMinutes} minutes

${taskContext}

Scheduled Study Blocks (next 14 days)

${scheduleContext}
`,

    messages,
    ...(canAddTasks ? { tools: [ADD_TASK_TOOL] } : {}),
  };

  let response = await client.beta.messages.create(request);
  console.log("Claude API token usage:", response.usage);

  // Claude may ask to add tasks; run each one and hand the results back.
  for (
    let round = 0;
    canAddTasks && response.stop_reason === "tool_use" && round < MAX_TOOL_ROUNDS;
    round += 1
  ) {
    const toolResults = [];

    for (const block of response.content) {
      if (block.type !== "tool_use") continue;

      let result;
      try {
        result =
          block.name === ADD_TASK_TOOL.name
            ? await options.addTask(block.input)
            : { ok: false, error: `Unknown tool ${block.name}.` };
      } catch {
        result = { ok: false, error: "The task could not be saved." };
      }

      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
        ...(result.ok ? {} : { is_error: true }),
      });
    }

    messages.push({ role: "assistant", content: response.content });
    messages.push({ role: "user", content: toolResults });

    response = await client.beta.messages.create(request);
    console.log("Claude API token usage:", response.usage);
  }

  if (response.stop_reason === "refusal") {
    throw new Error("Claude declined this request.");
  }

  if (response.stop_reason === "max_tokens") {
    throw new Error("Claude's response was cut off before it finished.");
  }

  const content = response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();


  if (typeof content !== "string" || !content.trim()) {
    throw new Error("Claude returned an empty response.");
  }

  if (isSchedule) {
    let parsed;

    try {
      parsed = JSON.parse(content.trim());
    } catch {
      throw new Error(
        "AI returned an invalid JSON schedule."
      );
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      !Array.isArray(parsed.schedule)
    ) {
      throw new Error(
        "AI returned an invalid schedule structure."
      );
    }

    return parsed;
  }

  return content.trim();
}

module.exports = {
  askAI,
  describeWhen,
  buildTaskContext,
  buildScheduleContext,
  ADD_TASK_TOOL,
};
