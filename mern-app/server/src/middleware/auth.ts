import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ApiKeyModel } from "../db/models/ApiKey.js";

const CACHE_TTL_MS = 5 * 60 * 1000;
const keyCache = new Map<string, { apiKeyId: string; cachedAt: number }>();

export interface AuthenticatedRequest extends Request {
  apiKeyId?: string;
}

export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey).digest("hex");
}

export function invalidateCachedKeyHash(keyHash: string): void {
  keyCache.delete(keyHash);
}

export async function requireApiKey(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const apiKey = req.header("X-API-Key");
  if (!apiKey) {
    res.status(401).json({ detail: "Missing X-API-Key header" });
    return;
  }

  const keyHash = hashApiKey(apiKey);
  const cached = keyCache.get(keyHash);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    req.apiKeyId = cached.apiKeyId;
    next();
    return;
  }

  const doc = await ApiKeyModel.findOne({ keyHash, isActive: true })
    .select("_id")
    .lean();

  if (!doc) {
    keyCache.delete(keyHash);
    res.status(401).json({ detail: "Invalid API key" });
    return;
  }

  const apiKeyId = doc._id.toString();
  keyCache.set(keyHash, { apiKeyId, cachedAt: Date.now() });
  req.apiKeyId = apiKeyId;
  next();
}
