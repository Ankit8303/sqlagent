import {
  AIMessage,
  AIMessageChunk,
  SystemMessage,
  ToolMessage,
} from "@langchain/core/messages";
import {
  END,
  type LangGraphRunnableConfig,
  START,
  StateGraph,
  getWriter,
  isGraphInterrupt,
} from "@langchain/langgraph";
import { MongoDBSaver } from "@langchain/langgraph-checkpoint-mongodb";
import type { MongoClient } from "mongodb";
import { env } from "../config/env.js";
import { UsageEventModel } from "../db/models/UsageEvent.js";
import {
  createChatModel,
  getDefaultModelsForProvider,
} from "./llmFactory.js";
import { renderSystemPrompt } from "./prompts.js";
import {
  ChatGraphAnnotation,
  type ChatGraphState,
  type LLMProvider,
} from "./state.js";
import { createQueryExecutorTool } from "./tools.js";

export interface LLMRuntimeConfig {
  provider?: LLMProvider;
  primaryModel?: string;
  secondaryModel?: string;
  maxTokens?: number;
}

function extractTextContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => {
      if (typeof part === "string") return part;
      if (
        part &&
        typeof part === "object" &&
        "text" in part &&
        typeof (part as { text?: unknown }).text === "string"
      ) {
        return (part as { text: string }).text;
      }
      return "";
    })
    .join("");
}

export async function createChatGraph(mongoClient: MongoClient) {
  const checkpointer = new MongoDBSaver({ client: mongoClient });
  await checkpointer.setup();

  const queryExecutorSchemaTool = createQueryExecutorTool(() => {
    throw new Error("Schema tool should not be invoked directly");
  });

  async function invokeSingleModel(
    provider: LLMProvider,
    modelName: string,
    maxTokens: number,
    state: ChatGraphState,
    emit: (chunk: unknown) => void
  ): Promise<AIMessage> {
    const model = createChatModel(provider, modelName, maxTokens);
    const bound = model.bindTools!([queryExecutorSchemaTool]);

    const systemPrompt = renderSystemPrompt({
      mode: state.mode,
      tables: state.tablesXml,
      dialect: state.dialect,
    });

    const systemMessage =
      provider === "anthropic"
        ? new SystemMessage({
            content: [
              {
                type: "text",
                text: systemPrompt,
                cache_control: { type: "ephemeral" },
              },
            ],
          })
        : new SystemMessage(systemPrompt);

    const messages = [systemMessage, ...state.messages];
    const stream = await bound.stream(messages);

    let accumulated: AIMessageChunk | undefined;
    let startedText = false;

    for await (const chunk of stream) {
      accumulated = accumulated ? accumulated.concat(chunk) : chunk;
      const textDelta = extractTextContent(chunk.content);
      if (textDelta) {
        if (!startedText) {
          emit({ "block-start": "text" });
          startedText = true;
        }
        emit({ text: textDelta });
      }
    }

    if (startedText) {
      emit({ "block-end": "text" });
    }

    const finalMsg = accumulated
      ? new AIMessage({
          content: accumulated.content,
          tool_calls: accumulated.tool_calls,
          usage_metadata: accumulated.usage_metadata,
          response_metadata: accumulated.response_metadata,
        })
      : new AIMessage("");

    if (finalMsg.tool_calls && finalMsg.tool_calls.length > 0) {
      for (const tc of finalMsg.tool_calls) {
        emit({ "block-start": "tool-input" });
        emit({ "tool-input": JSON.stringify(tc.args) });
        emit({ "block-end": "tool-input" });
      }
    }

    const usage = finalMsg.usage_metadata;
    if (state.apiKeyId && usage) {
      await UsageEventModel.create({
        apiKeyId: state.apiKeyId,
        provider,
        model: modelName,
        inputTokens: usage.input_tokens ?? 0,
        outputTokens: usage.output_tokens ?? 0,
      }).catch((err) => {
        console.warn("[usage] Failed to record token usage:", err);
      });
    }

    return finalMsg;
  }

  async function llmNode(
    state: ChatGraphState,
    config: LangGraphRunnableConfig
  ) {
    const emit = getWriter(config) ?? (() => {});
    const llmCfg = (config.configurable?.llm ?? {}) as LLMRuntimeConfig;
    const provider: LLMProvider = llmCfg.provider ?? env.DEFAULT_LLM_PROVIDER;
    const defaults = getDefaultModelsForProvider(provider);
    const primaryModel =
      llmCfg.primaryModel ??
      (provider === env.DEFAULT_LLM_PROVIDER
        ? env.DEFAULT_PRIMARY_MODEL
        : defaults.primaryModel);
    const secondaryModel =
      llmCfg.secondaryModel ??
      (provider === env.DEFAULT_LLM_PROVIDER
        ? env.DEFAULT_SECONDARY_MODEL
        : defaults.secondaryModel);
    const maxTokens = llmCfg.maxTokens ?? 16384;

    try {
      const response = await invokeSingleModel(
        provider,
        primaryModel,
        maxTokens,
        state,
        emit
      );
      return { messages: [response] };
    } catch (primaryErr) {
      if (!secondaryModel || secondaryModel === primaryModel) {
        throw primaryErr;
      }
      console.warn(
        `[llm] Primary model ${primaryModel} failed, retrying with ${secondaryModel}:`,
        primaryErr
      );
      const fallbackResponse = await invokeSingleModel(
        provider,
        secondaryModel,
        maxTokens,
        state,
        emit
      );
      return { messages: [fallbackResponse] };
    }
  }

  async function toolNode(
    state: ChatGraphState,
    config: LangGraphRunnableConfig
  ) {
    const emit = getWriter(config) ?? (() => {});
    const queryExecutorTool = createQueryExecutorTool(() => state);
    const lastMessage = state.messages[state.messages.length - 1];
    const toolCalls =
      lastMessage instanceof AIMessage ||
      (lastMessage && "tool_calls" in lastMessage)
        ? ((lastMessage as AIMessage).tool_calls ?? [])
        : [];

    const outputs: ToolMessage[] = [];
    for (const tc of toolCalls) {
      emit({ "block-start": "tool-output" });
      let result: string;
      try {
        const raw = await queryExecutorTool.invoke(
          tc.args as { purpose: "intermediate" | "final"; query: string }
        );
        result = typeof raw === "string" ? raw : JSON.stringify(raw);
      } catch (err) {
        if (isGraphInterrupt(err)) {
          throw err;
        }
        result = JSON.stringify({
          error: "ToolExecutionError",
          message: err instanceof Error ? err.message : String(err),
        });
      }
      emit({ "tool-output": result });
      emit({ "block-end": "tool-output" });

      outputs.push(
        new ToolMessage({
          content: result,
          tool_call_id: tc.id ?? `call_${Date.now()}`,
          name: tc.name,
        })
      );
    }

    return { messages: outputs };
  }

  function isToolCall(state: ChatGraphState): "tool" | typeof END {
    const lastMessage = state.messages[state.messages.length - 1];
    if (lastMessage && "tool_calls" in lastMessage) {
      const calls = (lastMessage as AIMessage).tool_calls;
      if (calls && calls.length > 0) {
        return "tool";
      }
    }
    return END;
  }

  const workflow = new StateGraph(ChatGraphAnnotation)
    .addNode("llm", llmNode)
    .addNode("tool", toolNode)
    .addEdge(START, "llm")
    .addConditionalEdges("llm", isToolCall, {
      tool: "tool",
      [END]: END,
    })
    .addEdge("tool", "llm");

  return workflow.compile({ checkpointer });
}
