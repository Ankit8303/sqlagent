import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CompiledChatGraph } from "../routes/chat.js";

vi.mock("../db/models/ApiKey.js", () => ({
  ApiKeyModel: {
    findOne: vi.fn(({ keyHash }: { keyHash: string }) => ({
      select: () => ({
        lean: async () =>
          keyHash ? { _id: { toString: () => "key-123" } } : null,
      }),
    })),
    create: vi.fn(async (data: Record<string, unknown>) => ({
      _id: { toString: () => "key-new" },
      ...data,
      createdAt: new Date("2026-01-01T00:00:00Z"),
    })),
    find: vi.fn(() => ({
      sort: () => ({
        lean: async () => [],
      }),
    })),
    findByIdAndUpdate: vi.fn(() => ({
      lean: async () => null,
    })),
  },
}));

import { createApp } from "../app.js";
import { duckdbService } from "../connectors/duckdb.js";

const mockGraph = {
  stream: vi.fn(async function* () {
    yield ["custom", { "block-start": "text" }];
    yield ["custom", { text: "Hello from mock agent" }];
    yield ["custom", { "block-end": "text" }];
  }),
} as unknown as CompiledChatGraph;

describe("Express API endpoints", () => {
  const app = createApp(mockGraph);

  beforeAll(async () => {
    await duckdbService.init();
  });

  afterAll(async () => {
    await duckdbService.clearAllTables();
    await duckdbService.close();
  });

  it("returns 503 on /v1/api/health when MongoDB is not connected", async () => {
    const res = await request(app).get("/v1/api/health");
    expect(res.status).toBe(503);
    expect(res.body.mongodb).toBe("disconnected");
  });

  it("rejects unauthenticated requests to protected endpoints", async () => {
    const tablesRes = await request(app).get("/v1/api/data/tables");
    expect(tablesRes.status).toBe(401);

    const streamRes = await request(app)
      .post("/v1/api/stream/u1/t1")
      .send({ content: "hi", tables_schema_xml: "<tables_schema/>" });
    expect(streamRes.status).toBe(401);
  });

  it("creates an API key via POST /v1/api/keys", async () => {
    const res = await request(app)
      .post("/v1/api/keys")
      .send({ name: "test-key" });
    expect(res.status).toBe(201);
    expect(res.body.key).toMatch(/^sk-/);
    expect(res.body.name).toBe("test-key");
  });

  it("uploads a CSV, lists tables, validates table name on drop, and drops it", async () => {
    const csvBuffer = Buffer.from("id,city\n1,Delhi\n2,Tokyo\n", "utf8");
    const uploadRes = await request(app)
      .post("/v1/api/data/upload")
      .set("X-API-Key", "sk-test-valid")
      .attach("files", csvBuffer, "cities.csv");

    expect(uploadRes.status).toBe(200);
    expect(uploadRes.body.status).toBe("success");
    expect(uploadRes.body.tables_schema_xml).toContain("cities");

    const listRes = await request(app)
      .get("/v1/api/data/tables")
      .set("X-API-Key", "sk-test-valid");
    expect(listRes.status).toBe(200);
    expect(listRes.body.total_tables).toBeGreaterThanOrEqual(1);

    const badDrop = await request(app)
      .delete("/v1/api/data/tables/bad-name!")
      .set("X-API-Key", "sk-test-valid");
    expect(badDrop.status).toBe(400);

    const tableName = listRes.body.tables[0].name as string;
    const dropRes = await request(app)
      .delete(`/v1/api/data/tables/${tableName}`)
      .set("X-API-Key", "sk-test-valid");
    expect(dropRes.status).toBe(200);
  });

  it("validates userId != threadId and streams SSE on /v1/api/stream", async () => {
    const badRes = await request(app)
      .post("/v1/api/stream/same/same")
      .set("X-API-Key", "sk-test-valid")
      .send({ content: "hi", tables_schema_xml: "<tables_schema/>" });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post("/v1/api/stream/user-1/thread-1")
      .set("X-API-Key", "sk-test-valid")
      .send({ content: "hi", tables_schema_xml: "<tables_schema/>" });
    expect(okRes.status).toBe(200);
    expect(okRes.text).toContain("event: text");
    expect(okRes.text).toContain("Hello from mock agent");
    expect(okRes.text).toContain("event: complete");
  });
});
