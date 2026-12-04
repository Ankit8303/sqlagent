import { tool } from "@langchain/core/tools";
import { interrupt } from "@langchain/langgraph";
import pkg from "node-sql-parser";
import { z } from "zod";
import { duckdbService } from "../connectors/duckdb.js";
import { connectionService } from "../connectors/service.js";
import { QueryHistoryModel } from "../db/models/QueryHistory.js";
import type { SqlDialect } from "./prompts.js";
import type { ChatGraphState } from "./state.js";

const { Parser } = pkg;
const sqlParser = new Parser();

const PARSER_DIALECT_MAP: Record<SqlDialect, string> = {
  postgresql: "Postgresql",
  mysql: "MySQL",
  sqlite: "Sqlite",
  mssql: "TransactSQL",
  duckdb: "Postgresql",
};

export function validateReadOnlySql(
  sql: string,
  dialect: SqlDialect = "postgresql"
): boolean {
  const parserDb = PARSER_DIALECT_MAP[dialect] ?? "Postgresql";
  try {
    const ast = sqlParser.astify(sql, { database: parserDb });
    const statements = Array.isArray(ast) ? ast : [ast];
    if (statements.length === 0) return false;
    return statements.every(
      (stmt) => stmt && typeof stmt === "object" && stmt.type === "select"
    );
  } catch {
    const stripped = sql
      .replace(/--.*$/gm, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .trim()
      .toUpperCase();
    if (!stripped) return false;
    const forbidden =
      /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|REPLACE|MERGE|GRANT|REVOKE|COPY|ATTACH|DETACH|EXEC|EXECUTE)\b/;
    if (forbidden.test(stripped)) return false;
    return (
      stripped.startsWith("SELECT") ||
      stripped.startsWith("WITH") ||
      stripped.startsWith("EXPLAIN")
    );
  }
}

export interface HumanFeedback {
  query: string;
  reason?: string | null;
}

export const QueryExecutorSchema = z.object({
  purpose: z
    .enum(["intermediate", "final"])
    .describe(
      "Indicates the query's role. 'final' queries directly answer the user's question; 'intermediate' queries are for data exploration."
    ),
  query: z.string().describe("SQL query to execute against the database"),
});

export function createQueryExecutorTool(getState: () => ChatGraphState) {
  return tool(
    async (input) => {
      const state = getState();
      const dialect = state.dialect ?? "duckdb";
      let queryToRun = input.query;

      if (!validateReadOnlySql(queryToRun, dialect)) {
        return JSON.stringify({
          error: "REJECTED",
          message:
            "Only SELECT queries are allowed. DDL and DML statements are blocked.",
        });
      }

      const shouldInterrupt =
        state.interruptPolicy === "always" ||
        (state.interruptPolicy === "final" && input.purpose === "final");

      let queryModified = false;
      let humanReason: string | null = null;

      if (shouldInterrupt) {
        const feedback = interrupt({
          query: queryToRun,
          purpose: input.purpose,
        }) as HumanFeedback | undefined;

        if (feedback?.query && feedback.query !== queryToRun) {
          queryModified = true;
          humanReason = feedback.reason ?? null;
          queryToRun = feedback.query;
          if (!validateReadOnlySql(queryToRun, dialect)) {
            return JSON.stringify({
              error: "REJECTED",
              message: "Modified query must also be SELECT-only.",
            });
          }
        }
      }

      try {
        const execResult = state.connectionId
          ? await connectionService.executeQuery(
              state.connectionId,
              queryToRun,
              state.apiKeyId || undefined
            )
          : await duckdbService.executeQuery(
              queryToRun,
              50,
              state.apiKeyId || undefined
            );

        const rowCount = execResult.results?.length ?? 0;

        if (state.apiKeyId) {
          await QueryHistoryModel.create({
            apiKeyId: state.apiKeyId,
            ...(state.connectionId ? { connectionId: state.connectionId } : {}),
            threadId: state.threadId || "default",
            naturalLanguageQuery: state.naturalLanguageQuery || "",
            generatedSql: queryToRun,
            rowCount,
          }).catch((err) => {
            console.warn("[history] Failed to record query:", err);
          });
        }

        const payload: Record<string, unknown> = {
          ...execResult,
        };
        if (queryModified) {
          payload.executed_query = queryToRun;
          payload.reason = humanReason || "No reason provided.";
          payload.message = "User modified the proposed query.";
        }
        return JSON.stringify(payload);
      } catch (err) {
        return JSON.stringify({
          error: err instanceof Error ? err.name : "ExecutionError",
          message: err instanceof Error ? err.message : String(err),
        });
      }
    },
    {
      name: "query_executor",
      description:
        "Executes a read-only SQL query against the connected database or uploaded CSV tables.",
      schema: QueryExecutorSchema,
    }
  );
}
