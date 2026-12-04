import { Router } from "express";
import mongoose from "mongoose";
import { UsageEventModel } from "../db/models/UsageEvent.js";
import {
  type AuthenticatedRequest,
  requireApiKey,
} from "../middleware/auth.js";

export const usageRouter = Router();

usageRouter.get(
  "/usage",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const rawDays = Number(req.query.days ?? 30);
    const days = Math.min(Math.max(Number.isFinite(rawDays) ? rawDays : 30, 1), 365);
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const rows = await UsageEventModel.aggregate([
      {
        $match: {
          apiKeyId: new mongoose.Types.ObjectId(req.apiKeyId),
          createdAt: { $gte: since },
        },
      },
      {
        $group: {
          _id: {
            day: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
            },
            provider: "$provider",
            model: "$model",
          },
          inputTokens: { $sum: "$inputTokens" },
          outputTokens: { $sum: "$outputTokens" },
          requests: { $sum: 1 },
        },
      },
      { $sort: { "_id.day": -1, "_id.model": 1 } },
    ]);

    res.json({
      usage: rows.map((r) => ({
        day: r._id.day,
        provider: r._id.provider,
        model: r._id.model,
        input_tokens: r.inputTokens,
        output_tokens: r.outputTokens,
        requests: r.requests,
      })),
    });
  }
);

usageRouter.get(
  "/usage/summary",
  requireApiKey,
  async (req: AuthenticatedRequest, res) => {
    const now = new Date();
    const startOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
    );

    const rows = await UsageEventModel.aggregate([
      {
        $match: {
          apiKeyId: new mongoose.Types.ObjectId(req.apiKeyId),
          createdAt: { $gte: startOfMonth },
        },
      },
      {
        $group: {
          _id: null,
          inputTokens: { $sum: "$inputTokens" },
          outputTokens: { $sum: "$outputTokens" },
          totalRequests: { $sum: 1 },
        },
      },
    ]);

    const first = rows[0];
    res.json({
      input_tokens: first?.inputTokens ?? 0,
      output_tokens: first?.outputTokens ?? 0,
      total_requests: first?.totalRequests ?? 0,
      period: "current_month",
    });
  }
);
