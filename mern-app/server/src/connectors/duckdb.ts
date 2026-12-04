import fs from "node:fs";
import fsp from "node:fs/promises";
import { createRequire } from "node:module";
import { parse } from "csv-parse/sync";
import mongoose from "mongoose";
import initSqlJs, { type SqlJsStatic } from "sql.js";
import { CsvTableModel } from "../db/models/CsvTable.js";
import type { ColumnInfo, TableInfo } from "./base.js";

const require = createRequire(import.meta.url);

type SqlPrimitive = string | number | null;

interface StoredCsvTable {
  tableName: string;
  originalFilename: string;
  columns: ColumnInfo[];
  rows: SqlPrimitive[][];
}

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw.trim().replace(/[^A-Za-z0-9_]/g, "_");
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `c_${cleaned}` : cleaned;
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function inferColumnTypes(
  rawHeaders: string[],
  rawRows: string[][]
): { columns: ColumnInfo[]; rows: SqlPrimitive[][] } {
  const used = new Set<string>();
  const headers = rawHeaders.map((h, idx) => {
    const base = sanitizeIdentifier(h, `col_${idx + 1}`);
    let name = base;
    let suffix = 2;
    while (used.has(name.toLowerCase())) {
      name = `${base}_${suffix++}`;
    }
    used.add(name.toLowerCase());
    return name;
  });

  const sampleLimit = Math.min(rawRows.length, 200);
  const columns: ColumnInfo[] = headers.map((name, colIdx) => {
    let sawValue = false;
    let allInt = true;
    let allReal = true;

    for (let r = 0; r < sampleLimit; r++) {
      const val = (rawRows[r]?.[colIdx] ?? "").trim();
      if (!val) continue;
      sawValue = true;
      if (!/^-?\d+$/.test(val)) {
        allInt = false;
      }
      if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(val) || !Number.isFinite(Number(val))) {
        allReal = false;
        break;
      }
    }

    let dataType = "TEXT";
    if (sawValue) {
      if (allInt) dataType = "INTEGER";
      else if (allReal) dataType = "REAL";
    }
    return { name, dataType };
  });

  const rows: SqlPrimitive[][] = rawRows.map((row) =>
    columns.map((col, colIdx) => {
      const raw = row[colIdx] ?? "";
      const trimmed = raw.trim();
      if (trimmed === "") return null;
      if (col.dataType === "INTEGER" || col.dataType === "REAL") {
        const num = Number(trimmed);
        return Number.isFinite(num) ? num : trimmed;
      }
      return raw;
    })
  );

  return { columns, rows };
}

class CsvSqlService {
  private sqlPromise: Promise<SqlJsStatic> | null = null;
  private memoryTables = new Map<string, Map<string, StoredCsvTable>>();

  async init(): Promise<void> {
    await this.getSql();
  }

  private getSql(): Promise<SqlJsStatic> {
    if (!this.sqlPromise) {
      const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
      const wasmBuf = fs.readFileSync(wasmPath);
      const wasmBinary = wasmBuf.buffer.slice(
        wasmBuf.byteOffset,
        wasmBuf.byteOffset + wasmBuf.byteLength
      );
      this.sqlPromise = initSqlJs({ wasmBinary });
    }
    return this.sqlPromise;
  }

  private useMongo(apiKeyId?: string): boolean {
    return (
      mongoose.connection.readyState === 1 &&
      Boolean(apiKeyId) &&
      mongoose.Types.ObjectId.isValid(apiKeyId!)
    );
  }

  private getMemoryBucket(apiKeyId?: string): Map<string, StoredCsvTable> {
    const key = apiKeyId || "__default__";
    let bucket = this.memoryTables.get(key);
    if (!bucket) {
      bucket = new Map();
      this.memoryTables.set(key, bucket);
    }
    return bucket;
  }

  async loadCsvFromBuffer(
    tableName: string,
    buffer: Buffer,
    apiKeyId?: string,
    originalFilename = ""
  ): Promise<TableInfo> {
    await this.init();
    const records = parse(buffer, {
      columns: false,
      skip_empty_lines: true,
      bom: true,
      relax_column_count: true,
    }) as string[][];

    if (records.length === 0) {
      throw new Error("CSV file is empty or missing a header row.");
    }

    const [headerRow, ...dataRows] = records;
    if (!headerRow || headerRow.length === 0) {
      throw new Error("CSV file is missing column headers.");
    }

    const { columns, rows } = inferColumnTypes(headerRow, dataRows);

    if (this.useMongo(apiKeyId)) {
      await CsvTableModel.findOneAndUpdate(
        { apiKeyId, tableName },
        {
          apiKeyId,
          tableName,
          originalFilename,
          columns,
          rows,
          rowCount: rows.length,
        },
        { upsert: true, new: true }
      );
    } else {
      this.getMemoryBucket(apiKeyId).set(tableName, {
        tableName,
        originalFilename,
        columns,
        rows,
      });
    }

    return { name: tableName, columns };
  }

  async loadCsvFromFile(
    tableName: string,
    filePath: string,
    apiKeyId?: string
  ): Promise<TableInfo> {
    const buffer = await fsp.readFile(filePath);
    return this.loadCsvFromBuffer(tableName, buffer, apiKeyId, filePath);
  }

  async listTables(
    apiKeyId?: string
  ): Promise<Array<{ name: string; rows: number; columns: number }>> {
    if (this.useMongo(apiKeyId)) {
      const docs = await CsvTableModel.find({ apiKeyId })
        .select("tableName rowCount columns")
        .sort({ rowCount: -1 })
        .lean();
      return docs.map((d) => ({
        name: d.tableName,
        rows:
          d.rowCount ??
          (Array.isArray(d.rows) ? d.rows.length : 0),
        columns: d.columns?.length ?? 0,
      }));
    }

    return Array.from(this.getMemoryBucket(apiKeyId).values())
      .map((t) => ({
        name: t.tableName,
        rows: t.rows.length,
        columns: t.columns.length,
      }))
      .sort((a, b) => b.rows - a.rows);
  }

  async dropTable(tableName: string, apiKeyId?: string): Promise<void> {
    if (this.useMongo(apiKeyId)) {
      const res = await CsvTableModel.deleteOne({ apiKeyId, tableName });
      if (res.deletedCount === 0) {
        throw new Error(`Table '${tableName}' does not exist`);
      }
      return;
    }

    const bucket = this.getMemoryBucket(apiKeyId);
    if (!bucket.delete(tableName)) {
      throw new Error(`Table '${tableName}' does not exist`);
    }
  }

  async clearAllTables(apiKeyId?: string): Promise<string[]> {
    const tables = await this.listTables(apiKeyId);
    const names = tables.map((t) => t.name);
    if (names.length === 0) return [];

    if (this.useMongo(apiKeyId)) {
      await CsvTableModel.deleteMany({ apiKeyId });
    } else {
      this.getMemoryBucket(apiKeyId).clear();
    }
    return names;
  }

  private async getStoredTables(apiKeyId?: string): Promise<StoredCsvTable[]> {
    if (this.useMongo(apiKeyId)) {
      const docs = await CsvTableModel.find({ apiKeyId }).lean();
      return docs.map((d) => ({
        tableName: d.tableName,
        originalFilename: d.originalFilename ?? "",
        columns: (d.columns ?? []).map((c) => ({
          name: c.name,
          dataType: c.dataType,
        })),
        rows: Array.isArray(d.rows) ? (d.rows as SqlPrimitive[][]) : [],
      }));
    }

    return Array.from(this.getMemoryBucket(apiKeyId).values());
  }

  async executeQuery(
    query: string,
    limit = 50,
    apiKeyId?: string
  ): Promise<{
    message: string;
    results?: Record<string, unknown>[];
    rows_affected?: number;
  }> {
    const SQL = await this.getSql();
    const tables = await this.getStoredTables(apiKeyId);
    const db = new SQL.Database();

    try {
      for (const table of tables) {
        if (table.columns.length === 0) continue;
        const colDefs = table.columns
          .map((c) => `${quoteIdent(c.name)} ${c.dataType}`)
          .join(", ");
        db.run(`CREATE TABLE ${quoteIdent(table.tableName)} (${colDefs})`);

        if (table.rows.length > 0) {
          const placeholders = table.columns.map(() => "?").join(", ");
          const insertSql = `INSERT INTO ${quoteIdent(table.tableName)} VALUES (${placeholders})`;
          db.run("BEGIN TRANSACTION");
          const stmt = db.prepare(insertSql);
          try {
            for (const row of table.rows) {
              const normalized = table.columns.map((_, idx) => {
                const v = row[idx];
                return v === undefined ? null : v;
              });
              stmt.run(normalized);
            }
          } finally {
            stmt.free();
          }
          db.run("COMMIT");
        }
      }

      const execResults = db.exec(query);
      if (execResults.length === 0) {
        return {
          message: "Query executed successfully",
          results: [],
        };
      }

      const lastResult = execResults[execResults.length - 1];
      const rows = lastResult.values.slice(0, limit).map((vals) => {
        const obj: Record<string, unknown> = {};
        lastResult.columns.forEach((col, idx) => {
          obj[col] = vals[idx] ?? null;
        });
        return obj;
      });

      return {
        message: "Query executed successfully",
        results: rows,
      };
    } finally {
      db.close();
    }
  }

  async close(): Promise<void> {
    this.memoryTables.clear();
  }
}

export const duckdbService = new CsvSqlService();
export const csvService = duckdbService;
