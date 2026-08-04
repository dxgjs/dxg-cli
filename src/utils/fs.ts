export type FsExtraModule = typeof import("fs-extra");

// Process-lifetime cache: the fs-extra module object never changes between
// calls, so re-running the dynamic import (with its promise allocation and
// module-registry lookup) on every one of the dozens of call sites was pure
// overhead. The first call wins and every later call reuses the same object.
let cachedFs: FsExtraModule | null = null;

export async function getFs(): Promise<FsExtraModule> {
  if (cachedFs) return cachedFs;

  const fsModule = await import("fs-extra");
  cachedFs = (fsModule.default ?? fsModule) as FsExtraModule;
  return cachedFs;
}
