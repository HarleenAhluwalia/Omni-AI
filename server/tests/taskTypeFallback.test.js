// Until migration 006 runs there is no task_type column; saving must still work.
jest.mock("../config/supabase", () => ({}));
const { withTaskTypeFallback } = require("../controllers/taskController");

test("retries without task_type when the column is missing", async () => {
  const save = jest
    .fn()
    .mockResolvedValueOnce({ data: null, error: { message: "Could not find the 'task_type' column of 'tasks'" } })
    .mockResolvedValueOnce({ data: { id: 1 }, error: null });

  const result = await withTaskTypeFallback({ title: "A", task_type: "exam" }, save);

  expect(result.data).toEqual({ id: 1 });
  expect(save).toHaveBeenLastCalledWith({ title: "A" });
});

test("does not retry for other errors", async () => {
  const save = jest.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
  await withTaskTypeFallback({ title: "A", task_type: "exam" }, save);
  expect(save).toHaveBeenCalledTimes(1);
});
