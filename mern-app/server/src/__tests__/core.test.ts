import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { renderSystemPrompt } from "../agent/prompts.js";
import { validateReadOnlySql } from "../agent/tools.js";
import { tablesToXml } from "../connectors/base.js";
import { duckdbService } from "../connectors/duckdb.js";
import { SQLiteConnector } from "../connectors/sqlite.js";
import {
  normalizeConnectionConfig,
  parseSchemaList,
  shouldUseSsl,
} from "../connectors/uriParser.js";
import { decryptValue, encryptValue } from "../crypto/aes.js";

describe("validateReadOnlySql across dialects", () => {
  it("allows valid SELECT and CTE queries across Postgres, MySQL, SQLite, and MSSQL", () => {
    expect(
      validateReadOnlySql("SELECT id, name FROM users LIMIT 10", "postgresql")
    ).toBe(true);
    expect(
      validateReadOnlySql("SELECT `id`, `name` FROM `users` LIMIT 10", "mysql")
    ).toBe(true);
    expect(
      validateReadOnlySql("SELECT TOP 10 [id], [name] FROM [dbo].[users]", "mssql")
    ).toBe(true);
    expect(
      validateReadOnlySql(
        "WITH top_sales AS (SELECT id, total FROM orders) SELECT * FROM top_sales",
        "sqlite"
      )
    ).toBe(true);
  });

  it("blocks DDL and DML statements across dialects", () => {
    expect(validateReadOnlySql("DROP TABLE users", "postgresql")).toBe(false);
    expect(validateReadOnlySql("DELETE FROM users WHERE id = 1", "mssql")).toBe(
      false
    );
    expect(
      validateReadOnlySql("INSERT INTO users (name) VALUES ('alice')", "mysql")
    ).toBe(false);
    expect(
      validateReadOnlySql(
        "UPDATE users SET role = 'admin' WHERE id = 1",
        "sqlite"
      )
    ).toBe(false);
    expect(validateReadOnlySql("SELECT 1; DROP TABLE users;", "postgresql")).toBe(
      false
    );
  });
});

describe("URI parser, SSL auto-detection & multi-schema helpers", () => {
  it("parses Supabase/Postgres URIs and enables cloud SSL automatically", () => {
    const normalized = normalizeConnectionConfig("postgres", {
      connectionUri:
        "postgresql://postgres.abc:my%20pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require&schema=analytics",
    });
    expect(normalized.host).toBe("aws-0-us-east-1.pooler.supabase.com");
    expect(normalized.port).toBe(6543);
    expect(normalized.user).toBe("postgres.abc");
    expect(normalized.password).toBe("my pass");
    expect(normalized.database).toBe("postgres");
    expect(normalized.schema_name).toBe("analytics");
    expect(normalized.sslMode).toBe("require");

    expect(
      shouldUseSsl("aws-0-us-east-1.pooler.supabase.com", "auto").enabled
    ).toBe(true);
    expect(shouldUseSsl("localhost", "auto").enabled).toBe(false);
    expect(parseSchemaList("public, analytics")).toEqual([
      "public",
      "analytics",
    ]);
    expect(parseSchemaList("*")).toEqual(["*"]);
  });
});

describe("AES-256-GCM encryption", () => {
  it("encrypts and decrypts payloads accurately", () => {
    const key = crypto.randomBytes(32);
    const secret = JSON.stringify({ host: "localhost", password: "p@ss" });
    const token = encryptValue(key, secret);
    expect(token).not.toContain("localhost");
    expect(decryptValue(key, token)).toBe(secret);
  });
});

describe("tablesToXml & renderSystemPrompt", () => {
  it("escapes XML attributes and renders dialect + all 3 prompt modes", () => {
    const xml = tablesToXml([
      {
        name: "orders",
        columns: [
          { name: "id", dataType: "INTEGER" },
          { name: "amount", dataType: "DOUBLE" },
        ],
      },
    ]);
    expect(xml).toContain('<table name="orders">');
    expect(xml).toContain('<column name="amount" data_type="DOUBLE" />');

    const gen = renderSystemPrompt({
      mode: "generate",
      tables: xml,
      dialect: "mssql",
    });
    const exp = renderSystemPrompt({ mode: "explain", tables: xml });
    const opt = renderSystemPrompt({ mode: "optimize", tables: xml });

    expect(gen).toContain("T-SQL");
    expect(gen).toContain("<query_execution_process>");
    expect(exp).toContain("<explanation_guidelines>");
    expect(opt).toContain("<optimization_guidelines>");
  });
});

describe("SQLiteConnector local database workflow", () => {
  let tmpDb = "";

  beforeAll(async () => {
    tmpDb = path.join(os.tmpdir(), `vitest-sqlite-${Date.now()}.db`);
    const setupConn = new SQLiteConnector({ connectionUri: `file:${tmpDb}` });
    await setupConn.executeQuery(
      "CREATE TABLE items (id INTEGER PRIMARY KEY, label TEXT, qty INTEGER)"
    );
    await setupConn.executeQuery(
      "INSERT INTO items (label, qty) VALUES ('Bolt', 10), ('Nut', 25)"
    );
    await setupConn.close();
  });

  afterAll(async () => {
    await fs.unlink(tmpDb).catch(() => undefined);
  });

  it("tests connection, introspects schema, and executes SELECT queries", async () => {
    const conn = new SQLiteConnector({ connectionUri: `file:${tmpDb}` });
    expect(await conn.testConnection()).toBe(true);
    const tables = await conn.introspectSchema();
    expect(tables.map((t) => t.name)).toEqual(["items"]);
    expect(tables[0].columns.map((c) => c.name)).toEqual([
      "id",
      "label",
      "qty",
    ]);

    const res = await conn.executeQuery(
      "SELECT label, qty FROM items ORDER BY qty DESC"
    );
    expect(res.results?.[0]).toEqual({ label: "Nut", qty: 25 });
    await conn.close();
  });
});

describe("DuckDBService CSV workflow", () => {
  let tmpCsv = "";

  beforeAll(async () => {
    await duckdbService.init();
    tmpCsv = path.join(os.tmpdir(), `vitest-sample-${Date.now()}.csv`);
    await fs.writeFile(
      tmpCsv,
      "id,product,revenue\n1,Widget,120.5\n2,Gadget,80\n"
    );
  });

  afterAll(async () => {
    await fs.unlink(tmpCsv).catch(() => undefined);
    await duckdbService.clearAllTables();
    await duckdbService.close();
  });

  it("loads a CSV, lists tables, runs SELECT queries, and drops the table", async () => {
    const info = await duckdbService.loadCsvFromFile("sales_test", tmpCsv);
    expect(info.name).toBe("sales_test");
    expect(info.columns.map((c) => c.name)).toEqual([
      "id",
      "product",
      "revenue",
    ]);

    const tables = await duckdbService.listTables();
    expect(tables.some((t) => t.name === "sales_test")).toBe(true);

    const res = await duckdbService.executeQuery(
      "SELECT product, revenue FROM sales_test ORDER BY revenue DESC"
    );
    expect(res.results).toHaveLength(2);
    expect(res.results?.[0]?.product).toBe("Widget");

    await duckdbService.dropTable("sales_test");
    const afterDrop = await duckdbService.listTables();
    expect(afterDrop.some((t) => t.name === "sales_test")).toBe(false);
  });
});
