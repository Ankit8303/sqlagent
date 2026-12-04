import mongoose, { Schema, type InferSchemaType } from "mongoose";

const ConnectionSchema = new Schema(
  {
    apiKeyId: {
      type: Schema.Types.ObjectId,
      ref: "ApiKey",
      required: true,
      index: true,
    },
    name: { type: String, required: true },
    connectorType: {
      type: String,
      enum: ["postgres", "mysql", "sqlite", "mssql"],
      required: true,
    },
    encryptedConfig: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export type ConnectionDoc = InferSchemaType<typeof ConnectionSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ConnectionModel = mongoose.model("Connection", ConnectionSchema);
