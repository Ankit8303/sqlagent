import mongoose, { Schema, type InferSchemaType } from "mongoose";

const UsageEventSchema = new Schema(
  {
    apiKeyId: {
      type: Schema.Types.ObjectId,
      ref: "ApiKey",
      required: true,
      index: true,
    },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    inputTokens: { type: Number, default: 0 },
    outputTokens: { type: Number, default: 0 },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

UsageEventSchema.index({ apiKeyId: 1, createdAt: -1 });

export type UsageEventDoc = InferSchemaType<typeof UsageEventSchema>;

export const UsageEventModel = mongoose.model("UsageEvent", UsageEventSchema);
