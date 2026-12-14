import type { Env as AppEnv } from "../src/env";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("../src/index");
    }
    interface Env extends AppEnv {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      TEST_MIGRATIONS: any;
    }
  }
}
export {};
