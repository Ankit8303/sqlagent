import mysql from "mysql2/promise";
import type {
  DatabaseConnector,
  DbConnectionConfig,
  TableInfo,
} from "./base.js";
import { shouldUseSsl } from "./uriParser.js";

export class MySQLConnector implements DatabaseConnector {
  private conn: mysql.Connection | null = null;
  private config: DbConnectionConfig;

  constructor(config: DbConnectionConfig) {
    this.config = config;
  }

  private async getConn(): Promise<mysql.Connection> {
    if (!this.conn) {
      const ssl = shouldUseSsl(this.config.host, this.config.sslMode);
      this.conn = await mysql.createConnection({
        host: this.config.host || "localhost",
        port: this.config.port ?? 3306,
        database: this.config.database || "",
        user: this.config.user || "root",
        password: this.config.password || "",
        connectTimeout: 10000,
        ...(ssl.enabled
          ? {
              ssl: {
                rejectUnauthorized: ssl.rejectUnauthorized,
                ...(this.config.sslCaCert
                  ? { ca: this.config.sslCaCert }
                  : {}),
              },
            }
          : {}),
      });
    }
    return this.conn;
  }

  async testConnection(): Promise<boolean> {
    try {
      const conn = await this.getConn();
      await conn.query("SELECT 1");
      return true;
    } catch {
      return false;
    }
  }

  async introspectSchema(): Promise<TableInfo[]> {
    const conn = await this.getConn();
    const [rows] = await conn.query<mysql.RowDataPacket[]>(
      `SELECT TABLE_NAME AS table_name,
              COLUMN_NAME AS column_name,
              DATA_TYPE AS data_type
       FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = ?
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
      [this.config.database]
    );

    const map = new Map<string, TableInfo>();
    for (const row of rows) {
      const tableName = String(row.table_name);
      let tbl = map.get(tableName);
      if (!tbl) {
        tbl = { name: tableName, columns: [] };
        map.set(tableName, tbl);
      }
      tbl.columns.push({
        name: String(row.column_name),
        dataType: String(row.data_type),
      });
    }
    return Array.from(map.values());
  }

  async executeQuery(query: string, limit = 50) {
    const conn = await this.getConn();
    const timeoutMs = this.config.queryTimeoutMs ?? 15000;
    const [rows] = await conn.query({ sql: query, timeout: timeoutMs });
    if (!Array.isArray(rows)) {
      return {
        message: "Query executed successfully",
        rows_affected: (rows as mysql.ResultSetHeader).affectedRows ?? 0,
      };
    }
    return {
      message: "Query executed successfully",
      results: (rows as Record<string, unknown>[]).slice(0, limit),
    };
  }

  async close(): Promise<void> {
    if (this.conn) {
      await this.conn.end();
      this.conn = null;
    }
  }
}
