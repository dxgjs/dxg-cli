import { describe, expect, it } from "vitest";
import { redact, redactSecrets, stripAbsolutePaths } from "./redact";

describe("redactSecrets", () => {
  it("masks the password in a connection string", () => {
    expect(
      redactSecrets("postgresql://admin:s3cr3t@db.example.com:5432/app"),
    ).toBe("postgresql://admin:***@db.example.com:5432/app");
  });

  it("masks the value of a sensitive key assignment", () => {
    expect(redactSecrets('BETTER_AUTH_SECRET="abc123xyz"')).toBe(
      'BETTER_AUTH_SECRET="***"',
    );
    expect(redactSecrets("API_KEY=live_pk_1234567890")).toBe("API_KEY=***");
    expect(redactSecrets("GITHUB_TOKEN: ghp_abcdef")).toBe("GITHUB_TOKEN: ***");
  });

  it("masks bearer tokens", () => {
    expect(redactSecrets("Authorization: Bearer ey.JhbGc.iOiJ")).toBe(
      "Authorization: Bearer ***",
    );
  });

  it("leaves non-sensitive text untouched", () => {
    expect(redactSecrets("DATABASE_URL is missing")).toBe(
      "DATABASE_URL is missing",
    );
    expect(redactSecrets("Installed 3 packages")).toBe("Installed 3 packages");
  });

  it("does not mangle instructional placeholders without real values", () => {
    // A placeholder like USER:PASSWORD@ is still redacted (structure-based),
    // which is acceptable — but a plain sentence must survive intact.
    expect(redactSecrets("Set your token in .env")).toBe(
      "Set your token in .env",
    );
  });
});

describe("stripAbsolutePaths", () => {
  it("replaces the working directory with a dot", () => {
    const cwd = "C:\\project";
    expect(
      stripAbsolutePaths("Failed to write C:\\project\\src\\index.ts", cwd, ""),
    ).toBe("Failed to write .\\src\\index.ts");
  });

  it("replaces the home directory with a tilde", () => {
    const home = "/home/dev";
    expect(
      stripAbsolutePaths("cache at /home/dev/.npm/_cacache", "", home),
    ).toBe("cache at ~/.npm/_cacache");
  });

  it("handles both path separators for the same root", () => {
    const cwd = "C:\\a\\b";
    expect(stripAbsolutePaths("at C:/a/b/x.ts and C:\\a\\b\\y.ts", cwd, "")).toBe(
      "at ./x.ts and .\\y.ts",
    );
  });

  it("leaves paths outside the known roots untouched", () => {
    expect(stripAbsolutePaths("see /etc/hosts", "/home/dev", "/home/dev")).toBe(
      "see /etc/hosts",
    );
  });
});

describe("redact", () => {
  it("applies secret masking then path stripping", () => {
    const cwd = "/work/app";
    expect(
      redact(
        "Command failed at /work/app/prisma with DATABASE_PASSWORD=hunter2",
        cwd,
        "",
      ),
    ).toBe("Command failed at ./prisma with DATABASE_PASSWORD=***");
  });
});
