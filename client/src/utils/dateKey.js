// YYYY-MM-DD for a calendar cell (month is 0-based, like Date)
export const toDateKey = (year, month, day) =>
  `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
