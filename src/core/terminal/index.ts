export { Terminal, type TerminalOptions, type TerminalWriter } from "./logger";
export type { TerminalSpinner } from "./spinner";
export type { TerminalErrorDetails } from "./errors";
export { displayPath } from "./formatter";
export { terminalSymbols } from "./symbols";
export { isDebugEnabled } from "./config";

import { Terminal } from "./logger";

/** Single output boundary shared by the CLI, pipelines and generators. */
export const terminal = new Terminal();
