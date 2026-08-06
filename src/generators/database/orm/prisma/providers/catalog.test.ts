import { describe, expect, it } from "vitest";
import { getPrismaProvider, getPrismaProviderDependencies } from "./catalog";

describe("Prisma provider catalog", () => {
  it("keeps provider metadata and dependencies in one contract", () => {
    const provider = getPrismaProvider("sqlite");
    const dependencies = getPrismaProviderDependencies("sqlite");

    expect(provider.provider).toBe("sqlite");
    expect(dependencies.dependencies).toEqual(provider.dependencies);
    expect(dependencies.devDependencies).toEqual(provider.devDependencies);
  });

  it("resolves the planetscale provider with its driver adapter", () => {
    const provider = getPrismaProvider("planetscale");
    const dependencies = getPrismaProviderDependencies("planetscale");

    expect(provider.provider).toBe("planetscale");
    expect(provider.usesDriverAdapter).toBe(true);
    expect(provider.templateName).toBe("planetscale.ts.tpl");
    expect(dependencies.dependencies).toEqual(provider.dependencies);
    expect(dependencies.devDependencies).toEqual(provider.devDependencies);
  });
});
