import mongoose, { Schema, type InferSchemaType } from "mongoose";

const SchemaCatalogSchema = new Schema({
  connectionId: {
    type: Schema.Types.ObjectId,
    ref: "Connection",
    required: true,
    unique: true,
    index: true,
  },
  schemaXml: { type: String, required: true },
  introspectedAt: { type: Date, default: Date.now },
});

export type SchemaCatalogDoc = InferSchemaType<typeof SchemaCatalogSchema>;

export const SchemaCatalogModel = mongoose.model(
  "SchemaCatalog",
  SchemaCatalogSchema
);
