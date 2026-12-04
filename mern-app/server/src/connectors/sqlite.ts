import type { Client } from "@libsql/client/web";
import type {
  DatabaseConnector,
  DbConnectionConfig,
  TableInfo,
} from "./base.js";

function isRemoteLibsqlUrl(url: string): boolean {
  return /^(libsql|https?|wss?):\/\//i.test(url);
}

export class SQLiteConnector implements DatabaseConnector {
  private url: string;
  private authToken?: string;
  private clientPromise: Promise<Client> | null = null;

  constructor(config: DbConnectionConfig) {
    this.url =
      config.connectionUri?.trim() ||
      (config.database?.startsWith("file:")
        ? config.database
        : `file:${config.database || ":memory:"}`);
    this.authToken = config.authToken;
  }

  private async getClient(): Promise<Client> {
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        if (isRemoteLibsqlUrl(this.url)) {
          const { createClient } = await import("@libsql/client/web");
          return createClient({
            url: this.url,
            ...(this.authToken ? { authToken: this.authToken } : {}),
          });
        }
        const { createClient } = await import("@libsql/client");
        return createClient({
          url: this.url,
          ...(this.authToken ? { authToken: this.authToken } : {}),
        });
      })();
    }
    return this.clientPromise;
  }

  async testConnection(): Promise<boolean> {
    try {
      const client = await this.getClient();
      await client.execute("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async introspectSchema(): Promise<TableInfo[]> {
    const client = await this.getClient();
    const tblRes = await client.execute(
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
      const colRes = await client.execute(`PRAGMA table_info("${escaped}")`);
      const columns = colRes.rows.map((c) => ({
        name: String(c.name ?? c[1] ?? ""),
        dataType: String(c.type ?? c[2] ?? "TEXT") || "TEXT",
      }));
      tables.push({ name: tableName, columns });
    }
    return tables;
  }

  async executeQuery(query: string, limit = 50) {
    const client = await this.getClient();
    const res = await client.execute(query);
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
    if (this.clientPromise) {
      const client = await this.clientPromise;
      client.close();
      this.clientPromise = null;
    }
  }
}
