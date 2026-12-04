import type { SchemaTable } from "./types";

export function parseSchemaXml(xml: string): SchemaTable[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xml, "text/xml");
  const tables: SchemaTable[] = [];
  for (const tbl of Array.from(doc.querySelectorAll("table"))) {
    const name = tbl.getAttribute("name") || "";
    const columns = Array.from(tbl.querySelectorAll("column")).map((col) => ({
      name: col.getAttribute("name") || "",
      data_type: col.getAttribute("data_type") || "",
    }));
    tables.push({ name, columns });
  }
  return tables;
}

function escapeAttr(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function serializeSchemaXml(tables: SchemaTable[]): string {
  const lines = ["<tables_schema>"];
  for (const table of tables) {
    lines.push(`  <table name="${escapeAttr(table.name)}">`);
    for (const col of table.columns) {
      lines.push(
        `    <column name="${escapeAttr(col.name)}" data_type="${escapeAttr(col.data_type)}" />`
      );
    }
    lines.push("  </table>");
  }
  lines.push("</tables_schema>");
  return lines.join("\n");
}
