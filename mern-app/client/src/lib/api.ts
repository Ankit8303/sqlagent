import type {
  ApiKeyInfo,
  ConnectorType,
  DuckDBTableInfo,
  QueryHistoryItem,
  SavedConnection,
  SslMode,
  UsageSummary,
} from "./types";

const API_BASE =
  import.meta.env.VITE_API_URL?.replace(/\/$/, "") || "/v1/api";

async function requestJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, init);
  if (!res.ok) {
    let msg =
      res.status === 413
        ? "Upload too large (Vercel limits request bodies to 4.5 MB)."
        : `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (typeof errBody?.detail === "string") {
        msg = errBody.detail;
      } else if (errBody?.detail) {
        msg = JSON.stringify(errBody.detail);
      }
    } catch {
      // ignore JSON parse failure
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export function getChatStreamUrl(userId: string, threadId: string): string {
  return `${API_BASE}/stream/${userId}/${threadId}`;
}

export function getChatResumeUrl(userId: string, threadId: string): string {
  return `${API_BASE}/stream/${userId}/${threadId}/resume`;
}

export async function createApiKey(name: string): Promise<{
  id: string;
  key: string;
  key_prefix: string;
  name: string;
  created_at: string;
}> {
  return requestJson("/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });
}

export async function listApiKeys(
  apiKey: string
): Promise<{ keys: ApiKeyInfo[] }> {
  return requestJson("/keys", {
    headers: { "X-API-Key": apiKey },
  });
}

export async function revokeApiKey(
  apiKey: string,
  keyId: string
): Promise<{ status: string }> {
  return requestJson(`/keys/${keyId}`, {
    method: "DELETE",
    headers: { "X-API-Key": apiKey },
  });
}

export async function uploadCsv(
  apiKey: string,
  files: File[]
): Promise<{ status: string; tables: string[]; tables_schema_xml: string }> {
  const form = new FormData();
  for (const file of files) {
    form.append("files", file);
  }
  return requestJson("/data/upload", {
    method: "POST",
    headers: { "X-API-Key": apiKey },
    body: form,
  });
}

export async function listDuckDBTables(
  apiKey: string
): Promise<{ tables: DuckDBTableInfo[]; total_tables: number }> {
  return requestJson("/data/tables", {
    headers: { "X-API-Key": apiKey },
  });
}

export async function dropDuckDBTable(
  apiKey: string,
  tableName: string
): Promise<{ status: string; message: string }> {
  return requestJson(`/data/tables/${encodeURIComponent(tableName)}`, {
    method: "DELETE",
    headers: { "X-API-Key": apiKey },
  });
}

export async function clearDuckDBTables(
  apiKey: string
): Promise<{ status: string; dropped_tables: string[]; count: number }> {
  return requestJson("/data/tables", {
    method: "DELETE",
    headers: { "X-API-Key": apiKey },
  });
}

export async function createConnection(
  apiKey: string,
  payload: {
    name: string;
    connector_type: ConnectorType;
    config: {
      connectionUri?: string;
      host?: string;
      port?: number;
      database?: string;
      user?: string;
      password?: string;
      schema_name?: string;
      authToken?: string;
      sslMode?: SslMode;
      ssh?: {
        enabled?: boolean;
        host: string;
        port?: number;
        username: string;
        password?: string;
        privateKey?: string;
      };
    };
  }
): Promise<{
  id: string;
  name: string;
  connector_type: ConnectorType;
  schema_xml: string;
}> {
  return requestJson("/connections", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": apiKey,
    },
    body: JSON.stringify(payload),
  });
}

export async function listConnections(
  apiKey: string
): Promise<{ connections: SavedConnection[] }> {
  return requestJson("/connections", {
    headers: { "X-API-Key": apiKey },
  });
}

export async function getConnectionCatalog(
  apiKey: string,
  connectionId: string
): Promise<{ connection_id: string; schema_xml: string }> {
  return requestJson(`/connections/${connectionId}/catalog`, {
    headers: { "X-API-Key": apiKey },
  });
}

export async function refreshConnectionCatalog(
  apiKey: string,
  connectionId: string
): Promise<{ connection_id: string; schema_xml: string; status: string }> {
  return requestJson(`/connections/${connectionId}/catalog/refresh`, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
  });
}

export async function testConnection(
  apiKey: string,
  connectionId: string
): Promise<{ connection_id: string; status: "ok" | "failed" }> {
  return requestJson(`/connections/${connectionId}/test`, {
    method: "POST",
    headers: { "X-API-Key": apiKey },
  });
}

export async function deleteConnection(
  apiKey: string,
  connectionId: string
): Promise<{ status: string }> {
  return requestJson(`/connections/${connectionId}`, {
    method: "DELETE",
    headers: { "X-API-Key": apiKey },
  });
}

export async function getQueryHistory(
  apiKey: string,
  connectionId: string
): Promise<{ history: QueryHistoryItem[] }> {
  return requestJson(`/connections/${connectionId}/history?limit=25`, {
    headers: { "X-API-Key": apiKey },
  });
}

export async function saveHistoryQuery(
  apiKey: string,
  connectionId: string,
  queryId: string
): Promise<{ status: string }> {
  return requestJson(
    `/connections/${connectionId}/history/${queryId}/save`,
    {
      method: "POST",
      headers: { "X-API-Key": apiKey },
    }
  );
}

export async function getUsageSummary(apiKey: string): Promise<UsageSummary> {
  return requestJson("/usage/summary", {
    headers: { "X-API-Key": apiKey },
  });
}
