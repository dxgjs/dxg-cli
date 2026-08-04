import { describe, expect, it } from "vitest";
import { mergeImports } from "./import-merger";

describe("mergeImports", () => {
  it("unions named imports from the same module, sorted and deduplicated", () => {
    expect(
      mergeImports("import { A, C } from 'x'", "import { B, A } from 'x'"),
    ).toBe("import { A, B, C } from 'x';");
  });

  it("keeps the existing module specifier", () => {
    // Both refer to 'x'; the existing specifier wins.
    expect(mergeImports("import { A } from 'x'", "import { B } from 'x'")).toBe(
      "import { A, B } from 'x';",
    );
  });

  it("preserves a default import alongside merged named imports", () => {
    expect(
      mergeImports("import React from 'react'", "import { useState } from 'react'"),
    ).toBe("import React, { useState } from 'react';");
  });

  it("keeps a lone default import when there are no named imports", () => {
    expect(mergeImports("import x from 'm'", "import y from 'm'")).toBe(
      "import y from 'm';",
    );
  });

  it("stays type-only only when both sides are type-only", () => {
    expect(
      mergeImports("import type { A } from 'x'", "import type { B } from 'x'"),
    ).toBe("import type { A, B } from 'x';");

    // Mixed: one value import means the result is not type-only.
    expect(
      mergeImports("import type { A } from 'x'", "import { B } from 'x'"),
    ).toBe("import { A, B } from 'x';");
  });

  it("does not merge namespace imports — keeps the existing line", () => {
    const existing = "import * as ns from 'x'";
    expect(mergeImports("import { A } from 'x'", existing)).toBe(existing);
  });

  it("returns the existing import unchanged when either side fails to parse", () => {
    const existing = "import { A } from 'x'";
    expect(mergeImports("not an import", existing)).toBe(existing);
  });
});
