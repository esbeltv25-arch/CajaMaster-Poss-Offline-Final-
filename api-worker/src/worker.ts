// Entry point of the Worker. Only handlers may be exported from here (the runtime treats every
// export as an entrypoint); the logic and the values the tests use live in index.ts.
import { handle, type Env } from "./index";

export { SyncRoom } from "./syncRoom";

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
