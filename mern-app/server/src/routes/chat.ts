import { HumanMessage } from "@langchain/core/messages";
import { Command, INTERRUPT } from "@langchain/langgraph";
import { Router, type Response } from "express";
import { z } from "zod";
import type { SqlDialect } from "../agent/prompts.js";
import type { ConnectorType } from "../connectors/base.js";
import { connectionService } from "../connectors/service.js";
import { env } from "../config/env.js";
import {
  type AuthenticatedRequest,
  requireApiKey,
} from "../middleware/auth.js";

const ModelSettingsSchema = z
  .object({
    provider: z.enum(["anthropic", "openai", "google"]).optional(),
    primary_model: z.string().optional(),
    secondary_model: z.string().optional(),
    max_tokens: z.number().int().positive().optional(),
  })
  .optional();

const ChatRequestSchema = z
  .object({
    content: z.string().min(1),
    interrupt_policy: z.enum(["never", "final", "always"]).default("never"),
    tables_schema_xml: z.string().nullable().optional(),
    connection_id: z.string().nullable().optional(),
    mode: z.enum(["generate", "explain", "optimize"]).default("generate"),
    chat_model_settings: ModelSettingsSchema,
  })
  .refine((d) => Boolean(d.tables_schema_xml || d.connection_id), {
    message: "Either tables_schema_xml or connection_id must be provided",
  });

const ResumeRequestSchema = z.object({
  query: z.string().min(1),
  reason: z.string().nullable().optional(),
  chat_model_settings: ModelSettingsSchema,
});

function writeSse(res: Response, eventType: string, data: unknown): void {
  res.write(`event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`);
}

function initSseHeaders(res: Response): void {
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders();
}

function connectorToDialect(connectorType: ConnectorType): SqlDialect {
  switch (connectorType) {
    case "postgres":
      return "postgresql";
    case "mysql":
      return "mysql";
    case "sqlite":
      return "sqlite";
    case "mssql":
      return "mssql";
  }
}

export type CompiledChatGraph = Awaited<
  ReturnType<typeof import("../agent/graph.js").createChatGraph>
>;

export function createChatRouter(graph: CompiledChatGraph): Router {
  const router = Router();

  async function streamGraphRun(
    res: Response,
    req: AuthenticatedRequest,
    input: unknown,
    config: Record<string, unknown>
  ): Promise<void> {
    initSseHeaders(res);
    const controller = new AbortController();
    req.on("close", () => controller.abort());

    try {
      const stream = await graph.stream(input as never, {
        ...config,
        streamMode: ["custom", "updates"],
        signal: controller.signal,
      });

      for await (const [mode, event] of stream as AsyncIterable<
        [string, Record<string, unknown>]
      >) {
        if (mode === "custom" && event && typeof event === "object") {
          for (const [eventType, eventData] of Object.entries(event)) {
            writeSse(res, eventType, eventData);
          }
        } else if (mode === "updates" && event && INTERRUPT in event) {
          const interrupts = (event as Record<string | symbol, unknown>)[
            INTERRUPT
          ];
          writeSse(res, "__interrupt__", interrupts);
        }
      }

      writeSse(res, "complete", { status: "success" });
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        writeSse(res, "error", {
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      res.end();
    }
  }

  router.post(
    "/stream/:userId/:threadId",
    requireApiKey,
    async (req: AuthenticatedRequest, res) => {
      const userId = String(req.params.userId);
      const threadId = String(req.params.threadId);
      if (userId === threadId) {
        res.status(400).json({ detail: "`user_id` cannot be the same as `thread_id`" });
        return;
      }

      const parsed = ChatRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ detail: parsed.error.flatten() });
        return;
      }

      const body = parsed.data;
      let tablesXml = body.tables_schema_xml ?? "";
      let dialect: SqlDialect = "duckdb";
      if (body.connection_id) {
        const connectorType = await connectionService.getConnectionType(
          body.connection_id,
          req.apiKeyId
        );
        dialect = connectorToDialect(connectorType);
        const cached = await connectionService.getCachedSchema(
          body.connection_id
        );
        tablesXml =
          cached ??
          (await connectionService.refreshSchema(
            body.connection_id,
            req.apiKeyId
          ));
      }

      const provider =
        body.chat_model_settings?.provider ?? env.DEFAULT_LLM_PROVIDER;

      await streamGraphRun(
        res,
        req,
        {
          messages: [new HumanMessage(body.content)],
          connectionId: body.connection_id ?? null,
          apiKeyId: req.apiKeyId ?? "",
          threadId,
          naturalLanguageQuery: body.content,
          interruptPolicy: body.interrupt_policy,
          mode: body.mode,
          dialect,
          tablesXml,
        },
        {
          configurable: {
            thread_id: threadId,
            llm: {
              provider,
              primaryModel: body.chat_model_settings?.primary_model,
              secondaryModel: body.chat_model_settings?.secondary_model,
              maxTokens: body.chat_model_settings?.max_tokens,
            },
          },
          metadata: { user_id: userId },
        }
      );
    }
  );

  router.post(
    "/stream/:userId/:threadId/resume",
    requireApiKey,
    async (req: AuthenticatedRequest, res) => {
      const userId = String(req.params.userId);
      const threadId = String(req.params.threadId);
      if (userId === threadId) {
        res.status(400).json({ detail: "`user_id` cannot be the same as `thread_id`" });
        return;
      }

      const parsed = ResumeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ detail: parsed.error.flatten() });
        return;
      }

      const body = parsed.data;
      const provider =
        body.chat_model_settings?.provider ?? env.DEFAULT_LLM_PROVIDER;

      await streamGraphRun(
        res,
        req,
        new Command({
          resume: {
            query: body.query,
            reason: body.reason ?? null,
          },
        }),
        {
          configurable: {
            thread_id: threadId,
            llm: {
              provider,
              primaryModel: body.chat_model_settings?.primary_model,
              secondaryModel: body.chat_model_settings?.secondary_model,
              maxTokens: body.chat_model_settings?.max_tokens,
            },
          },
          metadata: { user_id: userId },
        }
      );
    }
  );

  return router;
}
