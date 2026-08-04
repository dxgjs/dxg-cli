// Plan builder types
// Transforms a user intent into an executable pipeline

import type { PipelineStep } from "../pipeline/types";

/** User-facing intents that DXG can resolve */
export type DxgIntent = "add-tailwind" | "add-database" | "add-auth" | "add-ui";

/** A plan is a resolved intent — all dependencies ordered, ready to execute */
export interface ProjectPlan {
  /** Pipeline name */
  name: string;
  /** The intent this plan fulfills */
  intent: DxgIntent;
  /** Ordered steps to execute */
  steps: PipelineStep[];
}
