/** Parse DEG_DEBUG consistently for the CLI and programmatic pipeline. */
export function isDebugEnabled(value = process.env.DEG_DEBUG): boolean {
  if (value === undefined) return false;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}
