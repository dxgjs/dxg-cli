import { describe, expect, it, afterEach } from "vitest";
import { access } from "node:fs/promises";
import path from "node:path";
import {
  runCli,
  scaffoldNextProject,
  configurePrisma,
  configureShadcn,
  configureTailwindV3,
  configureTailwindV4,
  type RunResult,
} from "./helpers";

function output(r: RunResult): string {
  return `${r.stdout}\n${r.stderr}`;
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

describe("CLI commands on a temp Next.js project", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((fn) => fn()));
  });

  async function project(): Promise<string> {
    const { dir, cleanup } = await scaffoldNextProject();
    cleanups.push(cleanup);
    return dir;
  }

  it("previews init without writing the config file (--dry-run)", async () => {
    const dir = await project();
    const result = await runCli(["init", "--dry-run"], dir);

    expect(result.exitCode).toBe(0);
    expect(output(result)).toMatch(/preview/i);
    expect(await exists(path.join(dir, "dxg.config.ts"))).toBe(false);
  });

  it("initializes the config file (live)", async () => {
    const dir = await project();
    const result = await runCli(["init"], dir);

    expect(result.exitCode).toBe(0);
    expect(await exists(path.join(dir, "dxg.config.ts"))).toBe(true);
  });

  it("runs doctor quietly and succeeds (--silent)", async () => {
    const dir = await project();
    const result = await runCli(["doctor", "--silent"], dir);

    expect(result.exitCode).toBe(0);
  });

  it("runs migrate to completion without hanging on a fresh project", async () => {
    const dir = await project();
    // The built-in migration is "pending" (never recorded) but "not needed"
    // (no Prisma here), so it is skipped without a prompt — the command must
    // still terminate cleanly rather than block waiting on input.
    const result = await runCli(["migrate"], dir);

    expect(result.exitCode).toBe(0);
    expect(output(result)).toMatch(/migration/i);
  });

  it("previews an add without installing anything (--dry-run)", async () => {
    const dir = await project();
    const result = await runCli(["add", "tailwind", "--dry-run"], dir);

    expect(result.exitCode).toBe(0);
    // Dry-run must never touch the network or node_modules.
    expect(await exists(path.join(dir, "node_modules"))).toBe(false);
  });

  it("fails fast under --no-interactive when a decision is required", async () => {
    const dir = await project();
    // add auth needs a database; with no DB and --no-interactive there is
    // no answer to assume, so it must error before any install runs.
    const result = await runCli(["add", "auth", "--no-interactive"], dir);

    expect(result.exitCode).toBe(1);
    expect(output(result)).toMatch(/database/i);
    // The stable, machine-readable code is surfaced for scripts/CI.
    expect(output(result)).toContain("[DEPENDENCY_REQUIRED]");
    // Proof it bailed before the installer: nothing was fetched.
    expect(await exists(path.join(dir, "node_modules"))).toBe(false);
  });

  it("rejects invalid shadcn component names", async () => {
    const dir = await project();
    const result = await runCli(
      ["add", "ui", "--components", "Button!", "--dry-run"],
      dir,
    );

    expect(result.exitCode).toBe(1);
    expect(output(result)).toMatch(/invalid component name/i);
    expect(output(result)).toContain("[INVALID_ARGUMENT]");
  });

  it("emits a single parseable JSON envelope on success (--json)", async () => {
    const dir = await project();
    const result = await runCli(["init", "--json"], dir);

    expect(result.exitCode).toBe(0);
    // stdout must be pure JSON — no spinners, banners, or log lines.
    const parsed = JSON.parse(result.stdout);
    expect(parsed.dxg).toBe(1);
    expect(parsed.command).toBe("init");
    expect(parsed.ok).toBe(true);
    expect(parsed.error).toBeNull();
    expect(Array.isArray(parsed.operations)).toBe(true);
  });

  it("emits a JSON error envelope with the stable code on failure (--json)", async () => {
    const dir = await project();
    const result = await runCli(["add", "auth", "--json"], dir);

    expect(result.exitCode).toBe(1);
    const parsed = JSON.parse(result.stdout);
    expect(parsed.ok).toBe(false);
    expect(parsed.error.code).toBe("DEPENDENCY_REQUIRED");
    expect(parsed.error.kind).toBe("user");
    // --json implies non-interactive, so it bails before any install.
    expect(await exists(path.join(dir, "node_modules"))).toBe(false);
  });

  it("suppresses base skips when --seed runs on a configured database", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--seed", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    const descriptions: string[] = JSON.parse(result.stdout).operations.map(
      (o: { description: string }) => o.description,
    );

    // The out-of-scope base skips (deps, schema, client, scripts already
    // there from `dxg add database`) must NOT appear — that was the
    // "thousand skipped" noise a --seed run used to emit.
    expect(descriptions.some((d) => /already installed/.test(d))).toBe(false);
    expect(descriptions.some((d) => /already configured/.test(d))).toBe(false);
    expect(descriptions.some((d) => /client already exists/.test(d))).toBe(
      false,
    );
    // The seed work the flag asked for IS surfaced.
    expect(descriptions.some((d) => /seed\.ts/.test(d))).toBe(true);
  });

  it("still shows base verification skips for a bare add database (self-heal)", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    const descriptions: string[] = JSON.parse(result.stdout).operations.map(
      (o: { description: string }) => o.description,
    );

    // No sub-flag → the run IS the base, so "already there" skips are the
    // honest self-heal report and must stay visible.
    expect(descriptions.some((d) => /already installed/.test(d))).toBe(true);
    expect(descriptions.some((d) => /client already exists/.test(d))).toBe(
      true,
    );
  });
});

describe("Database generator operation sequences (characterization)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((fn) => fn()));
  });

  async function project(): Promise<string> {
    const { dir, cleanup } = await scaffoldNextProject();
    cleanups.push(cleanup);
    return dir;
  }

  function ops(result: RunResult): Array<[string, string]> {
    const parsed = JSON.parse(result.stdout);
    return parsed.operations.map((o: { type: string; description: string }) => [
      o.type,
      o.description,
    ]);
  }

  it("fresh: unconfigured project emits 7 installs + create client + modify scripts", async () => {
    const dir = await project();
    const result = await runCli(
      ["add", "database", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["install", "Would install @prisma/client"],
      ["install", "Would install @prisma/adapter-pg"],
      ["install", "Would install pg"],
      ["install", "Would install dotenv"],
      ["install", "Would install prisma (dev)"],
      ["install", "Would install @types/node (dev)"],
      ["install", "Would install @types/pg (dev)"],
      ["create", "Would create lib\\prisma.ts"],
      ["modify", "Would add Prisma scripts to package.json"],
    ]);
  });

  it("fresh+seed: adds tsx install + seed file + seed config on top of fresh", async () => {
    const dir = await project();
    const result = await runCli(
      ["add", "database", "--seed", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["install", "Would install @prisma/client"],
      ["install", "Would install @prisma/adapter-pg"],
      ["install", "Would install pg"],
      ["install", "Would install dotenv"],
      ["install", "Would install prisma (dev)"],
      ["install", "Would install @types/node (dev)"],
      ["install", "Would install @types/pg (dev)"],
      ["install", "Would install tsx (dev)"],
      ["create", "Would create lib\\prisma.ts"],
      ["create", "Would create prisma\\seed.ts"],
      ["modify", "Would add Prisma scripts to package.json"],
    ]);
  });

  it("repair: configured project emits only verification skips (7 deps + schema + client + scripts)", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "@prisma/client already installed"],
      ["skip", "@prisma/adapter-pg already installed"],
      ["skip", "pg already installed"],
      ["skip", "dotenv already installed"],
      ["skip", "prisma (dev) already installed"],
      ["skip", "@types/node (dev) already installed"],
      ["skip", "@types/pg (dev) already installed"],
      ["skip", "prisma/schema.prisma already configured"],
      ["skip", "Prisma client already exists"],
      ["skip", "Prisma scripts already configured"],
    ]);
  });

  it("repair+seed: suppresses base skips (out-of-scope), shows only tsx + seed work", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--seed", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    // The 7 dep skips, schema skip, client skip, and scripts skip are all
    // out-of-scope (done by the parent `add database`) and filtered from JSON.
    expect(ops(result)).toEqual([
      ["install", "Would install tsx (dev)"],
      ["create", "Would create prisma\\seed.ts"],
    ]);
  });

  it("force: configured project regenerates client, skips validate + scripts", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--force", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "@prisma/client already installed"],
      ["skip", "@prisma/adapter-pg already installed"],
      ["skip", "pg already installed"],
      ["skip", "dotenv already installed"],
      ["skip", "prisma (dev) already installed"],
      ["skip", "@types/node (dev) already installed"],
      ["skip", "@types/pg (dev) already installed"],
      ["create", "Would create lib\\prisma.ts"],
      ["skip", "Prisma scripts already configured"],
    ]);
  });

  it("force+seed: force fresh + tsx + seed file, skips scripts", async () => {
    const dir = await project();
    await configurePrisma(dir);

    const result = await runCli(
      ["add", "database", "--force", "--seed", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "@prisma/client already installed"],
      ["skip", "@prisma/adapter-pg already installed"],
      ["skip", "pg already installed"],
      ["skip", "dotenv already installed"],
      ["skip", "prisma (dev) already installed"],
      ["skip", "@types/node (dev) already installed"],
      ["skip", "@types/pg (dev) already installed"],
      ["install", "Would install tsx (dev)"],
      ["create", "Would create lib\\prisma.ts"],
      ["create", "Would create prisma\\seed.ts"],
      ["skip", "Prisma scripts already configured"],
    ]);
  });
});

describe("Tailwind generator operation sequences (characterization)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((fn) => fn()));
  });

  async function project(): Promise<string> {
    const { dir, cleanup } = await scaffoldNextProject();
    cleanups.push(cleanup);
    return dir;
  }

  function ops(result: RunResult): Array<[string, string]> {
    const parsed = JSON.parse(result.stdout);
    return parsed.operations.map((o: { type: string; description: string }) => [
      o.type,
      o.description,
    ]);
  }

  it("v4-fresh: unconfigured project installs deps + creates postcss config + globals.css", async () => {
    const dir = await project();
    const result = await runCli(["add", "tailwind", "-v", "v4", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["install", "Would install tw-animate-css"],
      ["install", "Would install tailwindcss (dev)"],
      ["install", "Would install @tailwindcss/postcss (dev)"],
      ["create", "Would create postcss.config.mjs"],
      ["create", "Would create app\\globals.css"],
    ]);
  });

  it("v4-repair: configured v4 project emits only verification skips", async () => {
    const dir = await project();
    await configureTailwindV4(dir);

    const result = await runCli(["add", "tailwind", "-v", "v4", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "tailwindcss (dev) already installed"],
      ["skip", "@tailwindcss/postcss (dev) already installed"],
      ["skip", "tw-animate-css already installed"],
    ]);
  });

  it("v3-fresh: unconfigured project installs v3 deps (no postcss create, tailwindcss init runs live)", async () => {
    const dir = await project();
    const result = await runCli(["add", "tailwind", "-v", "v3", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["install", "Would install tailwindcss-animate"],
      ["install", "Would install tailwindcss (dev)"],
      ["install", "Would install postcss (dev)"],
      ["install", "Would install autoprefixer (dev)"],
    ]);
  });

  it("v3-repair: configured v3 project emits only verification skips", async () => {
    const dir = await project();
    await configureTailwindV3(dir);

    const result = await runCli(["add", "tailwind", "-v", "v3", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "tailwindcss (dev) already installed"],
      ["skip", "postcss (dev) already installed"],
      ["skip", "autoprefixer (dev) already installed"],
      ["skip", "tailwindcss-animate already installed"],
    ]);
  });

  it("mismatch: requesting v4 when v3 is installed emits mismatch skip + v3 repair", async () => {
    const dir = await project();
    await configureTailwindV3(dir);

    const result = await runCli(["add", "tailwind", "-v", "v4", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "Skipped Tailwind CSS v4 (migration from V3 is not supported)"],
      ["skip", "tailwindcss (dev) already installed"],
      ["skip", "postcss (dev) already installed"],
      ["skip", "autoprefixer (dev) already installed"],
      ["skip", "tailwindcss-animate already installed"],
    ]);
  });
});

describe("UI generator operation sequences (characterization)", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    await Promise.all(cleanups.splice(0).map((fn) => fn()));
  });

  async function project(): Promise<string> {
    const { dir, cleanup } = await scaffoldNextProject();
    cleanups.push(cleanup);
    return dir;
  }

  function ops(result: RunResult): Array<[string, string]> {
    const parsed = JSON.parse(result.stdout);
    return parsed.operations.map((o: { type: string; description: string }) => [
      o.type,
      o.description,
    ]);
  }

  // `add ui` resolves Tailwind as a dependency first, so every sequence below
  // is prefixed by that dependency step's output. The prefix is constant and
  // owned by the tailwind path — these goldens pin the shadcn/ui generator's
  // own ops (init / skip / regenerate / component installs) that follow it.
  it("fresh: unconfigured project would run shadcn init", async () => {
    const dir = await project();
    const result = await runCli(["add", "ui", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "Set up Tailwind CSS (--force not passed)"],
      ["create", "Would run: shadcn@latest init -d"],
    ]);
  });

  it("repair: initialized project (no --force) emits the self-heal skip", async () => {
    const dir = await project();
    await configureShadcn(dir);

    const result = await runCli(["add", "ui", "--dry-run", "--json"], dir);
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "Set up Tailwind CSS (--force not passed)"],
      ["skip", "shadcn/ui already exists"],
    ]);
  });

  it("force: initialized project (--force) would regenerate the config", async () => {
    const dir = await project();
    await configureShadcn(dir);

    const result = await runCli(
      ["add", "ui", "--force", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["install", "Would install tw-animate-css"],
      ["install", "Would install tailwindcss (dev)"],
      ["install", "Would install @tailwindcss/postcss (dev)"],
      ["create", "Would create postcss.config.mjs"],
      ["create", "Would create app\\globals.css"],
      ["regenerate", "Would regenerate shadcn/ui configuration"],
    ]);
  });

  it("components: initialized project would install the requested component after init skip", async () => {
    const dir = await project();
    await configureShadcn(dir);

    const result = await runCli(
      ["add", "ui", "--components", "button", "--dry-run", "--json"],
      dir,
    );
    expect(result.exitCode).toBe(0);

    expect(ops(result)).toEqual([
      ["skip", "Set up Tailwind CSS (--force not passed)"],
      ["skip", "shadcn/ui already exists"],
      ["skip", "Would install button (shadcn/ui)"],
    ]);
  });
});

describe("CLI preconditions", () => {
  it("fails cleanly outside a supported framework", async () => {
    // os.tmpdir() itself has no package.json / next config — not a project.
    const os = await import("node:os");
    const result = await runCli(["add", "auth"], os.tmpdir());

    expect(result.exitCode).not.toBe(0);
    expect(output(result)).toMatch(/framework/i);
    expect(output(result)).toContain("[FRAMEWORK_NOT_DETECTED]");
  });
});
