import { createChatGraph } from "./agent/graph.js";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { duckdbService } from "./connectors/duckdb.js";
import { connectMongo, disconnectMongo } from "./db/mongoose.js";

async function bootstrap() {
  const { mongoClient } = await connectMongo();
  console.log("[mongo] Connected to MongoDB");

  await duckdbService.init();
  console.log("[duckdb] In-memory DuckDB ready");

  const graph = await createChatGraph(mongoClient);
  console.log("[langgraph] Agent graph compiled with MongoDBSaver");

  const app = createApp(graph);

  const server = app.listen(env.PORT, () => {
    console.log(`[server] Listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    console.log("[server] Shutting down...");
    server.close();
    await duckdbService.close();
    await disconnectMongo();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

bootstrap().catch((err) => {
  console.error("[fatal] Failed to start server:", err);
  process.exit(1);
});
