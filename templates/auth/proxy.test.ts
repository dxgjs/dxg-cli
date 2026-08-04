import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const PROXY_TEMPLATE = fs.readFileSync(
  path.join(__dirname, "proxy.ts.tpl"),
  "utf-8",
);

// The template contains {{ proxyFunctionName }} placeholders — we strip them
// for static analysis purposes (checking the safety rules remain present).
const proxyCode = PROXY_TEMPLATE.replace(/\{\{\s*\w+\s*\}\}/g, "safeName");

describe("proxy.ts.tpl — open redirect regression", () => {
  it("accepts only same-site relative paths as callback", () => {
    expect(proxyCode).toContain('callbackUrl.startsWith("/")');
    expect(proxyCode).toContain('!callbackUrl.startsWith("//")');
  });

  it("falls back to / for unsafe callback URLs", () => {
    expect(proxyCode).toContain(': "/"');
  });

  it("encodes the callback before embedding it in the redirect URL", () => {
    expect(proxyCode).toContain("encodeURIComponent(safeCallback)");
  });

  it("removes the unsafe absolute-URL guard that allowed https://evil.com", () => {
    // The old code had: callbackUrl.startsWith("http")
    // That permitted an open redirect. It must not be present anymore.
    expect(proxyCode).not.toContain('startsWith("http")');
  });
});
