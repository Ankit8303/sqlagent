import { useCallback, useState } from "react";
import ChatWindow from "@/components/ChatWindow";
import SetupPanel from "@/components/SetupPanel";
import type { DataSource } from "@/lib/types";

export default function App() {
  const [apiKey, setApiKey] = useState(
    () => localStorage.getItem("sql-agent-api-key") || ""
  );
  const [dataSource, setDataSource] = useState<DataSource | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [refreshToken, setRefreshToken] = useState(0);

  const handleApiKeyChange = useCallback((key: string) => {
    setApiKey(key);
    localStorage.setItem("sql-agent-api-key", key);
  }, []);

  const handleTurnFinished = useCallback(() => {
    setRefreshToken((n) => n + 1);
  }, []);

  return (
    <div className="flex h-full">
      <button
        type="button"
        aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="fixed top-3 left-3 z-50 md:hidden rounded-lg bg-card border border-border p-2 text-muted hover:text-foreground transition-colors"
      >
        {sidebarOpen ? "✕" : "☰"}
      </button>

      <aside
        className={`${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } fixed md:static inset-y-0 left-0 z-40 w-80 border-r border-border bg-card flex flex-col transition-transform md:translate-x-0`}
      >
        <div className="p-4 border-b border-border">
          <h1 className="text-lg font-semibold tracking-tight">SQL Agent</h1>
          <p className="text-xs text-muted mt-0.5">
            MERN + LangGraph.js Text-to-SQL
          </p>
        </div>
        <div className="flex-1 overflow-y-auto">
          <SetupPanel
            apiKey={apiKey}
            refreshToken={refreshToken}
            onApiKeyChange={handleApiKeyChange}
            onDataSourceReady={setDataSource}
          />
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main className="flex-1 flex flex-col min-w-0">
        <ChatWindow
          apiKey={apiKey}
          dataSource={dataSource}
          onTurnFinished={handleTurnFinished}
        />
      </main>
    </div>
  );
}
