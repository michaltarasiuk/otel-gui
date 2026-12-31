import { expect, test } from "vitest";
import { aiCallsOf, costOf, innermostCalls, readAiCall } from "./ai-calls.ts";
import type { Attribute } from "./attributes.ts";
import { testSpan } from "../test/spans.ts";
import { buildSpanTree } from "./span-tree.ts";

function call(values: Record<string, string | number | Attribute["value"]>) {
  return readAiCall({
    ...testSpan("1", null, 0, 1),
    attributes: Object.entries(values).map(([key, value]) => ({
      key,
      value:
        typeof value === "string"
          ? { stringValue: value }
          : typeof value === "number"
            ? { intValue: String(value) }
            : value,
    })),
  });
}

test("reads a chat described with the current conventions", () => {
  expect(
    call({
      "gen_ai.operation.name": "chat",
      "gen_ai.provider.name": "anthropic",
      "gen_ai.request.model": "some-model",
      "gen_ai.usage.input_tokens": 120,
      "gen_ai.usage.output_tokens": 30,
      "gen_ai.response.finish_reasons": { arrayValue: { values: [{ stringValue: "tool_call" }] } },
      "gen_ai.system_instructions": '[{"type":"text","content":"Be brief."}]',
      "gen_ai.input.messages":
        '[{"role":"user","parts":[{"type":"text","content":"Where is my order?"}]}]',
      "gen_ai.output.messages":
        '[{"role":"assistant","parts":[{"type":"tool_call","name":"find_order","arguments":{"id":7}}]}]',
    }),
  ).toEqual({
    operation: "chat",
    provider: "anthropic",
    model: "some-model",
    inputTokens: 120,
    outputTokens: 30,
    cachedTokens: 0,
    reportedCost: null,
    finishReason: "tool_call",
    messages: [
      { role: "system", parts: [{ kind: "text", name: "", text: "Be brief." }] },
      { role: "user", parts: [{ kind: "text", name: "", text: "Where is my order?" }] },
    ],
    answer: [
      {
        role: "assistant",
        parts: [{ kind: "tool call", name: "find_order", text: '{\n  "id": 7\n}' }],
      },
    ],
  });
});

test("reads messages written as numbered attributes", () => {
  const { messages, answer } = call({
    "gen_ai.request.model": "some-model",
    "gen_ai.prompt.0.role": "user",
    "gen_ai.prompt.0.content": "Hi",
    "gen_ai.completion.0.content": "Hello",
  })!;

  expect(messages).toMatchObject([{ role: "user", parts: [{ text: "Hi" }] }]);
  expect(answer).toMatchObject([{ role: "assistant", parts: [{ text: "Hello" }] }]);
});

test("reads calls of the Vercel AI SDK", () => {
  expect(
    call({
      "ai.operationId": "ai.generateText",
      "ai.model.id": "some-model",
      "ai.prompt": '{"messages":[{"role":"user","content":"Hi"}]}',
      "ai.response.text": "Hello",
      "ai.usage.promptTokens": 3,
    }),
  ).toMatchObject({
    inputTokens: 3,
    messages: [{ role: "user", parts: [{ text: "Hi" }] }],
    answer: [{ role: "assistant", parts: [{ text: "Hello" }] }],
  });
});

test("reads a tool that an agent ran", () => {
  expect(
    call({
      "gen_ai.operation.name": "execute_tool",
      "gen_ai.tool.name": "find_order",
      "gen_ai.tool.call.arguments": '{"id":7}',
      "gen_ai.tool.call.result": "shipped",
    }),
  ).toMatchObject({
    model: "find_order",
    messages: [{ role: "tool", parts: [{ kind: "tool call", name: "find_order" }] }],
    answer: [{ role: "tool", parts: [{ kind: "tool result", text: "shipped" }] }],
  });
});

function usage(tokens: number) {
  return {
    attributes: [
      { key: "gen_ai.request.model", value: { stringValue: "some-model" } },
      { key: "gen_ai.usage.input_tokens", value: { intValue: String(tokens) } },
    ],
  };
}

test("counts tokens of an agent once", () => {
  const { nodes } = buildSpanTree([
    testSpan("agent", null, 0, 10, usage(50)),
    testSpan("step", "agent", 0, 10),
    testSpan("first", "step", 0, 4, usage(20)),
    testSpan("second", "step", 5, 9, usage(30)),
  ]);
  const calls = aiCallsOf(nodes.values());

  expect(calls.map(({ node }) => node.value)).toEqual(["agent", "first", "second"]);
  expect(innermostCalls(calls).map(({ node }) => node.value)).toEqual(["first", "second"]);
});

test("calculates the cost from prices, unless the call reports it", () => {
  const prices = { "some-model": { input: 2, cached: 0.5, output: 10 } };
  const used = {
    "gen_ai.request.model": "some-model",
    "gen_ai.usage.input_tokens": 1000,
    "gen_ai.usage.cache_read.input_tokens": 400,
    "gen_ai.usage.output_tokens": 100,
  };

  expect(costOf(call(used)!, prices)).toBeCloseTo(0.0024);
  expect(costOf(call(used)!, {})).toBeNull();
  expect(costOf(call({ ...used, "gen_ai.usage.cost": "0.5" })!, prices)).toBe(0.5);
});

test("ignores other spans and broken JSON", () => {
  expect(call({ "http.route": "/" })).toBeNull();
  expect(
    call({ "gen_ai.request.model": "m", "gen_ai.input.messages": "[{broken" })?.messages,
  ).toMatchObject([{ role: "user", parts: [{ text: "[{broken" }] }]);
});
