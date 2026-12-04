import pg from "pg";
import type {
  DatabaseConnector,
  DbConnectionConfig,
  TableInfo,
} from "./base.js";
import { parseSchemaList, shouldUseSsl } from "./uriParser.js";

export class PostgresConnector implements DatabaseConnector {
  private client: pg.Client;
  private schemas: string[];
  private connected = false;

  constructor(config: DbConnectionConfig) {
    const ssl = shouldUseSsl(config.host, config.sslMode);
    const timeoutMs = config.queryTimeoutMs ?? 15000;

    this.client = new pg.Client({
      host: config.host || "localhost",
      port: config.port ?? 5432,
      database: config.database || "postgres",
      user: config.user || "postgres",
      password: config.password || "",
      connectionTimeoutMillis: 10000,
      query_timeout: timeoutMs,
      ...(ssl.enabled
        ? {
            ssl: {
              rejectUnauthorized: ssl.rejectUnauthorized,
              ...(config.sslCaCert ? { ca: config.sslCaCert } : {}),
            },
          }
        : {}),
    });
    this.schemas = parseSchemaList(config.schema_name || "public");
  }

  private async ensureConnected(): Promise<void> {
    if (!this.connected) {
      await this.client.connect();
      this.connected = true;
    }
  }

  async testConnection(): Promise<boolean> {
    try {
      await this.ensureConnected();
      await this.client.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async introspectSchema(): Promise<TableInfo[]> {
    await this.ensureConnected();
    const includeAll = this.schemas.includes("*");

    const res = includeAll
      ? await this.client.query<{
          table_schema: string;
          table_name: string;
          column_name: string;
          data_type: string;
        }>(
          `SELECT c.table_schema, c.table_name, c.column_name, c.data_type
           FROM information_schema.columns c
           WHERE c.table_schema NOT IN ('pg_catalog', 'information_schema')
             AND c.table_schema NOT LIKE 'pg_toast%'
           ORDER BY c.table_schema, c.table_name, c.ordinal_position`
        )
      : await this.client.query<{
          table_schema: string;
          table_name: string;
          column_name: string;
          data_type: string;
        }>(
          `SELECT c.table_schema, c.table_name, c.column_name, c.data_type
           FROM information_schema.columns c
           WHERE c.table_schema = ANY($1)
           ORDER BY c.table_schema, c.table_name, c.ordinal_position`,
          [this.schemas]
        );

    const multiSchema = includeAll || this.schemas.length > 1;
    const map = new Map<string, TableInfo>();
    for (const row of res.rows) {
      const fullName = multiSchema
        ? `${row.table_schema}.${row.table_name}`
        : row.table_name;
      let tbl = map.get(fullName);
      if (!tbl) {
        tbl = { name: fullName, columns: [] };
        map.set(fullName, tbl);
      }
      tbl.columns.push({ name: row.column_name, dataType: row.data_type });
    }
    return Array.from(map.values());
  }

  async executeQuery(query: string, limit = 50) {
    await this.ensureConnected();
    const res = await this.client.query(query);
    if (!res.fields || res.fields.length === 0) {
      return {
        message: "Query executed successfully",
        rows_affected: res.rowCount ?? 0,
      };
    }
    return {
      message: "Query executed successfully",
      results: res.rows.slice(0, limit) as Record<string, unknown>[],
    };
  }

  async close(): Promise<void> {
    if (this.connected) {
      await this.client.end();
      this.connected = false;
    }
  }
}
