// Settings > Account: freeze (sign out everywhere until next login) and delete (remove everything).
const supabase = require("../../config/supabase");
const { UserRepository } = require("../config/db");
const { logBackendError } = require("../utils/securityLogger");

// rows that belong to a user, children before parents (schedules point at tasks)
const USER_TABLES = [
  ["schedules", "user_id"],
  ["notifications", "user_id"],
  ["notification_settings", "user_id"],
  ["preferences", "user_id"],
  ["tasks", "user_id"],
  ["profiles", "id"],
];

// a table that was never migrated in this environment has nothing to delete
const isMissingTable = (error) =>
  /does not exist|Could not find the table/i.test(String(error?.message || ""));

async function freezeAccount(req, res) {
  const user = UserRepository.findById(req.user.id);
  if (!user) {
    return res.status(404).json({ error: "User not found." });
  }

  UserRepository.update(user.id, { frozenAt: new Date().toISOString() });
  return res.status(200).json({ frozen: true });
}

async function deleteAccount(req, res) {
  const user = UserRepository.findById(req.user.id);
  const typed = String(req.body?.confirm_email || "").trim().toLowerCase();

  if (!user) {
    return res.status(404).json({ error: "User not found." });
  }

  if (!typed || typed !== user.email.toLowerCase()) {
    return res.status(400).json({ error: "Type your account email to confirm." });
  }

  try {
    for (const [table, column] of USER_TABLES) {
      const { error } = await supabase.from(table).delete().eq(column, user.id);
      if (error && !isMissingTable(error)) throw error;
    }

    const { error: authError } = await supabase.auth.admin.deleteUser(user.id);
    // a local-only account has no Supabase Auth user to remove
    if (authError && !/not found/i.test(String(authError.message || ""))) throw authError;

    UserRepository.remove(user.id);
    return res.status(200).json({ deleted: true });
  } catch (error) {
    logBackendError(req, "account_delete_failed", error);
    return res.status(500).json({ error: "Could not finish deleting the account. Some data may already be removed; try again to finish." });
  }
}

module.exports = { freezeAccount, deleteAccount };
