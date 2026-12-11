-- What kind of item a task is. Assignments (something you turn in) show on the
-- To-Do list; exams, projects, study sessions and events live on the calendar.
-- Existing rows become assignments. Safe to run more than once.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS task_type text NOT NULL DEFAULT 'assignment';

ALTER TABLE public.tasks
  DROP CONSTRAINT IF EXISTS tasks_task_type_check;

ALTER TABLE public.tasks
  ADD CONSTRAINT tasks_task_type_check
  CHECK (task_type IN ('assignment', 'exam', 'project', 'study', 'event'));

-- let the API see the new column right away
NOTIFY pgrst, 'reload schema';
