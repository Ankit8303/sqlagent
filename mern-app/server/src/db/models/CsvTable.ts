import mongoose, { Schema, type InferSchemaType } from "mongoose";

const CsvColumnSchema = new Schema(
  {
    name: { type: String, required: true },
    dataType: { type: String, required: true },
  },
  { _id: false }
);

const CsvTableSchema = new Schema(
  {
    apiKeyId: {
      type: Schema.Types.ObjectId,
      ref: "ApiKey",
      required: true,
      index: true,
    },
    tableName: { type: String, required: true },
    originalFilename: { type: String, default: "" },
    columns: { type: [CsvColumnSchema], required: true, default: [] },
    rows: { type: Schema.Types.Mixed, required: true, default: [] },
    rowCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

CsvTableSchema.index({ apiKeyId: 1, tableName: 1 }, { unique: true });

export type CsvTableDoc = InferSchemaType<typeof CsvTableSchema>;

export const CsvTableModel = mongoose.model("CsvTable", CsvTableSchema);
