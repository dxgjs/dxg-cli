// Handlers public API
// Re-exports all auth feature handlers for use in BetterAuthGenerator and tests

export { AuthHandler, type HandlerContext } from "./base";
export { EnvHandler } from "./env-handler";
export { RouteProtectionHandler } from "./route-protection-handler";
export { AuthConfigHandler, type AuthConfigDeps } from "./auth-config-handler";
export { AuthClientHandler, type AuthClientDeps } from "./auth-client-handler";
export { ApiRouteHandler, type ApiRouteDeps } from "./api-route-handler";
export { FormComponentHandler, type FormDeps } from "./form-component-handler";
