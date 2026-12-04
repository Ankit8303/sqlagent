import { useState } from "react";
import type { SchemaTable } from "@/lib/types";

interface Props {
  tables: SchemaTable[];
  onDropTable?: (name: string) => void;
}

export default function SchemaViewer({ tables, onDropTable }: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (!tables.length) return null;

  const toggle = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  return (
    <div className="space-y-1">
      <p className="text-xs text-muted font-medium uppercase tracking-wider mb-2">
        Tables ({tables.length})
      </p>
      {tables.map((table) => (
        <div key={table.name}>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggle(table.name)}
              className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-md text-sm text-left hover:bg-background/50 transition-colors"
            >
              <svg
                className={`w-3 h-3 text-muted transition-transform shrink-0 ${
                  expanded.has(table.name) ? "rotate-90" : ""
                }`}
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path
                  fillRule="evenodd"
                  d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
                  clipRule="evenodd"
                />
              </svg>
              <span className="font-mono text-xs truncate">{table.name}</span>
              <span className="ml-auto text-xs text-muted">
                {table.columns.length}
              </span>
            </button>
            {onDropTable && (
              <button
                type="button"
                title={`Drop ${table.name}`}
                aria-label={`Drop ${table.name}`}
                onClick={() => onDropTable(table.name)}
                className="px-1.5 py-1 text-[11px] text-muted hover:text-red-400 transition-colors"
              >
                ✕
              </button>
            )}
          </div>
          {expanded.has(table.name) && (
            <div className="ml-5 mb-1 space-y-0.5">
              {table.columns.map((col) => (
                <div
                  key={col.name}
                  className="flex items-center justify-between px-2 py-1 text-xs"
                >
                  <span className="font-mono text-zinc-300 truncate">
                    {col.name}
                  </span>
                  <span className="text-muted shrink-0 ml-2">
                    {col.data_type}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
