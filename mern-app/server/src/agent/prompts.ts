import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nunjucks from "nunjucks";
import { env } from "../config/env.js";

function resolvePromptsDir(): string {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    env.promptsDir,
    path.join(process.cwd(), "mern-app", "prompts"),
    path.join(process.cwd(), "prompts"),
    path.resolve(__dirname, "../../../prompts"),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "system.njk"))) {
      return dir;
    }
  }
  return env.promptsDir;
}

const njkEnv = nunjucks.configure(resolvePromptsDir(), {
  autoescape: false,
  trimBlocks: true,
  lstripBlocks: true,
});

export type ChatMode = "generate" | "explain" | "optimize";
export type SqlDialect =
  | "postgresql"
  | "mysql"
  | "sqlite"
  | "mssql"
  | "duckdb";

const DIALECT_LABELS: Record<SqlDialect, string> = {
  postgresql: "PostgreSQL (standard SQL, LIMIT, double-quoted identifiers)",
  mysql: "MySQL / MariaDB (LIMIT, backtick-quoted identifiers)",
  sqlite: "SQLite / libSQL (LIMIT, double-quoted identifiers, SQLite functions)",
  mssql:
    "Microsoft SQL Server / Azure SQL T-SQL (SELECT TOP N or OFFSET/FETCH, square-bracket identifiers [col])",
  duckdb: "DuckDB SQL (analytical SQL, LIMIT, double-quoted identifiers)",
};

export function renderSystemPrompt(params: {
  mode: ChatMode;
  tables: string;
  dialect?: SqlDialect;
}): string {
  const currentDate = new Date().toISOString().slice(0, 10);
  const dialect = params.dialect ?? "duckdb";
  return njkEnv.render("system.njk", {
    mode: params.mode,
    tables: params.tables,
    dialect: DIALECT_LABELS[dialect],
    currentDate,
  });
}
