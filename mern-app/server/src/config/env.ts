import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, "../../..");

dotenv.config({ path: path.join(ROOT_DIR, ".env") });
dotenv.config({ path: path.join(ROOT_DIR, "server", ".env") });

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8000),
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  MONGODB_URI: z
    .string()
    .min(1, "MONGODB_URI is required")
    .default("mongodb://127.0.0.1:27017/text_to_sql"),
  ENCRYPTION_KEY: z.string().optional().default(""),
  DEFAULT_LLM_PROVIDER: z
    .enum(["anthropic", "openai", "google"])
    .default("anthropic"),
  DEFAULT_PRIMARY_MODEL: z.string().default("claude-sonnet-4-20250514"),
  DEFAULT_SECONDARY_MODEL: z.string().default("claude-opus-4-1-20250805"),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  GOOGLE_API_KEY: z.string().optional().default(""),
  GEMINI_API_KEY: z.string().optional().default(""),
  LANGSMITH_TRACING: z.string().optional().default("false"),
  LANGSMITH_ENDPOINT: z
    .string()
    .optional()
    .default("https://api.smith.langchain.com"),
  LANGSMITH_API_KEY: z.string().optional().default(""),
  LANGSMITH_PROJECT: z.string().optional().default(""),
});

export type Env = z.infer<typeof EnvSchema>;

const parsed = EnvSchema.parse(process.env);

let resolvedEncryptionKey: Buffer;
if (parsed.ENCRYPTION_KEY) {
  const raw = parsed.ENCRYPTION_KEY.trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    resolvedEncryptionKey = Buffer.from(raw, "hex");
  } else {
    const buf = Buffer.from(raw, "base64");
    if (buf.length !== 32) {
      throw new Error(
        "ENCRYPTION_KEY must be a 64-char hex string or base64-encoded 32-byte key."
      );
    }
    resolvedEncryptionKey = buf;
  }
} else if (parsed.NODE_ENV === "production") {
  throw new Error(
    "ENCRYPTION_KEY must be set in production. Generate one with: " +
      'node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );
} else {
  resolvedEncryptionKey = crypto.randomBytes(32);
  console.warn(
    "[warn] No ENCRYPTION_KEY set. Using ephemeral key — stored DB connections will not decrypt after restart."
  );
}

const extraVercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "",
  process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "",
].filter(Boolean);

const corsOrigins = Array.from(
  new Set([
    ...parsed.CORS_ORIGINS.split(",")
      .map((o) => o.trim())
      .filter(Boolean),
    ...extraVercelOrigins,
  ])
);

export const env = {
  ...parsed,
  isProduction: parsed.NODE_ENV === "production",
  corsOrigins,
  encryptionKey: resolvedEncryptionKey,
  promptsDir: path.join(ROOT_DIR, "prompts"),
};
