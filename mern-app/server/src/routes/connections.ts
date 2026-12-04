import { Router } from "express";
import { z } from "zod";
import type { ConnectorType } from "../connectors/base.js";
import { connectionService } from "../connectors/service.js";
import { normalizeConnectionConfig } from "../connectors/uriParser.js";
import { ConnectionModel } from "../db/models/Connection.js";
import {
  type AuthenticatedRequest,
  requireApiKey,
} from "../middleware/auth.js";

export const connectionsRouter = Router();

const SshSchema = z.object({
  enabled: z.boolean().optional(),
  host: z.string().trim().min(1),
  port: z.coerce.number().int().positive().optional(),
  username: z.string().trim().min(1),
  password: z.string().optional(),
  privateKey: z.string().optional(),
  passphrase: z.string().optional(),
});

const CreateConnectionSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    connector_type: z.enum(["postgres", "mysql", "sqlite", "mssql"]),
    config: z.object({
      connectionUri: z.string().trim().optional(),
      host: z.string().trim().optional(),
      port: z.coerce.number().int().nonnegative().optional(),
      database: z.string().trim().optional(),
      user: z.string().trim().optional(),
      password: z.string().optional(),
      schema_name: z.string().trim().optional(),
      authToken: z.string().optional(),
      sslMode: z.enum(["auto", "disable", "require", "verify-full"]).optional(),
      sslCaCert: z.string().optional(),
      queryTimeoutMs: z.coerce.number().int().positive().optional(),
      ssh: SshSchema.optional(),
    }),
  })
  .refine(
    (data) => {
      if (data.connector_type === "sqlite") {
        return Boolean(data.config.connectionUri || data.config.database);
      }
      return Boolean(
        data.config.connectionUri ||
          (data.config.host && data.config.database)
      );
    },
    {
      message:
        "Provide either a connection URI or host + database (file path / URL for SQLite).",
    }
  );

connectionsRouter.post(
  "/connections",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const parsed = CreateConnectionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ detail: parsed.error.flatten() });
      return;
    }

    const { name, connector_type, config } = parsed.data;
    const check = await connectionService.testConnectionDirect(
      connector_type,
      config
    );
    if (!check.ok) {
      res.status(400).json({
        detail: `Could not connect to the database: ${
          check.error || "Please verify your URI, credentials, SSL mode, or network/SSH settings."
        }`,
      });
      return;
    }

    const encryptedConfig = connectionService.encryptConfig(config);
    const doc = await ConnectionModel.create({
      apiKeyId: req.apiKeyId,
      name,
      connectorType: connector_type,
      encryptedConfig,
    });

    const connectionId = doc._id.toString();
    const schemaXml = await connectionService.refreshSchema(
      connectionId,
      req.apiKeyId
    );

    const normalized = normalizeConnectionConfig(connector_type, config);

    res.json({
      id: connectionId,
      name,
      connector_type,
      host: normalized.host || (connector_type === "sqlite" ? "sqlite" : ""),
      port: normalized.port ?? 0,
      database: normalized.database || normalized.connectionUri || "",
      created_at: doc.createdAt.toISOString(),
      schema_xml: schemaXml,
    });
  }
);

connectionsRouter.get(
  "/connections",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const docs = await ConnectionModel.find({
      apiKeyId: req.apiKeyId,
      isActive: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    const connections = docs.map((d) => {
      let host = "";
      let database = "";
      try {
        const cfg = normalizeConnectionConfig(
          d.connectorType as ConnectorType,
          connectionService.decryptConfig(d.encryptedConfig)
        );
        host = cfg.host || (d.connectorType === "sqlite" ? "sqlite" : "");
        database = cfg.database || cfg.connectionUri || "";
      } catch {
        // Key may have rotated in dev
      }
      return {
        id: d._id.toString(),
        name: d.name,
        connector_type: d.connectorType,
        host,
        database,
        created_at: d.createdAt.toISOString(),
        is_active: d.isActive,
      };
    });

    res.json({ connections });
  }
);

connectionsRouter.post(
  "/connections/:connectionId/test",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const connectionId = String(req.params.connectionId);
    try {
      const ok = await connectionService.testConnectionById(
        connectionId,
        req.apiKeyId
      );
      res.json({
        connection_id: connectionId,
        status: ok ? "ok" : "failed",
      });
    } catch {
      res.status(404).json({ detail: "Connection not found" });
    }
  }
);

connectionsRouter.delete(
  "/connections/:connectionId",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    await ConnectionModel.updateOne(
      { _id: req.params.connectionId, apiKeyId: req.apiKeyId },
      { isActive: false }
    );
    res.json({ status: "deleted" });
  }
);
