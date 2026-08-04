import { describe, it, expect } from "vitest";
import path from "node:path";
import { TemplateEngine } from "./template-engine";
import { getPackageRoot } from "../../utils/package-root";

const TEMPLATES_DIR = path.resolve(getPackageRoot(), "templates");

describe("TemplateEngine.render", () => {
  const engine = new TemplateEngine(TEMPLATES_DIR);

  it("replaces known variables", () => {
    const out = engine.render('import { x } from "{{ libAlias }}/auth";', {
      projectName: "app",
      framework: "next",
      language: "typescript",
      useSrcDir: true,
      libAlias: "@/lib",
    });
    expect(out).toBe('import { x } from "@/lib/auth";');
  });

  it("escapes regex metacharacters in variable keys", () => {
    // A key like "foo.bar" must match the literal placeholder
    // "{{ foo.bar }}" only — never "{{ foodbar }}" etc.
    const out = engine.render("a {{ foo.bar }} b {{ foodbar }}", {
      projectName: "app",
      framework: "next",
      language: "typescript",
      useSrcDir: false,
      "foo.bar": "X",
    });
    expect(out).toBe("a X b {{ foodbar }}");
  });
});

describe("TemplateEngine.loadTemplate", () => {
  const engine = new TemplateEngine(TEMPLATES_DIR);

  it("loads an existing template", async () => {
    const content = await engine.loadTemplate("auth/route.ts.tpl");
    expect(content).toContain("toNextJsHandler");
  });

  it("rejects path traversal outside the templates directory", async () => {
    await expect(engine.loadTemplate("../../package.json")).rejects.toThrow(
      /escapes templates directory/,
    );
    await expect(
      engine.loadTemplate("../../../windows/system32/drivers/etc/hosts"),
    ).rejects.toThrow(/escapes templates directory/);
    await expect(engine.loadTemplate("auth/../../..")).rejects.toThrow(
      /escapes templates directory/,
    );
  });

  it("rejects absolute paths", async () => {
    await expect(
      engine.loadTemplate(path.parse(TEMPLATES_DIR).root),
    ).rejects.toThrow(/escapes templates directory/);
  });

  it("throws for a missing template inside the directory", async () => {
    await expect(
      engine.loadTemplate("auth/does-not-exist.ts.tpl"),
    ).rejects.toThrow(/Template not found/);
  });
});
