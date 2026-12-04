import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { ApiKeyModel } from "../db/models/ApiKey.js";
import {
  hashApiKey,
  invalidateCachedKeyHash,
  requireApiKey,
} from "../middleware/auth.js";

export const keysRouter = Router();

const CreateKeySchema = z.object({
  name: z.string().trim().min(1, "Key name is required").max(100),
});

keysRouter.post("/keys", async (req, res) => {
  const parsed = CreateKeySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ detail: parsed.error.issues[0]?.message ?? "Invalid body" });
    return;
  }

  const rawKey = `sk-${crypto.randomBytes(24).toString("base64url")}`;
  const keyHash = hashApiKey(rawKey);
  const keyPrefix = rawKey.slice(0, 8);

  const doc = await ApiKeyModel.create({
    keyHash,
    keyPrefix,
    name: parsed.data.name,
  });

  res.status(201).json({
    id: doc._id.toString(),
    key: rawKey,
    key_prefix: keyPrefix,
    name: doc.name,
    created_at: doc.createdAt.toISOString(),
  });
});

keysRouter.get("/keys", requireApiKey, async (_req, res) => {
  const docs = await ApiKeyModel.find().sort({ createdAt: -1 }).lean();
  res.json({
    keys: docs.map((d) => ({
      id: d._id.toString(),
      key_prefix: d.keyPrefix,
      name: d.name,
      created_at: d.createdAt.toISOString(),
      is_active: d.isActive,
    })),
  });
});

keysRouter.delete("/keys/:keyId", requireApiKey, async (req, res) => {
  const doc = await ApiKeyModel.findByIdAndUpdate(
    req.params.keyId,
    { isActive: false },
    { new: true }
  ).lean();

  if (doc) {
    invalidateCachedKeyHash(doc.keyHash);
  }
  res.json({ status: "revoked" });
});
