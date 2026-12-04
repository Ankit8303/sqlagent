import { Router } from "express";
import { QueryHistoryModel } from "../db/models/QueryHistory.js";
import {
  type AuthenticatedRequest,
  requireApiKey,
} from "../middleware/auth.js";

export const historyRouter = Router();

historyRouter.get(
  "/connections/:connectionId/history",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const rawLimit = Number(req.query.limit ?? 50);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 50, 1), 200);

    const filter: Record<string, unknown> = { apiKeyId: req.apiKeyId };
    if (req.params.connectionId !== "csv") {
      filter.connectionId = req.params.connectionId;
    } else {
      filter.connectionId = { $exists: false };
    }

    const docs = await QueryHistoryModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json({
      history: docs.map((d) => ({
        id: d._id.toString(),
        natural_language_query: d.naturalLanguageQuery,
        generated_sql: d.generatedSql,
        row_count: d.rowCount,
        is_saved: d.isSaved,
        created_at: d.createdAt.toISOString(),
      })),
    });
  }
);

historyRouter.post(
  "/connections/:connectionId/history/:queryId/save",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    await QueryHistoryModel.updateOne(
      {
        _id: req.params.queryId,
        apiKeyId: req.apiKeyId,
      },
      { isSaved: true }
    );
    res.json({ status: "saved" });
  }
);
