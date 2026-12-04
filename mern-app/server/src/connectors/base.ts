export type ConnectorType = "postgres" | "mysql" | "sqlite" | "mssql";
export type SslMode = "auto" | "disable" | "require" | "verify-full";

export interface ColumnInfo {
  name: string;
  dataType: string;
}

export interface TableInfo {
  name: string;
  columns: ColumnInfo[];
}

export interface SshTunnelConfig {
  enabled?: boolean;
  host: string;
  port?: number;
  username: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
}

export interface DbConnectionConfig {
  connectionUri?: string;
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  password?: string;
  schema_name?: string;
  authToken?: string;
  sslMode?: SslMode;
  sslCaCert?: string;
  queryTimeoutMs?: number;
  ssh?: SshTunnelConfig;
}

export interface DatabaseConnector {
  testConnection(): Promise<boolean>;
  introspectSchema(): Promise<TableInfo[]>;
  executeQuery(
    query: string,
    limit?: number
  ): Promise<{
    message: string;
    results?: Record<string, unknown>[];
    rows_affected?: number;
  }>;
  close(): Promise<void>;
}

function escapeXmlAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function tablesToXml(tables: TableInfo[]): string {
  const lines = ["<tables_schema>"];
  for (const table of tables) {
    lines.push(`  <table name="${escapeXmlAttr(table.name)}">`);
    for (const col of table.columns) {
      lines.push(
        `    <column name="${escapeXmlAttr(col.name)}" data_type="${escapeXmlAttr(col.dataType)}" />`
      );
    }
    lines.push("  </table>");
  }
  lines.push("</tables_schema>");
  return lines.join("\n");
}
