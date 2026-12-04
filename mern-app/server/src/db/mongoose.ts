import { MongoClient } from "mongodb";
import mongoose from "mongoose";
import { env } from "../config/env.js";

let mongoClient: MongoClient | null = null;

export async function connectMongo(): Promise<{
  mongoose: typeof mongoose;
  mongoClient: MongoClient;
}> {
  await mongoose.connect(env.MONGODB_URI);
  mongoClient = mongoose.connection.getClient() as unknown as MongoClient;
  return { mongoose, mongoClient };
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
  mongoClient = null;
}

export function getMongoClient(): MongoClient {
  if (!mongoClient) {
    throw new Error("MongoDB is not connected.");
  }
  return mongoClient;
}
