import { useEffect, useState } from "react";
import {
  createConnection,
  deleteConnection,
  getConnectionCatalog,
  listConnections,
  testConnection,
} from "@/lib/api";
import { parseSchemaXml } from "@/lib/schemaXml";
import type {
  ConnectorType,
  DataSource,
  SavedConnection,
  SslMode,
} from "@/lib/types";

interface Props {
  apiKey: string;
  onConnected: (ds: DataSource) => void;
}

const DEFAULT_PORTS: Record<ConnectorType, string> = {
  postgres: "5432",
  mysql: "3306",
  mssql: "1433",
  sqlite: "",
};

const URI_PLACEHOLDERS: Record<ConnectorType, string> = {
  postgres:
    "postgresql://postgres.[ref]:[password]@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require",
  mysql: "mysql://user:password@host:3306/database?ssl=true",
  mssql: "mssql://user:password@server.database.windows.net:1433/mydb",
  sqlite: "file:/path/to/local.db  or  libsql://your-db.turso.io",
};

export default function ConnectionForm({ apiKey, onConnected }: Props) {
  const [connType, setConnType] = useState<ConnectorType>("postgres");
  const [useUri, setUseUri] = useState(true);
  const [connectionUri, setConnectionUri] = useState("");
  const [name, setName] = useState("");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5432");
  const [database, setDatabase] = useState("");
  const [user, setUser] = useState("");
  const [password, setPassword] = useState("");
  const [schema, setSchema] = useState("public");
  const [authToken, setAuthToken] = useState("");
  const [sslMode, setSslMode] = useState<SslMode>("auto");

  const [useSsh, setUseSsh] = useState(false);
  const [sshHost, setSshHost] = useState("");
  const [sshPort, setSshPort] = useState("22");
  const [sshUser, setSshUser] = useState("");
  const [sshPassword, setSshPassword] = useState("");
  const [sshPrivateKey, setSshPrivateKey] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<SavedConnection[]>([]);
  const [testStatus, setTestStatus] = useState<Record<string, "ok" | "failed">>(
    {}
  );

  useEffect(() => {
    let active = true;
    listConnections(apiKey)
      .then((res) => {
        if (active) setSaved(res.connections);
      })
      .catch(() => {
        // Ignore initial list failure
      });
    return () => {
      active = false;
    };
  }, [apiKey]);

  const handleSelectSaved = async (conn: SavedConnection) => {
    setError("");
    setLoading(true);
    try {
      const cat = await getConnectionCatalog(apiKey, conn.id);
      onConnected({
        type: "connection",
        connectionId: conn.id,
        name: conn.name,
        tables: parseSchemaXml(cat.schema_xml),
      });
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to load saved connection"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleTestSaved = async (connectionId: string) => {
    setError("");
    try {
      const res = await testConnection(apiKey, connectionId);
      setTestStatus((prev) => ({ ...prev, [connectionId]: res.status }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection test failed");
    }
  };

  const handleDeleteSaved = async (connectionId: string) => {
    setError("");
    try {
      await deleteConnection(apiKey, connectionId);
      setSaved((prev) => prev.filter((c) => c.id !== connectionId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete connection");
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const connName = name || `${connType} connection`;
      const config =
        connType === "sqlite"
          ? {
              connectionUri: connectionUri.trim() || undefined,
              database: !connectionUri.trim() ? database.trim() : undefined,
              authToken: authToken.trim() || undefined,
            }
          : {
              ...(useUri
                ? { connectionUri: connectionUri.trim() }
                : {
                    host: host.trim(),
                    port: parseInt(port, 10),
                    database: database.trim(),
                    user: user.trim(),
                    password,
                  }),
              ...(connType === "postgres" || connType === "mssql"
                ? { schema_name: schema.trim() || undefined }
                : {}),
              sslMode,
              ...(useSsh && sshHost.trim() && sshUser.trim()
                ? {
                    ssh: {
                      enabled: true,
                      host: sshHost.trim(),
                      port: parseInt(sshPort, 10) || 22,
                      username: sshUser.trim(),
                      ...(sshPassword ? { password: sshPassword } : {}),
                      ...(sshPrivateKey.trim()
                        ? { privateKey: sshPrivateKey.trim() }
                        : {}),
                    },
                  }
                : {}),
            };

      const result = await createConnection(apiKey, {
        name: connName,
        connector_type: connType,
        config,
      });
      const tables = result.schema_xml ? parseSchemaXml(result.schema_xml) : [];
      onConnected({
        type: "connection",
        connectionId: result.id,
        name: connName,
        tables,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Connection failed");
    } finally {
      setLoading(false);
    }
  };

  const inputCls =
    "w-full px-3 py-2 rounded-lg bg-background border border-border text-sm placeholder:text-zinc-600 focus:outline-none focus:border-accent";

  return (
    <div className="space-y-4">
      {saved.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted">Saved connections</p>
          {saved.map((c) => (
            <div
              key={c.id}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-background border border-border text-xs"
            >
              <button
                type="button"
                disabled={loading}
                onClick={() => handleSelectSaved(c)}
                className="flex-1 min-w-0 text-left hover:text-accent transition-colors truncate"
              >
                <span className="font-medium text-foreground">{c.name}</span>{" "}
                <span className="text-muted font-mono">
                  ({c.connector_type})
                </span>
              </button>
              {testStatus[c.id] && (
                <span
                  className={`text-[10px] font-mono ${
                    testStatus[c.id] === "ok"
                      ? "text-emerald-400"
                      : "text-red-400"
                  }`}
                >
                  {testStatus[c.id]}
                </span>
              )}
              <button
                type="button"
                onClick={() => handleTestSaved(c.id)}
                className="text-[11px] text-muted hover:text-foreground px-1"
              >
                Test
              </button>
              <button
                type="button"
                aria-label={`Delete ${c.name}`}
                onClick={() => handleDeleteSaved(c.id)}
                className="text-[11px] text-muted hover:text-red-400 px-1"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-xs text-muted mb-1">Database Type</label>
          <select
            value={connType}
            onChange={(e) => {
              const t = e.target.value as ConnectorType;
              setConnType(t);
              setPort(DEFAULT_PORTS[t]);
              setSchema(t === "mssql" ? "dbo" : "public");
            }}
            className={inputCls}
          >
            <option value="postgres">
              PostgreSQL (Supabase / Neon / RDS / Docker / Local)
            </option>
            <option value="mysql">MySQL / MariaDB / PlanetScale</option>
            <option value="mssql">MS SQL Server / Azure SQL</option>
            <option value="sqlite">SQLite (Local File) / Turso (libSQL)</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-muted mb-1">
            Name (optional)
          </label>
          <input
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Supabase Prod"
          />
        </div>

        {connType === "sqlite" ? (
          <>
            <div>
              <label className="block text-xs text-muted mb-1">
                File Path or libSQL URL
              </label>
              <input
                className={inputCls}
                value={connectionUri}
                onChange={(e) => setConnectionUri(e.target.value)}
                placeholder={URI_PLACEHOLDERS.sqlite}
                required
              />
            </div>
            <div>
              <label className="block text-xs text-muted mb-1">
                Auth Token (Turso only, optional)
              </label>
              <input
                type="password"
                className={inputCls}
                value={authToken}
                onChange={(e) => setAuthToken(e.target.value)}
                placeholder="eyJ..."
              />
            </div>
          </>
        ) : (
          <>
            <div className="flex gap-1 p-1 bg-background rounded-lg">
              <button
                type="button"
                onClick={() => setUseUri(true)}
                className={`flex-1 py-1.5 text-xs rounded-md transition-colors ${
                  useUri
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                Connection URI
              </button>
              <button
                type="button"
                onClick={() => setUseUri(false)}
                className={`flex-1 py-1.5 text-xs rounded-md transition-colors ${
                  !useUri
                    ? "bg-card text-foreground shadow-sm"
                    : "text-muted hover:text-foreground"
                }`}
              >
                Host / Port Fields
              </button>
            </div>

            {useUri ? (
              <div>
                <label className="block text-xs text-muted mb-1">
                  Connection String / URI
                </label>
                <textarea
                  rows={2}
                  className={`${inputCls} font-mono text-xs`}
                  value={connectionUri}
                  onChange={(e) => setConnectionUri(e.target.value)}
                  placeholder={URI_PLACEHOLDERS[connType]}
                  required
                />
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2">
                    <label className="block text-xs text-muted mb-1">
                      Host
                    </label>
                    <input
                      className={inputCls}
                      value={host}
                      onChange={(e) => setHost(e.target.value)}
                      placeholder="localhost"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">
                      Port
                    </label>
                    <input
                      className={inputCls}
                      value={port}
                      onChange={(e) => setPort(e.target.value)}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-muted mb-1">
                    Database
                  </label>
                  <input
                    className={inputCls}
                    value={database}
                    onChange={(e) => setDatabase(e.target.value)}
                    placeholder="postgres"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs text-muted mb-1">
                      User
                    </label>
                    <input
                      className={inputCls}
                      value={user}
                      onChange={(e) => setUser(e.target.value)}
                      placeholder="readonly"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-muted mb-1">
                      Password
                    </label>
                    <input
                      className={inputCls}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="grid grid-cols-2 gap-2">
              {(connType === "postgres" || connType === "mssql") && (
                <div>
                  <label className="block text-xs text-muted mb-1">
                    Schemas (* or comma)
                  </label>
                  <input
                    className={inputCls}
                    value={schema}
                    onChange={(e) => setSchema(e.target.value)}
                    placeholder="public"
                  />
                </div>
              )}

              <div
                className={
                  connType === "mysql" ? "col-span-2" : undefined
                }
              >
                <label className="block text-xs text-muted mb-1">
                  SSL / TLS
                </label>
                <select
                  value={sslMode}
                  onChange={(e) => setSslMode(e.target.value as SslMode)}
                  className={inputCls}
                >
                  <option value="auto">Auto (cloud TLS)</option>
                  <option value="require">Require TLS</option>
                  <option value="verify-full">Verify CA</option>
                  <option value="disable">Disable</option>
                </select>
              </div>
            </div>

            <div className="pt-1">
              <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={useSsh}
                  onChange={(e) => setUseSsh(e.target.checked)}
                />
                <span>Connect via SSH Tunnel (Bastion)</span>
              </label>

              {useSsh && (
                <div className="mt-2 p-2.5 rounded-lg bg-background border border-border space-y-2">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-2">
                      <input
                        className={inputCls}
                        value={sshHost}
                        onChange={(e) => setSshHost(e.target.value)}
                        placeholder="SSH Host"
                        required
                      />
                    </div>
                    <div>
                      <input
                        className={inputCls}
                        value={sshPort}
                        onChange={(e) => setSshPort(e.target.value)}
                        placeholder="22"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      className={inputCls}
                      value={sshUser}
                      onChange={(e) => setSshUser(e.target.value)}
                      placeholder="SSH User"
                      required
                    />
                    <input
                      type="password"
                      className={inputCls}
                      value={sshPassword}
                      onChange={(e) => setSshPassword(e.target.value)}
                      placeholder="SSH Password (or key)"
                    />
                  </div>
                  <textarea
                    rows={2}
                    className={`${inputCls} font-mono text-[11px]`}
                    value={sshPrivateKey}
                    onChange={(e) => setSshPrivateKey(e.target.value)}
                    placeholder="-----BEGIN OPENSSH PRIVATE KEY----- (optional)"
                  />
                </div>
              )}
            </div>
          </>
        )}

        {error && <p className="text-xs text-red-400">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent/90 disabled:opacity-50 transition-colors"
        >
          {loading ? "Connecting..." : "Connect"}
        </button>
      </form>
    </div>
  );
}
