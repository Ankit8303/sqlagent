import { DuckDBConnection, DuckDBInstance } from "@duckdb/node-api";
import type { TableInfo } from "./base.js";

class DuckDBService {
  private instance: DuckDBInstance | null = null;
  private conn: DuckDBConnection | null = null;

  async init(): Promise<void> {
    if (!this.instance) {
      this.instance = await DuckDBInstance.create(":memory:");
      this.conn = await this.instance.connect();
    }
  }

  private async getConn(): Promise<DuckDBConnection> {
    if (!this.conn) {
      await this.init();
    }
    return this.conn!;
  }

  async loadCsvFromFile(
    tableName: string,
    filePath: string
  ): Promise<TableInfo> {
    const conn = await this.getConn();
    const escapedPath = filePath.replace(/'/g, "''");
    await conn.run(
      `CREATE TABLE "${tableName}" AS SELECT * FROM read_csv_auto('${escapedPath}')`
    );

    const reader = await conn.runAndReadAll(
      `PRAGMA table_info('${tableName}')`
    );
    const rows = reader.getRowObjectsJson();
    const columns = rows.map((r) => ({
      name: String(r.name ?? ""),
      dataType: String(r.type ?? "VARCHAR"),
    }));
    return { name: tableName, columns };
  }

  async listTables(): Promise<
    Array<{ name: string; rows: number; columns: number }>
  > {
    const conn = await this.getConn();
    const reader = await conn.runAndReadAll(`
      SELECT table_name, estimated_size, column_count
      FROM duckdb_tables()
      WHERE NOT starts_with(table_name, 'duckdb_')
      ORDER BY estimated_size DESC
    `);
    return reader.getRowObjectsJson().map((r) => ({
      name: String(r.table_name ?? ""),
      rows: Number(r.estimated_size ?? 0),
      columns: Number(r.column_count ?? 0),
    }));
  }

  async dropTable(tableName: string): Promise<void> {
    const conn = await this.getConn();
    await conn.run(`DROP TABLE "${tableName}"`);
  }

  async clearAllTables(): Promise<string[]> {
    const tables = await this.listTables();
    const dropped: string[] = [];
    for (const t of tables) {
      try {
        await this.dropTable(t.name);
        dropped.push(t.name);
      } catch {
        // Ignore individual drop errors
      }
    }
    return dropped;
  }

  async executeQuery(
    query: string,
    limit = 50
  ): Promise<{
    message: string;
    results?: Record<string, unknown>[];
    rows_affected?: number;
  }> {
    const conn = await this.getConn();
    const reader = await conn.runAndReadAll(query);
    if (reader.columnCount === 0) {
      return {
        message: "Query executed successfully",
        rows_affected: reader.rowsChanged,
      };
    }
    const rows = reader.getRowObjectsJson().slice(0, limit);
    return {
      message: "Query executed successfully",
      results: rows as Record<string, unknown>[],
    };
  }

  async close(): Promise<void> {
    if (this.conn) {
      this.conn.closeSync();
      this.conn = null;
    }
    if (this.instance) {
      this.instance.closeSync();
      this.instance = null;
    }
  }
}

export const duckdbService = new DuckDBService();
