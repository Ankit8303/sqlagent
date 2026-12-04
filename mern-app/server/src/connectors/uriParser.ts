import type { ConnectorType, DbConnectionConfig, SslMode } from "./base.js";

const CLOUD_SSL_HOST_PATTERNS = [
  /\.supabase\.co$/i,
  /\.supabase\.com$/i,
  /\.neon\.tech$/i,
  /\.rds\.amazonaws\.com$/i,
  /\.database\.windows\.net$/i,
  /\.psdb\.cloud$/i,
  /\.aivencloud\.com$/i,
  /\.render\.com$/i,
  /\.rlwy\.net$/i,
  /\.railway\.app$/i,
  /\.cockroachlabs\.cloud$/i,
  /\.tidbcloud\.com$/i,
];

const LOCAL_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "host.docker.internal",
  "postgres",
  "mysql",
  "db",
]);

export function shouldUseSsl(
  host: string | undefined,
  sslMode: SslMode | undefined
): { enabled: boolean; rejectUnauthorized: boolean } {
  const mode = sslMode ?? "auto";
  if (mode === "disable") {
    return { enabled: false, rejectUnauthorized: false };
  }
  if (mode === "require") {
    return { enabled: true, rejectUnauthorized: false };
  }
  if (mode === "verify-full") {
    return { enabled: true, rejectUnauthorized: true };
  }
  // auto mode: enable TLS for known cloud hosts or non-local public hosts
  if (!host) {
    return { enabled: false, rejectUnauthorized: false };
  }
  if (LOCAL_HOSTS.has(host.toLowerCase())) {
    return { enabled: false, rejectUnauthorized: false };
  }
  if (CLOUD_SSL_HOST_PATTERNS.some((re) => re.test(host))) {
    return { enabled: true, rejectUnauthorized: false };
  }
  return { enabled: false, rejectUnauthorized: false };
}

function mapSslParam(param: string | null): SslMode | undefined {
  if (!param) return undefined;
  const val = param.toLowerCase();
  if (val === "disable" || val === "false" || val === "0") return "disable";
  if (val === "verify-full" || val === "verify-ca") return "verify-full";
  if (val === "require" || val === "prefer" || val === "true" || val === "1") {
    return "require";
  }
  return undefined;
}

export function normalizeConnectionConfig(
  connectorType: ConnectorType,
  raw: DbConnectionConfig
): DbConnectionConfig {
  const cfg: DbConnectionConfig = { ...raw };
  const uri = raw.connectionUri?.trim();

  if (connectorType === "sqlite") {
    if (uri) {
      cfg.connectionUri = uri;
    } else if (raw.database) {
      cfg.connectionUri = raw.database.startsWith("file:")
        ? raw.database
        : `file:${raw.database}`;
    }
    return cfg;
  }

  if (!uri) {
    return cfg;
  }

  // Handle standard SQL URLs: postgresql://, postgres://, mysql://, mssql://, sqlserver://
  const normalizedScheme = uri.replace(/^sqlserver:\/\//i, "mssql://");
  const parsed = new URL(normalizedScheme);

  if (!cfg.host && parsed.hostname) {
    cfg.host = parsed.hostname;
  }
  if (!cfg.port && parsed.port) {
    cfg.port = parseInt(parsed.port, 10);
  }
  if (!cfg.user && parsed.username) {
    cfg.user = decodeURIComponent(parsed.username);
  }
  if (!cfg.password && parsed.password) {
    cfg.password = decodeURIComponent(parsed.password);
  }
  if (!cfg.database) {
    const dbPath = parsed.pathname.replace(/^\/+/, "");
    if (dbPath) {
      cfg.database = decodeURIComponent(dbPath);
    }
  }

  const sslFromQuery =
    mapSslParam(parsed.searchParams.get("sslmode")) ??
    mapSslParam(parsed.searchParams.get("ssl")) ??
    mapSslParam(parsed.searchParams.get("encrypt"));
  if ((!cfg.sslMode || cfg.sslMode === "auto") && sslFromQuery) {
    cfg.sslMode = sslFromQuery;
  }

  const schemaParam = parsed.searchParams.get("schema");
  if (!cfg.schema_name && schemaParam) {
    cfg.schema_name = schemaParam;
  }

  return cfg;
}

export function parseSchemaList(rawSchema: string | undefined): string[] {
  if (!rawSchema || !rawSchema.trim()) return ["public"];
  const trimmed = rawSchema.trim();
  if (trimmed === "*") return ["*"];
  return trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}
