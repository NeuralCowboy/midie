declare module "node-cron" {
  export const cron: {
    schedule(expression: string, func: () => void): { stop(): void };
  };
  export function schedule(expression: string, func: () => void): { stop(): void };
}
