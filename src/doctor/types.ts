// Doctor check types

import type { ProjectContext } from "../core/context/types";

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
