import sql from "mssql";
import type {
  DatabaseConnector,
  DbConnectionConfig,
  TableInfo,
} from "./base.js";
import { parseSchemaList, shouldUseSsl } from "./uriParser.js";

export class MSSQLConnector implements DatabaseConnector {
  private pool: sql.ConnectionPool;
  private schemas: string[];
  private connected = false;

  constructor(config: DbConnectionConfig) {
    const ssl = shouldUseSsl(config.host, config.sslMode);
    const timeoutMs = config.queryTimeoutMs ?? 15000;
    this.schemas = parseSchemaList(config.schema_name || "dbo");

    this.pool = new sql.ConnectionPool({
      server: config.host || "localhost",
      port: config.port ?? 1433,
      database: config.database || "master",
      user: config.user || "sa",
      password: config.password || "",
      connectionTimeout: 10000,
      requestTimeout: timeoutMs,
      options: {
        encrypt: ssl.enabled || (config.host?.endsWith(".database.windows.net") ?? false),
        trustServerCertificate: !ssl.rejectUnauthorized,
      },
    });
  }

  private async ensureConnected(): Promise<void> {
    if (!this.connected) {
      await this.pool.connect();
      this.connected = true;
    }
  }

  async testConnection(): Promise<boolean> {
    try {
      await this.ensureConnected();
      await this.pool.request().query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async introspectSchema(): Promise<TableInfo[]> {
    await this.ensureConnected();
    const includeAll = this.schemas.includes("*");

    const req = this.pool.request();
    let whereClause =
      "c.TABLE_SCHEMA NOT IN ('sys', 'INFORMATION_SCHEMA')";

    if (!includeAll) {
      const placeholders = this.schemas.map((s, idx) => {
        const paramName = `s${idx}`;
        req.input(paramName, sql.NVarChar, s);
        return `@${paramName}`;
      });
      whereClause = `c.TABLE_SCHEMA IN (${placeholders.join(", ")})`;
    }

    const res = await req.query<{
      table_schema: string;
      table_name: string;
      column_name: string;
      data_type: string;
    }>(
      `SELECT c.TABLE_SCHEMA AS table_schema,
              c.TABLE_NAME AS table_name,
              c.COLUMN_NAME AS column_name,
              c.DATA_TYPE AS data_type
       FROM INFORMATION_SCHEMA.COLUMNS c
       WHERE ${whereClause}
       ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION`
    );

    const multiSchema = includeAll || this.schemas.length > 1;
    const map = new Map<string, TableInfo>();
    for (const row of res.recordset) {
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
    const res = await this.pool.request().query(query);
    if (!res.recordset || res.recordset.length === 0) {
      return {
        message: "Query executed successfully",
        results: [],
      };
    }
    return {
      message: "Query executed successfully",
      results: (res.recordset as Record<string, unknown>[]).slice(0, limit),
    };
  }

  async close(): Promise<void> {
    if (this.connected) {
      await this.pool.close();
      this.connected = false;
    }
  }
}
