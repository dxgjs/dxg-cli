import pc from "picocolors";
import { formatTerminalError, type TerminalErrorDetails } from "./errors";
import { formatTerminalMessage, indent } from "./formatter";
import { createTerminalSpinner, type TerminalSpinner } from "./spinner";
import { terminalSymbols } from "./symbols";
import { canAnimate } from "../runtime/capabilities";

export interface TerminalOptions {
  silent?: boolean;
  verbose?: boolean;
  debug?: boolean;
}

export interface TerminalWriter {
  stdout: (message: string) => void;
  stderr: (message: string) => void;
}

export class Terminal {
  private readonly writer: TerminalWriter;
  private options: Required<TerminalOptions> = {
    silent: false,
    verbose: false,
    debug: false,
  };

  constructor(writer?: Partial<TerminalWriter>) {
    this.writer = {
      stdout: writer?.stdout ?? ((message) => console.log(message)),
      stderr: writer?.stderr ?? ((message) => console.error(message)),
    };
  }

  configure(options: TerminalOptions): void {
    this.options = {
      silent: options.silent ?? this.options.silent,
      verbose: options.verbose ?? this.options.verbose,
      debug: options.debug ?? this.options.debug,
    };
  }

  /**
   * Run `fn` with a scoped configuration, restoring the previous settings
   * afterwards — even if `fn` throws (a declined prompt, a cancellation,
   * a crashed step). This is the exception-safe replacement for the
   * configure()/…/configure() dance: no caller has to remember to undo
   * its own override on every early-return or error path.
   */
  async withConfiguration<T>(
    options: TerminalOptions,
    fn: () => T | Promise<T>,
  ): Promise<T> {
    const previous = { ...this.options };
    this.configure(options);
    try {
      return await fn();
    } finally {
      this.options = previous;
    }
  }

  reset(): void {
    this.options = { silent: false, verbose: false, debug: false };
  }

  isVerbose(): boolean {
    return this.options.verbose;
  }

  isDebug(): boolean {
    return this.options.debug;
  }

  success(message: string): void {
    this.write(
      pc.green(`${terminalSymbols.success} ${formatTerminalMessage(message)}`),
    );
  }

  info(message: string): void {
    this.write(
      pc.cyan(`${terminalSymbols.info} ${formatTerminalMessage(message)}`),
    );
  }

  warning(message: string): void {
    this.write(
      pc.yellow(`${terminalSymbols.warning} ${formatTerminalMessage(message)}`),
    );
  }

  error(error: unknown, details?: Partial<TerminalErrorDetails>): void {
    // Note: we do NOT return early when silent; errors should still go to stderr
    const formatted = formatTerminalError(error, details);

    const heading = formatted.code
      ? `${formatted.title} [${formatted.code}]`
      : formatted.title;
    this.writer.stderr(pc.red(`${terminalSymbols.error} ${heading}`));
    this.writer.stderr("");
    this.writer.stderr(pc.bold("Reason:"));
    this.writer.stderr(indent(formatted.reason));

    if (formatted.fixes.length > 0) {
      this.writer.stderr("");
      this.writer.stderr(pc.bold("Fix:"));
      for (const fix of formatted.fixes) this.writer.stderr(indent(fix));
    }

    if (this.options.debug && formatted.debug) {
      this.writer.stderr("");
      this.writer.stderr(pc.dim("Debug:"));
      this.writer.stderr(formatTerminalMessage(formatted.debug));
    }
  }

  debug(message: string, value?: unknown): void {
    if (!this.options.debug || this.options.silent) return;
    this.writer.stdout(pc.dim(`  ${formatTerminalMessage(message)}`));
    if (value !== undefined) this.writer.stdout(formatTerminalMessage(value));
  }

  verbose(message: string): void {
    if (!(this.options.verbose || this.options.debug) || this.options.silent) return;
    this.writer.stdout(pc.dim(`  ${formatTerminalMessage(message)}`));
  }

  task(message: string): void {
    this.info(message);
  }

  spinner(message: string, enabled = true): TerminalSpinner {
    // Animated output is only useful on a real terminal. This keeps pipes and
    // CI logs deterministic, as recommended by clig.dev.
    return createTerminalSpinner(
      message,
      enabled && canAnimate(this.options.silent),
    );
  }

  section(title: string): void {
    this.info(title);
  }

  list(items: string[], level = 1): void {
    for (const item of items) this.write(`${"  ".repeat(level)}• ${item}`);
  }

  /** Controlled escape hatch for registered renderers such as unified diff. */
  raw(message: string): void {
    this.write(message);
  }

  blank(): void {
    this.write("");
  }

  private write(message: string): void {
    if (!this.options.silent) this.writer.stdout(message);
  }
}