import ora, { type Ora } from "ora";
import pc from "picocolors";

export interface TerminalSpinner {
  update(message: string): void;
  succeed(message?: string): void;
  fail(message?: string): void;
  stop(): void;
}

export function createTerminalSpinner(
  message: string,
  enabled: boolean,
): TerminalSpinner {
  let currentMessage = message;
  let instance: Ora | undefined;

  if (enabled) {
    instance = ora({ text: message, color: "cyan" }).start();
  }

  return {
    update(nextMessage) {
      currentMessage = nextMessage;
      if (instance) instance.text = nextMessage;
    },
    succeed(finalMessage = currentMessage) {
      instance?.succeed(pc.green(finalMessage));
    },
    fail(finalMessage = currentMessage) {
      instance?.fail(pc.red(finalMessage));
    },
    stop() {
      instance?.stop();
    },
  };
}
