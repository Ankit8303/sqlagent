import mongoose, { Schema, type InferSchemaType } from "mongoose";

const QueryHistorySchema = new Schema(
  {
    apiKeyId: {
      type: Schema.Types.ObjectId,
      ref: "ApiKey",
      required: true,
      index: true,
    },
    connectionId: {
      type: Schema.Types.ObjectId,
      ref: "Connection",
      required: false,
      index: true,
    },
    threadId: { type: String, required: true },
    naturalLanguageQuery: { type: String, required: true },
    generatedSql: { type: String, required: true },
    rowCount: { type: Number, default: 0 },
    isSaved: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

QueryHistorySchema.index({ apiKeyId: 1, connectionId: 1, createdAt: -1 });

export type QueryHistoryDoc = InferSchemaType<typeof QueryHistorySchema>;

export const QueryHistoryModel = mongoose.model(
  "QueryHistory",
  QueryHistorySchema
);
