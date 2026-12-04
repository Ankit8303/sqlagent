import { useState } from "react";
import { createApiKey, listApiKeys, revokeApiKey } from "@/lib/api";
import type { ApiKeyInfo } from "@/lib/types";

interface Props {
  apiKey: string;
  onChange: (key: string) => void;
}

export default function ApiKeyInput({ apiKey, onChange }: Props) {
  const [editing, setEditing] = useState(!apiKey);
  const [draft, setDraft] = useState(apiKey);
  const [creating, setCreating] = useState(false);
  const [managing, setManaging] = useState(false);
  const [keys, setKeys] = useState<ApiKeyInfo[]>([]);
  const [error, setError] = useState("");

  const handleGenerate = async () => {
    setError("");
    setCreating(true);
    try {
      const res = await createApiKey("web-client");
      onChange(res.key);
      setDraft(res.key);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create API key");
    } finally {
      setCreating(false);
    }
  };

  const toggleManage = async () => {
    if (managing) {
      setManaging(false);
      return;
    }
    setError("");
    try {
      const res = await listApiKeys(apiKey);
      setKeys(res.keys);
      setManaging(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load API keys");
    }
  };

  const handleRevoke = async (id: string) => {
    setError("");
    try {
      await revokeApiKey(apiKey, id);
      setKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, is_active: false } : k))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to revoke API key");
    }
  };

  if (!editing && apiKey) {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-background border border-border text-sm font-mono truncate text-muted">
            {apiKey.slice(0, 12)}
            {"•".repeat(8)}
          </div>
          <button
            type="button"
            onClick={() => {
              setDraft(apiKey);
              setEditing(true);
            }}
            className="shrink-0 text-xs text-muted hover:text-foreground transition-colors"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={toggleManage}
            className="shrink-0 text-xs text-muted hover:text-accent transition-colors"
          >
            {managing ? "Hide" : "Keys"}
          </button>
        </div>

        {managing && (
          <div className="p-2 rounded-lg bg-background border border-border space-y-1.5 max-h-36 overflow-y-auto">
            {keys.map((k) => (
              <div
                key={k.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <span className="font-mono text-zinc-300 truncate">
                  {k.key_prefix}… ({k.name})
                </span>
                {k.is_active ? (
                  <button
                    type="button"
                    onClick={() => handleRevoke(k.id)}
                    className="shrink-0 text-[11px] text-muted hover:text-red-400"
                  >
                    Revoke
                  </button>
                ) : (
                  <span className="shrink-0 text-[11px] text-zinc-600">
                    Revoked
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
        {error && <p className="text-xs text-red-400">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) {
            onChange(draft.trim());
            setEditing(false);
          }
        }}
        className="flex gap-2"
      >
        <input
          type="password"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="sk-..."
          aria-label="API Key"
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-background border border-border text-sm font-mono placeholder:text-zinc-600 focus:outline-none focus:border-accent"
        />
        <button
          type="submit"
          className="shrink-0 px-3 py-2 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent/90 transition-colors"
        >
          Save
        </button>
      </form>
      <button
        type="button"
        onClick={handleGenerate}
        disabled={creating}
        className="w-full py-1.5 rounded-lg border border-border text-xs text-muted hover:text-foreground hover:border-zinc-600 disabled:opacity-50 transition-colors"
      >
        {creating ? "Generating..." : "Generate New API Key"}
      </button>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
