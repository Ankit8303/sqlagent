import { type Client, createClient } from "@libsql/client";
import type {
  DatabaseConnector,
  DbConnectionConfig,
  TableInfo,
} from "./base.js";

export class SQLiteConnector implements DatabaseConnector {
  private client: Client;

  constructor(config: DbConnectionConfig) {
    const url =
      config.connectionUri?.trim() ||
      (config.database?.startsWith("file:")
        ? config.database
        : `file:${config.database || ":memory:"}`);

    this.client = createClient({
      url,
      ...(config.authToken ? { authToken: config.authToken } : {}),
    });
  }

  async testConnection(): Promise<boolean> {
    try {
      await this.client.execute("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async introspectSchema(): Promise<TableInfo[]> {
    const tblRes = await this.client.execute(
      `SELECT name FROM sqlite_master
       WHERE type IN ('table', 'view')
         AND name NOT LIKE 'sqlite_%'
         AND name NOT LIKE '_litestream_%'
       ORDER BY name`
    );

    const tables: TableInfo[] = [];
    for (const row of tblRes.rows) {
      const tableName = String(row.name ?? row[0] ?? "");
      if (!tableName) continue;
      const escaped = tableName.replace(/"/g, '""');
      const colRes = await this.client.execute(`PRAGMA table_info("${escaped}")`);
      const columns = colRes.rows.map((c) => ({
        name: String(c.name ?? c[1] ?? ""),
        dataType: String(c.type ?? c[2] ?? "TEXT") || "TEXT",
      }));
      tables.push({ name: tableName, columns });
    }
    return tables;
  }

  async executeQuery(query: string, limit = 50) {
    const res = await this.client.execute(query);
    if (!res.columns || res.columns.length === 0) {
      return {
        message: "Query executed successfully",
        rows_affected: res.rowsAffected ?? 0,
      };
    }

    const results = res.rows.slice(0, limit).map((row) => {
      const obj: Record<string, unknown> = {};
      res.columns.forEach((col, idx) => {
        obj[col] = row[idx];
      });
      return obj;
    });

    return {
      message: "Query executed successfully",
      results,
    };
  }

  async close(): Promise<void> {
    this.client.close();
  }
}
