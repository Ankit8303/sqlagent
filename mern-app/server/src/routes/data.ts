import crypto from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { tablesToXml } from "../connectors/base.js";
import { duckdbService } from "../connectors/duckdb.js";
import { type AuthenticatedRequest, requireApiKey } from "../middleware/auth.js";

export const dataRouter = Router();

const maxUploadBytes = process.env.VERCEL
  ? 4 * 1024 * 1024
  : 50 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxUploadBytes },
});

const SAFE_TABLE_RE = /^[A-Za-z0-9_]+$/;

function makeSafeTableName(originalName: string): string {
  const base = originalName.replace(/\.csv$/i, "");
  const safe = base.replace(/[^A-Za-z0-9_]/g, "_").toLowerCase();
  const prefix = crypto.randomBytes(2).toString("hex");
  return `t_${prefix}_${safe}`;
}

dataRouter.post(
  "/data/upload",
  requireApiKey,
  upload.array("files"),
  async (req: AuthenticatedRequest, res) => {
    const files = (req.files as Express.Multer.File[]) ?? [];
    if (files.length === 0) {
      res.status(400).json({ detail: "No CSV files uploaded" });
      return;
    }

    const tables = [];
    try {
      for (const file of files) {
        const tableName = makeSafeTableName(
          file.originalname || "uploaded_file.csv"
        );
        const tableInfo = await duckdbService.loadCsvFromBuffer(
          tableName,
          file.buffer,
          req.apiKeyId,
          file.originalname || ""
        );
        tables.push(tableInfo);
      }

      res.json({
        status: "success",
        tables: files.map((f) => f.originalname),
        tables_schema_xml: tablesToXml(tables),
      });
    } catch (err) {
      res.status(400).json({
        detail:
          err instanceof Error ? err.message : "Failed to load CSV",
      });
    }
  }
);

dataRouter.get(
  "/data/tables",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const tables = await duckdbService.listTables(req.apiKeyId);
    res.json({
      tables,
      total_tables: tables.length,
    });
  }
);

dataRouter.delete(
  "/data/tables/:tableName",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const tableName = String(req.params.tableName);
    if (!SAFE_TABLE_RE.test(tableName)) {
      res.status(400).json({
        detail:
          "Invalid table name. Only alphanumeric and underscore characters are allowed.",
      });
      return;
    }
    try {
      await duckdbService.dropTable(tableName, req.apiKeyId);
      res.json({
        status: "success",
        message: `Table '${tableName}' dropped successfully`,
      });
    } catch (err) {
      res.status(400).json({
        detail: `Failed to drop table: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }
);

dataRouter.delete(
  "/data/tables",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const dropped = await duckdbService.clearAllTables(req.apiKeyId);
    res.json({
      status: "success",
      dropped_tables: dropped,
      count: dropped.length,
    });
  }
);
