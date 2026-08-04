// Better Auth shadcn/ui component requirements
// Defines which shadcn/ui components are needed for each Better Auth form.

/**
 * Map of Better Auth component requirements to shadcn/ui components.
 */
export const BETTER_AUTH_SHADCN_REQUIREMENTS: Record<string, string[]> = {
  "sign-in-form": ["button", "input", "label", "card", "alert", "separator"],
  "sign-up-form": ["button", "input", "label", "card", "alert", "separator"],
};
