import fs from "node:fs";
import path from "node:path";
import { ChatAnthropic } from "@langchain/anthropic";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import dotenv from "dotenv";
import { ROOT_DIR } from "../config/env.js";
import type { LLMProvider } from "./state.js";

export interface ModelConfig {
  provider: LLMProvider;
  primaryModel: string;
  secondaryModel?: string;
  maxTokens: number;
}

function readEnvFileKeys(): Record<string, string> {
  const merged: Record<string, string> = {};
  for (const filePath of [
    path.join(ROOT_DIR, ".env"),
    path.join(ROOT_DIR, "server", ".env"),
  ]) {
    if (fs.existsSync(filePath)) {
      Object.assign(merged, dotenv.parse(fs.readFileSync(filePath)));
    }
  }
  return merged;
}

function resolveApiKey(...names: string[]): string {
  for (const name of names) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  const fromFiles = readEnvFileKeys();
  for (const name of names) {
    const val = fromFiles[name]?.trim();
    if (val) return val;
  }
  return "";
}

export function createChatModel(
  provider: LLMProvider,
  modelName: string,
  maxTokens: number
): BaseChatModel {
  switch (provider) {
    case "anthropic": {
      const apiKey = resolveApiKey("ANTHROPIC_API_KEY");
      if (!apiKey) {
        throw new Error("ANTHROPIC_API_KEY is not configured on the server.");
      }
      return new ChatAnthropic({
        model: modelName,
        maxTokens,
        anthropicApiKey: apiKey,
        streaming: true,
      });
    }
    case "openai": {
      const apiKey = resolveApiKey("OPENAI_API_KEY");
      if (!apiKey) {
        throw new Error("OPENAI_API_KEY is not configured on the server.");
      }
      return new ChatOpenAI({
        model: modelName,
        maxTokens,
        apiKey,
        streaming: true,
      });
    }
    case "google": {
      const apiKey = resolveApiKey("GOOGLE_API_KEY", "GEMINI_API_KEY");
      if (!apiKey) {
        throw new Error(
          "GOOGLE_API_KEY (or GEMINI_API_KEY) is not configured in mern-app/.env."
        );
      }
      return new ChatGoogleGenerativeAI({
        model: modelName,
        maxOutputTokens: maxTokens,
        apiKey,
        streaming: true,
      });
    }
  }
}

export function getDefaultModelsForProvider(provider: LLMProvider): {
  primaryModel: string;
  secondaryModel: string;
} {
  switch (provider) {
    case "anthropic":
      return {
        primaryModel: "claude-sonnet-4-20250514",
        secondaryModel: "claude-opus-4-1-20250805",
      };
    case "openai":
      return {
        primaryModel: "gpt-4.1",
        secondaryModel: "gpt-4.1-mini",
      };
    case "google":
      return {
        primaryModel: "gemini-2.5-pro",
        secondaryModel: "gemini-2.5-flash",
      };
  }
}
