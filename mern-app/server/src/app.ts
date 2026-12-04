import fs from "node:fs";
import path from "node:path";
import cors from "cors";
import express, { type Express } from "express";
import { ROOT_DIR, env } from "./config/env.js";
import { apiRateLimiter } from "./middleware/rateLimit.js";
import { catalogRouter } from "./routes/catalog.js";
import { type CompiledChatGraph, createChatRouter } from "./routes/chat.js";
import { connectionsRouter } from "./routes/connections.js";
import { dataRouter } from "./routes/data.js";
import { healthRouter } from "./routes/health.js";
import { historyRouter } from "./routes/history.js";
import { keysRouter } from "./routes/keys.js";
import { usageRouter } from "./routes/usage.js";

export function createApp(graph?: CompiledChatGraph): Express {
  const app = express();
  if (process.env.VERCEL || env.isProduction) {
    app.set("trust proxy", 1);
  }
  app.use(express.json({ limit: "2mb" }));
  app.use(
    cors({
      origin: env.corsOrigins.includes("*") ? true : env.corsOrigins,
      credentials: !env.corsOrigins.includes("*"),
    })
  );
  app.use(apiRateLimiter);

  const api = express.Router();
  api.use("/health", healthRouter);
  api.use(keysRouter);
  api.use(dataRouter);
  api.use(connectionsRouter);
  api.use(catalogRouter);
  api.use(historyRouter);
  api.use(usageRouter);
  if (graph) {
    api.use(createChatRouter(graph));
  }

  app.use("/v1/api", api);

  const clientDist = path.join(ROOT_DIR, "client", "dist");
  if (!process.env.VERCEL && env.isProduction && fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  return app;
}
