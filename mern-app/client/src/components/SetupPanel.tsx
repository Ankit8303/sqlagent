import { useEffect, useState } from "react";
import {
  clearDuckDBTables,
  dropDuckDBTable,
  getQueryHistory,
  getUsageSummary,
  refreshConnectionCatalog,
  saveHistoryQuery,
  testConnection,
} from "@/lib/api";
import { parseSchemaXml, serializeSchemaXml } from "@/lib/schemaXml";
import type { DataSource, QueryHistoryItem, UsageSummary } from "@/lib/types";
import ApiKeyInput from "./ApiKeyInput";
import ConnectionForm from "./ConnectionForm";
import CsvUpload from "./CsvUpload";
import SchemaViewer from "./SchemaViewer";

interface Props {
  apiKey: string;
  refreshToken: number;
  onApiKeyChange: (key: string) => void;
  onDataSourceReady: (ds: DataSource | null) => void;
}

type Tab = "csv" | "database";

export default function SetupPanel({
  apiKey,
  refreshToken,
  onApiKeyChange,
  onDataSourceReady,
}: Props) {
  const [tab, setTab] = useState<Tab>("csv");
  const [dataSource, setDataSource] = useState<DataSource | null>(null);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [history, setHistory] = useState<QueryHistoryItem[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [busyAction, setBusyAction] = useState(false);

  useEffect(() => {
    if (!apiKey) return;
    let active = true;
    getUsageSummary(apiKey)
      .then((res) => {
        if (active) setUsage(res);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiKey, refreshToken]);

  useEffect(() => {
    if (!apiKey || !dataSource) return;
    let active = true;
    const connKey =
      dataSource.type === "connection" ? dataSource.connectionId : "csv";
    getQueryHistory(apiKey, connKey)
      .then((res) => {
        if (active) setHistory(res.history);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [apiKey, dataSource, refreshToken]);

  const visibleUsage = apiKey ? usage : null;
  const visibleHistory = apiKey && dataSource ? history : [];

  const handleDataSource = (ds: DataSource) => {
    setStatusMsg("");
    setDataSource(ds);
    onDataSourceReady(ds);
  };

  const handleReset = () => {
    setStatusMsg("");
    setDataSource(null);
    onDataSourceReady(null);
  };

  const handleRefreshSchema = async () => {
    if (!dataSource || dataSource.type !== "connection") return;
    setBusyAction(true);
    setStatusMsg("");
    try {
      const res = await refreshConnectionCatalog(
        apiKey,
        dataSource.connectionId
      );
      const updated: DataSource = {
        ...dataSource,
        tables: parseSchemaXml(res.schema_xml),
      };
      setDataSource(updated);
      onDataSourceReady(updated);
      setStatusMsg("Schema refreshed");
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Refresh failed");
    } finally {
      setBusyAction(false);
    }
  };

  const handleTestActive = async () => {
    if (!dataSource || dataSource.type !== "connection") return;
    setBusyAction(true);
    setStatusMsg("");
    try {
      const res = await testConnection(apiKey, dataSource.connectionId);
      setStatusMsg(
        res.status === "ok" ? "Connection OK" : "Connection check failed"
      );
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusyAction(false);
    }
  };

  const handleDropCsvTable = async (tableName: string) => {
    if (!dataSource || dataSource.type !== "csv") return;
    setBusyAction(true);
    setStatusMsg("");
    try {
      await dropDuckDBTable(apiKey, tableName);
      const remaining = dataSource.tables.filter((t) => t.name !== tableName);
      if (remaining.length === 0) {
        handleReset();
      } else {
        const updated: DataSource = {
          type: "csv",
          tables: remaining,
          tablesSchemaXml: serializeSchemaXml(remaining),
        };
        setDataSource(updated);
        onDataSourceReady(updated);
      }
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Failed to drop table");
    } finally {
      setBusyAction(false);
    }
  };

  const handleClearCsvTables = async () => {
    setBusyAction(true);
    setStatusMsg("");
    try {
      await clearDuckDBTables(apiKey);
      handleReset();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : "Failed to clear tables");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveQuery = async (item: QueryHistoryItem) => {
    if (!dataSource) return;
    const connKey =
      dataSource.type === "connection" ? dataSource.connectionId : "csv";
    await saveHistoryQuery(apiKey, connKey, item.id);
    setHistory((prev) =>
      prev.map((h) => (h.id === item.id ? { ...h, is_saved: true } : h))
    );
  };

  const tabCls = (t: Tab) =>
    `flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
      tab === t
        ? "bg-background text-foreground shadow-sm"
        : "text-muted hover:text-foreground"
    }`;

  return (
    <div className="p-4 space-y-5">
      <section>
        <label className="block text-xs text-muted font-medium uppercase tracking-wider mb-2">
          API Key
        </label>
        <ApiKeyInput apiKey={apiKey} onChange={onApiKeyChange} />
      </section>

      {apiKey && (
        <section>
          <label className="block text-xs text-muted font-medium uppercase tracking-wider mb-2">
            Data Source
          </label>

          {dataSource ? (
            <div>
              <div className="flex items-center justify-between mb-2 gap-2">
                <span className="text-sm text-zinc-300 truncate">
                  {dataSource.type === "csv"
                    ? "CSV uploaded"
                    : dataSource.name}
                </span>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={handleReset}
                  className="text-xs text-muted hover:text-red-400 transition-colors shrink-0"
                >
                  Disconnect
                </button>
              </div>

              <div className="flex flex-wrap gap-2 mb-3">
                {dataSource.type === "connection" ? (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleRefreshSchema}
                      className="px-2 py-1 rounded border border-border text-[11px] text-muted hover:text-foreground hover:border-zinc-600 transition-colors"
                    >
                      Refresh Schema
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleTestActive}
                      className="px-2 py-1 rounded border border-border text-[11px] text-muted hover:text-foreground hover:border-zinc-600 transition-colors"
                    >
                      Test Connection
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleClearCsvTables}
                    className="px-2 py-1 rounded border border-border text-[11px] text-muted hover:text-red-400 hover:border-red-500/40 transition-colors"
                  >
                    Clear All CSV Tables
                  </button>
                )}
              </div>

              {statusMsg && (
                <p className="text-[11px] text-accent mb-2">{statusMsg}</p>
              )}

              <SchemaViewer
                tables={dataSource.tables}
                onDropTable={
                  dataSource.type === "csv" ? handleDropCsvTable : undefined
                }
              />
            </div>
          ) : (
            <>
              <div className="flex gap-1 p-1 bg-background rounded-lg mb-3">
                <button
                  type="button"
                  className={tabCls("csv")}
                  onClick={() => setTab("csv")}
                >
                  Upload CSV
                </button>
                <button
                  type="button"
                  className={tabCls("database")}
                  onClick={() => setTab("database")}
                >
                  Connect DB
                </button>
              </div>

              {tab === "csv" ? (
                <CsvUpload apiKey={apiKey} onUploaded={handleDataSource} />
              ) : (
                <ConnectionForm
                  apiKey={apiKey}
                  onConnected={handleDataSource}
                />
              )}
            </>
          )}
        </section>
      )}

      {visibleUsage && (
        <section className="pt-3 border-t border-border">
          <p className="text-xs text-muted font-medium uppercase tracking-wider mb-2">
            Monthly Usage
          </p>
          <div className="grid grid-cols-3 gap-2 text-center bg-background border border-border rounded-lg p-2.5">
            <div>
              <p className="text-xs text-muted">Calls</p>
              <p className="text-sm font-mono">{visibleUsage.total_requests}</p>
            </div>
            <div>
              <p className="text-xs text-muted">In Tok</p>
              <p className="text-sm font-mono">{visibleUsage.input_tokens}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Out Tok</p>
              <p className="text-sm font-mono">{visibleUsage.output_tokens}</p>
            </div>
          </div>
        </section>
      )}

      {visibleHistory.length > 0 && (
        <section className="pt-3 border-t border-border">
          <p className="text-xs text-muted font-medium uppercase tracking-wider mb-2">
            Recent Queries ({visibleHistory.length})
          </p>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {visibleHistory.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="p-2 rounded-lg bg-background border border-border text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-300 truncate">
                    {item.natural_language_query || "SQL Query"}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSaveQuery(item)}
                    disabled={item.is_saved}
                    className={`shrink-0 text-[11px] ${
                      item.is_saved
                        ? "text-emerald-400"
                        : "text-muted hover:text-accent"
                    }`}
                  >
                    {item.is_saved ? "Saved" : "Save"}
                  </button>
                </div>
                <pre className="font-mono text-[11px] text-muted truncate">
                  {item.generated_sql}
                </pre>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
