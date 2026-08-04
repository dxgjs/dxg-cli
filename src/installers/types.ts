// Dependency installer type definitions
// Provides package manager-agnostic dependency installation

/**
 * A dependency to install
 */
export interface Dependency {
  /** Package name */
  name: string;
  /** Version constraint (defaults to 'latest') */
  version?: string;
  /** Whether to install as a devDependency */
  dev?: boolean;
  /** Tag to install (e.g., 'next', 'beta') */
  tag?: string;
}

/**
 * Result of a dependency installation operation
 */
export interface InstallResult {
  /** Successfully installed packages */
  installed: Dependency[];
  /** Packages that were already installed */
  skipped: Dependency[];
  /** Packages that failed to install */
  failed: { dependency: Dependency; error: string }[];
}
