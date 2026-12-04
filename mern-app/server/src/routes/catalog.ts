import { Router } from "express";
import { connectionService } from "../connectors/service.js";
import {
  type AuthenticatedRequest,
  requireApiKey,
} from "../middleware/auth.js";

export const catalogRouter = Router();

catalogRouter.get(
  "/connections/:connectionId/catalog",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const connectionId = String(req.params.connectionId);
    const cached = await connectionService.getCachedSchema(connectionId);
    if (!cached) {
      res.status(404).json({
        detail: "No cached schema found. Call POST .../catalog/refresh first.",
      });
      return;
    }
    res.json({
      connection_id: connectionId,
      schema_xml: cached,
    });
  }
);

catalogRouter.post(
  "/connections/:connectionId/catalog/refresh",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const connectionId = String(req.params.connectionId);
    try {
      const schemaXml = await connectionService.refreshSchema(
        connectionId,
        req.apiKeyId
      );
      res.json({
        connection_id: connectionId,
        schema_xml: schemaXml,
        status: "refreshed",
      });
    } catch (err) {
      res.status(404).json({
        detail: err instanceof Error ? err.message : "Failed to refresh schema",
      });
    }
  }
);
