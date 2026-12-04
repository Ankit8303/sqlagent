export type ChatMode = "generate" | "explain" | "optimize";
export type InterruptPolicy = "never" | "final" | "always";
export type LLMProvider = "anthropic" | "openai" | "google";

export interface SchemaColumn {
  name: string;
  data_type: string;
}

export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
}

export type DataSource =
  | {
      type: "csv";
      tablesSchemaXml: string;
      tables: SchemaTable[];
    }
  | {
      type: "connection";
      connectionId: string;
      name: string;
      tables: SchemaTable[];
    };

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  sql?: string;
  results?: Record<string, unknown>[];
}

export interface InterruptPrompt {
  query: string;
  purpose?: string;
}

export interface QueryHistoryItem {
  id: string;
  natural_language_query: string;
  generated_sql: string;
  row_count: number;
  is_saved: boolean;
  created_at: string;
}

export interface UsageSummary {
  input_tokens: number;
  output_tokens: number;
  total_requests: number;
  period: string;
}

export type ConnectorType = "postgres" | "mysql" | "sqlite" | "mssql";
export type SslMode = "auto" | "disable" | "require" | "verify-full";

export interface SavedConnection {
  id: string;
  name: string;
  connector_type: ConnectorType;
  host: string;
  database: string;
  created_at: string;
  is_active: boolean;
}

export interface ApiKeyInfo {
  id: string;
  key_prefix: string;
  name: string;
  created_at: string;
  is_active: boolean;
}

export interface DuckDBTableInfo {
  name: string;
  rows: number;
  columns: number;
}
