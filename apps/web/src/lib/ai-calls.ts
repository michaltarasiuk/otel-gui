import { findAttribute, formatAttribute } from "./attributes.ts";
import type { Attribute } from "./attributes.ts";
import type { Span } from "./queries.ts";
import type { SpanNode } from "./span-tree.ts";

type AttributeValue = Attribute["value"];

export interface SpanCall {
  node: SpanNode;
  call: AiCall;
}

export interface TokenPrices {
  input: number;
  cached: number;
  output: number;
}

export type PriceList = Record<string, TokenPrices>;

export interface MessagePart {
  kind: "text" | "reasoning" | "tool call" | "tool result" | "other";
  name: string;
  text: string;
}

export interface AiMessage {
  role: string;
  parts: MessagePart[];
}

export interface AiCall {
  operation: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  reportedCost: number | null;
  finishReason: string;
  messages: AiMessage[];
  answer: AiMessage[];
}

const PRICES_KEY = "otel-gui.token-prices";
const PRICED_TOKENS = 1_000_000;
const AI_KEY = /^(?:gen_ai|ai)\./;
const INDEXED_KEY = /^gen_ai\.(prompt|completion)\.(\d+)\.(role|content)$/;
const PART_KINDS: Record<string, MessagePart["kind"]> = {
  text: "text",
  reasoning: "reasoning",
  thinking: "reasoning",
  tool_call: "tool call",
  "tool-call": "tool call",
  tool_use: "tool call",
  tool_call_response: "tool result",
  "tool-result": "tool result",
  tool_result: "tool result",
};

export function aiCallsOf(nodes: Iterable<SpanNode>): SpanCall[] {
  return [...nodes].flatMap((node) => {
    const call = readAiCall(node.span);
    return call ? [{ node, call }] : [];
  });
}

// Agents report the tokens of all the calls they made, so only the innermost calls count.
export function innermostCalls(calls: SpanCall[]) {
  const outer = new Set<SpanNode>();
  for (const { node, call } of calls) {
    if (call.inputTokens + call.outputTokens === 0) continue;
    for (let { parent } = node; parent && !outer.has(parent); { parent } = parent) {
      outer.add(parent);
    }
  }
  return calls.filter(({ node }) => !outer.has(node));
}

export function costOf(call: AiCall, prices: PriceList) {
  if (call.reportedCost !== null) return call.reportedCost;
  const price = prices[call.model];
  if (!price || call.inputTokens + call.outputTokens === 0) return null;

  const { inputTokens, cachedTokens, outputTokens } = call;
  const freshTokens = Math.max(inputTokens - cachedTokens, 0);
  return (
    (freshTokens * price.input + cachedTokens * price.cached + outputTokens * price.output) /
    PRICED_TOKENS
  );
}

export function readPrices(): PriceList {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(PRICES_KEY) ?? "{}");
    return isObject(stored) ? (stored as PriceList) : {};
  } catch {
    return {};
  }
}

export function writePrices(prices: PriceList) {
  localStorage.setItem(PRICES_KEY, JSON.stringify(prices));
}

export function readAiCall({ attributes }: Span): AiCall | null {
  if (!attributes.some(({ key = "" }) => AI_KEY.test(key))) return null;

  const valueOf = new Map(attributes.map(({ key = "", value }) => [key, value]));
  const firstText = (...keys: string[]) =>
    keys.map((key) => findAttribute(attributes, key)).find((text) => text !== "") ?? "";
  const operation = firstText("gen_ai.operation.name", "ai.operationId");
  const cost = firstText("gen_ai.usage.cost");
  const model = firstText("gen_ai.response.model", "gen_ai.request.model", "ai.model.id");
  if (operation === "" && model === "") return null;

  const toolName = firstText("gen_ai.tool.name", "ai.toolCall.name");
  const indexed = indexedMessages(attributes);
  const messages = [
    ...toMessages(valueOf.get("gen_ai.system_instructions"), "system"),
    ...toMessages(
      valueOf.get("gen_ai.input.messages") ??
        valueOf.get("ai.prompt.messages") ??
        valueOf.get("gen_ai.prompt") ??
        valueOf.get("ai.prompt"),
      "user",
    ),
    ...indexed.prompt,
    ...toolMessage(
      "tool call",
      toolName,
      firstText("gen_ai.tool.call.arguments", "ai.toolCall.args"),
    ),
  ];
  const answer = [
    ...toMessages(
      valueOf.get("gen_ai.output.messages") ??
        valueOf.get("gen_ai.completion") ??
        valueOf.get("ai.response.text"),
      "assistant",
    ),
    ...toMessages(valueOf.get("ai.response.toolCalls"), "assistant"),
    ...indexed.completion,
    ...toolMessage(
      "tool result",
      toolName,
      firstText("gen_ai.tool.call.result", "ai.toolCall.result"),
    ),
  ];

  return {
    operation,
    model: model || toolName,
    provider: firstText("gen_ai.provider.name", "gen_ai.system", "ai.model.provider"),
    inputTokens: Number(
      firstText("gen_ai.usage.input_tokens", "gen_ai.usage.prompt_tokens", "ai.usage.promptTokens"),
    ),
    outputTokens: Number(
      firstText(
        "gen_ai.usage.output_tokens",
        "gen_ai.usage.completion_tokens",
        "ai.usage.completionTokens",
      ),
    ),
    cachedTokens: Number(
      firstText("gen_ai.usage.cache_read.input_tokens", "ai.usage.cachedInputTokens"),
    ),
    reportedCost: cost === "" ? null : Number(cost),
    finishReason: firstText(
      "gen_ai.response.finish_reasons",
      "ai.response.finishReason",
    ).replaceAll(/[[\]]/g, ""),
    messages,
    answer,
  };
}

function toMessages(value: AttributeValue, defaultRole: string): AiMessage[] {
  const content = toPlain(value);
  if (content === undefined || content === "") return [];

  const items = isObject(content) && Array.isArray(content.messages) ? content.messages : content;
  if (!Array.isArray(items)) return [{ role: defaultRole, parts: toParts(items) }];
  const areMessages = items.every((item) => isObject(item) && "role" in item);
  return areMessages
    ? items.map(({ role, parts, content: own }) => ({
        role: String(role),
        parts: toParts(parts ?? own),
      }))
    : [{ role: defaultRole, parts: items.flatMap(toParts) }];
}

function toParts(content: unknown): MessagePart[] {
  if (Array.isArray(content)) return content.flatMap(toParts);
  if (!isObject(content)) return [{ kind: "text", name: "", text: toText(content) }];

  const { type, name, toolName } = content;
  const body =
    content.content ??
    content.text ??
    content.arguments ??
    content.args ??
    content.input ??
    content.response ??
    content.result ??
    content.output ??
    content;
  return [
    {
      kind: PART_KINDS[String(type)] ?? "other",
      name: String(name ?? toolName ?? ""),
      text: toText(body),
    },
  ];
}

function toolMessage(kind: MessagePart["kind"], name: string, text: string): AiMessage[] {
  return text === "" ? [] : [{ role: "tool", parts: [{ kind, name, text: toText(parse(text)) }] }];
}

function indexedMessages(attributes: Attribute[]) {
  const found: Record<"prompt" | "completion", Map<string, AiMessage>> = {
    prompt: new Map(),
    completion: new Map(),
  };
  for (const { key = "", value } of attributes) {
    const [, side, index, field] = INDEXED_KEY.exec(key) ?? [];
    if ((side !== "prompt" && side !== "completion") || index === undefined) continue;
    const message = found[side].get(index) ?? { role: "assistant", parts: [] };
    if (field === "role") message.role = formatAttribute(value);
    else message.parts = toParts(toPlain(value));
    found[side].set(index, message);
  }
  return {
    prompt: [...found.prompt.values()],
    completion: [...found.completion.values()],
  };
}

function toPlain(value: AttributeValue): unknown {
  if (value?.arrayValue) {
    return (value.arrayValue.values ?? []).map(toPlain);
  } else if (value?.kvlistValue) {
    return Object.fromEntries(
      (value.kvlistValue.values ?? []).map((item) => [item.key, toPlain(item.value)]),
    );
  } else {
    return value?.stringValue === undefined
      ? Object.values(value ?? {})[0]
      : parse(value.stringValue);
  }
}

function parse(text: string): unknown {
  if (!/^\s*[[{]/.test(text)) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toText(content: unknown) {
  return typeof content === "string" ? content : (JSON.stringify(content, null, 2) ?? "");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
