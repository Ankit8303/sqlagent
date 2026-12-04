import type { Express, Request, Response } from "express";
import { createChatGraph } from "./agent/graph.js";
import { createApp } from "./app.js";
import { duckdbService } from "./connectors/duckdb.js";
import { connectMongo } from "./db/mongoose.js";

const globalForApp = globalThis as unknown as {
  __textToSqlAppPromise?: Promise<Express>;
};

async function getApp(): Promise<Express> {
  if (!globalForApp.__textToSqlAppPromise) {
    globalForApp.__textToSqlAppPromise = (async () => {
      const { mongoClient } = await connectMongo();
      await duckdbService.init();
      const graph = await createChatGraph(mongoClient);
      return createApp(graph);
    })().catch((err) => {
      globalForApp.__textToSqlAppPromise = undefined;
      throw err;
    });
  }
  return globalForApp.__textToSqlAppPromise;
}

function normalizeRewrittenUrl(req: Request): void {
  const parsed = new URL(req.url || "/", "http://localhost");
  const rewrittenPath = parsed.searchParams.get("__path");
  if (rewrittenPath !== null) {
    parsed.searchParams.delete("__path");
    const qs = parsed.searchParams.toString();
    const trimmed = rewrittenPath.replace(/^\/+/, "");
    req.url = `/v1/api/${trimmed}${qs ? `?${qs}` : ""}`;
  }
}

export default async function handler(
  req: Request,
  res: Response
): Promise<void> {
  normalizeRewrittenUrl(req);
  const app = await getApp();
  app(req, res);
}
