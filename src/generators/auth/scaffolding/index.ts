// Component scaffolding public API.
//
// A scaffold is data (template(s) + destination + existence check + shadcn
// requirements); scaffoldTask turns any scaffold into a GeneratorTask. Adding a
// component or a folder of components is a registry entry, not a new handler.

export type {
  ComponentScaffold,
  SingleFileScaffold,
  DirectoryScaffold,
} from "./types";
export { BETTER_AUTH_SCAFFOLDS } from "./registry";
export { scaffoldTask } from "./scaffold-handler";
export {
  collectShadcnRequirements,
  collectNpmDependencies,
} from "./requirements";
