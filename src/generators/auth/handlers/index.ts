// Handlers public API
// Each auth artifact is a GeneratorTask factory. BetterAuthGenerator assembles
// them into base (precondition) and flag (primary) lists and drives them with
// runTasks. Shared template rendering lives in ./render.

export { authConfigTask } from "./auth-config-handler";
export { authClientTask } from "./auth-client-handler";
export { apiRouteTask } from "./api-route-handler";
export { envTask } from "./env-handler";
export { formComponentTask, type AuthFormName } from "./form-component-handler";
export { routeProtectionTask } from "./route-protection-handler";
export { renderAuthTemplate, toAuthPaths, type AuthPaths } from "./render";
