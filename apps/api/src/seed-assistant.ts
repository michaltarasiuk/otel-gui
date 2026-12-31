import { SpanKind } from "@opentelemetry/api";
import type { SeedSpan } from "./seed.ts";

const MODEL = "claude-sonnet-5-6";
const SCOPE = "shop.assistant";
const INSTRUCTIONS =
  "You help customers of an online shop. Look up the order before you answer. Keep it short.";
const QUESTION = { role: "user", parts: [text("Where is my order 1042? It was due on Monday.")] };
const TOOL_CALL = {
  role: "assistant",
  parts: [{ type: "tool_call", id: "call_1", name: "find_order", arguments: { id: 1042 } }],
};
const ORDER = { id: 1042, status: "shipped", carrier: "DHL", expected: "Thursday" };
const TOOL_RESULT = {
  role: "tool",
  parts: [{ type: "tool_call_response", id: "call_1", response: ORDER }],
};
const ANSWER = {
  role: "assistant",
  parts: [text("It's on its way with DHL and should arrive on Thursday. Sorry about the delay.")],
};

export const ASSISTANT: SeedSpan = {
  name: "POST /assistant",
  service: "web",
  start: 0,
  end: 4210,
  children: [
    { name: "session.verify", service: "web", start: 1.4, end: 9.8 },
    {
      name: "invoke_agent support",
      service: "web",
      scope: SCOPE,
      start: 11,
      end: 4196,
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.name": "support",
        "gen_ai.request.model": MODEL,
        "gen_ai.usage.input_tokens": 1547,
        "gen_ai.usage.output_tokens": 96,
      },
      children: [
        chat(14, 1720, [QUESTION], TOOL_CALL, "tool_call", { input: 702, cached: 0, output: 58 }),
        {
          name: "execute_tool find_order",
          service: "web",
          scope: SCOPE,
          start: 1724,
          end: 1761,
          attributes: {
            "gen_ai.operation.name": "execute_tool",
            "gen_ai.tool.name": "find_order",
            "gen_ai.tool.call.arguments": JSON.stringify({ id: 1042 }),
            "gen_ai.tool.call.result": JSON.stringify(ORDER),
          },
          children: [{ name: "SELECT orders", service: "checkout", start: 1727, end: 1758 }],
        },
        chat(1765, 4192, [QUESTION, TOOL_CALL, TOOL_RESULT], ANSWER, "stop", {
          input: 845,
          cached: 640,
          output: 38,
        }),
      ],
    },
  ],
};

function text(content: string) {
  return { type: "text", content };
}

function chat(
  start: number,
  end: number,
  messages: object[],
  answer: object,
  finishReason: string,
  tokens: { input: number; cached: number; output: number },
): SeedSpan {
  return {
    name: `chat ${MODEL}`,
    service: "web",
    kind: SpanKind.CLIENT,
    scope: SCOPE,
    start,
    end,
    attributes: {
      "gen_ai.operation.name": "chat",
      "gen_ai.provider.name": "anthropic",
      "gen_ai.request.model": MODEL,
      "gen_ai.response.finish_reasons": [finishReason],
      "gen_ai.usage.input_tokens": tokens.input,
      "gen_ai.usage.cache_read.input_tokens": tokens.cached,
      "gen_ai.usage.output_tokens": tokens.output,
      "gen_ai.system_instructions": JSON.stringify([text(INSTRUCTIONS)]),
      "gen_ai.input.messages": JSON.stringify(messages),
      "gen_ai.output.messages": JSON.stringify([answer]),
    },
  };
}
