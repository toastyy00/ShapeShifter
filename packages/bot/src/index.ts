import { config } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { App } from "./app.js";

config({
  path: resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", ".env"),
});

const app = new App();

app.start().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});

function shutdown(): void {
  app.monitor.stop();
  app.api.stop();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
