import { describe, it, expect } from "vitest";
import { stripTypeScript } from "./strip-typescript";

describe("stripTypeScript", () => {
  it("strips a type annotation from a function parameter while preserving JSX", () => {
    const tsx = [
      "export function Form() {",
      "  async function handleSubmit(e: React.FormEvent) {",
      "    e.preventDefault();",
      "  }",
      "  return <form onSubmit={handleSubmit}>hi</form>;",
      "}",
    ].join("\n");

    const out = stripTypeScript(tsx);

    // Type annotation removed
    expect(out).not.toContain("React.FormEvent");
    expect(out).toContain("async function handleSubmit(e)");
    // JSX preserved literally (NOT compiled to createElement/jsx)
    expect(out).toContain("<form onSubmit={handleSubmit}>hi</form>");
    expect(out).not.toContain("createElement");
    expect(out).not.toContain("jsx(");
  });

  it("removes interfaces, type aliases and annotations from plain TS", () => {
    const ts = [
      "interface RoutesConfig {",
      "  public: string[];",
      "}",
      "type RouteType = 'public' | 'protected' | null;",
      "function build(routes: string[]): RoutesConfig {",
      "  const t: RouteType = 'public';",
      "  return { public: routes };",
      "}",
    ].join("\n");

    const out = stripTypeScript(ts);

    expect(out).not.toContain("interface RoutesConfig");
    expect(out).not.toContain("type RouteType");
    expect(out).not.toContain(": RoutesConfig");
    expect(out).not.toContain(": RouteType");
    // Runtime code preserved
    expect(out).toContain("function build(routes)");
    expect(out).toContain("return { public: routes };");
  });

  it("leaves already-valid JavaScript essentially unchanged", () => {
    const js = [
      'import { auth } from "@/lib/auth";',
      'import { toNextJsHandler } from "better-auth/next-js";',
      "",
      "export const { GET, POST } = toNextJsHandler(auth);",
    ].join("\n");

    const out = stripTypeScript(js);

    expect(out).toContain('import { auth } from "@/lib/auth";');
    expect(out).toContain(
      "export const { GET, POST } = toNextJsHandler(auth);",
    );
  });

  it("preserves the 'use client' directive and imports", () => {
    const tsx = [
      '"use client";',
      "",
      'import { useState } from "react";',
      "",
      "export function C() {",
      "  const [v, setV] = useState<string>('');",
      "  return <div>{v}</div>;",
      "}",
    ].join("\n");

    const out = stripTypeScript(tsx);

    expect(out).toContain('"use client";');
    expect(out).toContain('import { useState } from "react";');
    // Generic type argument stripped
    expect(out).toContain("useState('')");
    expect(out).not.toContain("useState<string>");
    expect(out).toContain("<div>{v}</div>");
  });
});
