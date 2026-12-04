import { useCallback, useState } from "react";
import { uploadCsv } from "@/lib/api";
import { parseSchemaXml } from "@/lib/schemaXml";
import type { DataSource } from "@/lib/types";

interface Props {
  apiKey: string;
  onUploaded: (ds: DataSource) => void;
}

export default function CsvUpload({ apiKey, onUploaded }: Props) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const csvFiles = Array.from(files).filter((f) =>
        f.name.toLowerCase().endsWith(".csv")
      );
      if (!csvFiles.length) {
        setError("Please upload .csv files");
        return;
      }
      setError("");
      setUploading(true);
      try {
        const result = await uploadCsv(apiKey, csvFiles);
        const tables = parseSchemaXml(result.tables_schema_xml);
        onUploaded({
          type: "csv",
          tablesSchemaXml: result.tables_schema_xml,
          tables,
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setUploading(false);
      }
    },
    [apiKey, onUploaded]
  );

  return (
    <div>
      <button
        type="button"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".csv";
          input.multiple = true;
          input.onchange = () => {
            if (input.files?.length) handleFiles(input.files);
          };
          input.click();
        }}
        className={`w-full border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${
          dragging
            ? "border-accent bg-accent/5"
            : "border-border hover:border-zinc-500"
        }`}
      >
        {uploading ? (
          <div className="flex items-center justify-center gap-2 text-muted text-sm">
            <span className="inline-block w-4 h-4 border-2 border-muted border-t-transparent rounded-full animate-spin" />
            Uploading...
          </div>
        ) : (
          <p className="text-sm text-muted">
            Drop CSV files here or <span className="text-accent">browse</span>
          </p>
        )}
      </button>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
