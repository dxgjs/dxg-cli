// Diff display
// Shows colored unified diff between existing and template content

import { diffLines } from "diff";
import pc from "picocolors";
import { terminal } from "../terminal";

export function showDiff(existing: string, template: string): void {
  terminal.section("Differences");

  const changes = diffLines(existing, template);

  for (const change of changes) {
    const lines = change.value.split("\n").filter((l) => l.trim().length > 0);

    for (const line of lines) {
      if (change.added) {
        terminal.raw(pc.green(`  + ${line}`));
      } else if (change.removed) {
        terminal.raw(pc.red(`  - ${line}`));
      }
    }
  }

  terminal.blank();
}
