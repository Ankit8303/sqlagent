import { rateLimit } from "express-rate-limit";
import type { Request } from "express";
import { hashApiKey } from "./auth.js";

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req: Request): string => {
    const apiKey = req.header("X-API-Key");
    if (apiKey) {
      return hashApiKey(apiKey).slice(0, 16);
    }
    return req.ip || "unknown";
  },
  skip: (req: Request): boolean => req.path.startsWith("/v1/api/health"),
  message: { detail: "Rate limit exceeded" },
});
