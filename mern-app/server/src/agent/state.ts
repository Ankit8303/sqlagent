import type { BaseMessage } from "@langchain/core/messages";
import { Annotation, messagesStateReducer } from "@langchain/langgraph";
import type { ChatMode, SqlDialect } from "./prompts.js";

export type InterruptPolicy = "never" | "final" | "always";
export type LLMProvider = "anthropic" | "openai" | "google";

export const ChatGraphAnnotation = Annotation.Root({
  messages: Annotation<BaseMessage[]>({
    reducer: messagesStateReducer,
    default: () => [],
  }),
  connectionId: Annotation<string | null>({
    reducer: (_, next) => next,
    default: () => null,
  }),
  apiKeyId: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  threadId: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  naturalLanguageQuery: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
  interruptPolicy: Annotation<InterruptPolicy>({
    reducer: (_, next) => next,
    default: () => "never",
  }),
  mode: Annotation<ChatMode>({
    reducer: (_, next) => next,
    default: () => "generate",
  }),
  dialect: Annotation<SqlDialect>({
    reducer: (_, next) => next,
    default: () => "duckdb",
  }),
  tablesXml: Annotation<string>({
    reducer: (_, next) => next,
    default: () => "",
  }),
});

export type ChatGraphState = typeof ChatGraphAnnotation.State;
