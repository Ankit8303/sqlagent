import { MongoClient } from "mongodb";
import mongoose from "mongoose";
import { env } from "../config/env.js";

let mongoClient: MongoClient | null = null;
let connectPromise: Promise<{
  mongoose: typeof mongoose;
  mongoClient: MongoClient;
}> | null = null;

export async function connectMongo(): Promise<{
  mongoose: typeof mongoose;
  mongoClient: MongoClient;
}> {
  if (mongoose.connection.readyState === 1 && mongoClient) {
    return { mongoose, mongoClient };
  }

  if (!connectPromise) {
    connectPromise = mongoose
      .connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 10000,
      })
      .then(() => {
        mongoClient = mongoose.connection.getClient() as unknown as MongoClient;
        return { mongoose, mongoClient };
      })
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }

  return connectPromise;
}

export async function disconnectMongo(): Promise<void> {
  connectPromise = null;
  await mongoose.disconnect();
  mongoClient = null;
}

export function getMongoClient(): MongoClient {
  if (!mongoClient) {
    throw new Error("MongoDB is not connected.");
  }
  return mongoClient;
}
