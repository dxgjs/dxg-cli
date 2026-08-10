// Doctor check types

import type { ProjectContext } from "../core/context/types";
import type { ProjectAnalysis } from "../core/analyzer/types";

export interface DoctorCheck {
  label: string;
  run(ctx: ProjectContext): Promise<DoctorResult>;
}

export interface DoctorResult {
  ok: boolean;
  items: DoctorItem[];
}

export interface DoctorItem {
  status: "ok" | "warning" | "error";
  message: string;
  action?: string;
}

export interface DoctorOutput {
  analysis: ProjectAnalysis;
  checkResults: { label: string; items: DoctorItem[] }[];
}
