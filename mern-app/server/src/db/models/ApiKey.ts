import mongoose, { Schema, type InferSchemaType } from "mongoose";

const ApiKeySchema = new Schema(
  {
    keyHash: { type: String, required: true, unique: true, index: true },
    keyPrefix: { type: String, required: true },
    name: { type: String, required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export type ApiKeyDoc = InferSchemaType<typeof ApiKeySchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ApiKeyModel = mongoose.model("ApiKey", ApiKeySchema);
