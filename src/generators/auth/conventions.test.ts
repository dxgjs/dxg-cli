import { describe, expect, it, vi } from "vitest";
import {
  parseNextMajorVersion,
  resolveProxyFileName,
  resolveProxyFunctionName,
} from "./conventions";

const framework = (version?: string) => ({
  name: "next",
  version,
  configFiles: [],
  srcDir: ".",
  isTypeScript: true,
  router: "app" as const,
});

describe("Better Auth Next.js conventions", () => {
  it("uses middleware before Next.js 16 and proxy from Next.js 16", () => {
    expect(parseNextMajorVersion({ framework: framework("15.4.0") })).toBe(15);
    expect(
      resolveProxyFileName({
        framework: framework("15.4.0"),
        language: "typescript",
      }),
    ).toBe("middleware.ts");
    expect(resolveProxyFunctionName({ framework: framework("16.0.0") })).toBe(
      "proxy",
    );
  });

  it("defaults safely and warns when the Next.js version is unknown", () => {
    const warn = vi.fn();
    expect(
      resolveProxyFileName(
        { framework: framework(), language: "javascript" },
        { warn },
      ),
    ).toBe("proxy.js");
    expect(warn).toHaveBeenCalledOnce();
  });
});
