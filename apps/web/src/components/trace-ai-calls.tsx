import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { useState } from "react";
import type { ReactNode } from "react";
import { costOf, innermostCalls, readPrices, writePrices } from "#/lib/ai-calls.ts";
import type { AiCall, PriceList, SpanCall, TokenPrices } from "#/lib/ai-calls.ts";
import { cn } from "#/lib/cn.ts";
import { formatCost, formatCount, formatDuration } from "#/lib/format.ts";
import { DataTable } from "./data-table.tsx";
import { Message } from "./page.tsx";

const NO_PRICES: TokenPrices = { input: 0, cached: 0, output: 0 };
const PRICE_FIELDS = [
  { key: "input", label: "Input" },
  { key: "cached", label: "Cached" },
  { key: "output", label: "Output" },
] as const;

interface TraceAiCallsProps {
  calls: SpanCall[];
  selected: string | null;
  onSelect: (spanId: string) => void;
}

export function TraceAiCalls({ calls, selected, onSelect }: TraceAiCallsProps) {
  const [prices, setPrices] = useState(readPrices);

  if (calls.length === 0) {
    return <Message title="No AI calls">No span shown here has called a model or a tool.</Message>;
  }

  const counted = innermostCalls(calls).map(({ call }) => call);
  const costs = counted.map((call) => costOf(call, prices)).filter((cost) => cost !== null);
  const models = [
    ...new Set(
      counted.filter((call) => call.inputTokens + call.outputTokens > 0).map(({ model }) => model),
    ),
  ];

  function changePrices(changed: PriceList) {
    setPrices(changed);
    writePrices(changed);
  }

  return (
    <div className="h-full overflow-auto">
      <AiCallTable>
        <tbody>
          {calls.map(({ node, call }) => (
            <tr
              key={node.value}
              className={cn("relative hover:bg-hover", node.value === selected && "bg-selected")}
            >
              <td className="truncate">
                <button
                  type="button"
                  onClick={() => onSelect(node.value)}
                  className="cursor-default font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-focus"
                >
                  {node.label}
                </button>
              </td>
              <td className="truncate" title={call.model}>
                {call.model}
              </td>
              <Tokens count={call.inputTokens} />
              <Tokens count={call.outputTokens} />
              <td className="text-end">
                {counted.includes(call) && <Cost call={call} prices={prices} />}
              </td>
              <td className="text-end">{formatDuration(node.duration)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td colSpan={2}>Total</td>
            <Tokens count={sum(counted, "inputTokens")} />
            <Tokens count={sum(counted, "outputTokens")} />
            <td className="text-end">
              {costs.length > 0 && formatCost(costs.reduce((total, cost) => total + cost, 0))}
            </td>
            <td />
          </tr>
        </tfoot>
      </AiCallTable>
      {models.length > 0 && (
        <div className="px-3.5 py-2">
          <Prices models={models} prices={prices} onPricesChange={changePrices} />
        </div>
      )}
    </div>
  );
}

export function AiCallTable({ children }: { children: ReactNode }) {
  return (
    <DataTable className="min-w-190">
      <thead>
        <tr>
          <th>Call</th>
          <th className="w-48">Model or tool</th>
          <th className="w-24 text-end">Input</th>
          <th className="w-24 text-end">Output</th>
          <th className="w-28 text-end">Cost</th>
          <th className="w-24 text-end">Duration</th>
        </tr>
      </thead>
      {children}
    </DataTable>
  );
}

function Tokens({ count }: { count: number }) {
  return <td className="text-end">{count > 0 && formatCount(count)}</td>;
}

function Cost({ call, prices }: { call: AiCall; prices: PriceList }) {
  const cost = costOf(call, prices);
  return cost === null ? null : formatCost(cost);
}

interface PricesProps {
  models: string[];
  prices: PriceList;
  onPricesChange: (prices: PriceList) => void;
}

function Prices({ models, prices, onPricesChange }: PricesProps) {
  return (
    <Popover>
      <PopoverTrigger className="underline">Token prices</PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="popup z-30 w-96 smooth-corners rounded-2xl border border-line bg-paper p-4 text-ui text-ink shadow-lg"
      >
        <PopoverTitle className="font-semibold">Prices of a million tokens in dollars</PopoverTitle>
        <p className="mt-0.5 text-muted">
          Copy them from your provider. They stay in this browser.
        </p>
        <table className="mt-2 w-full">
          <thead className="text-small text-muted">
            <tr>
              <th className="font-normal">Model</th>
              {PRICE_FIELDS.map(({ key, label }) => (
                <th key={key} className="w-18 ps-1.5 font-normal">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {models.map((model) => (
              <tr key={model}>
                <td className="max-w-0 truncate" title={model}>
                  {model}
                </td>
                {PRICE_FIELDS.map(({ key, label }) => (
                  <td key={key} className="py-0.75 ps-1.5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      aria-label={`${label} price of ${model}`}
                      defaultValue={prices[model]?.[key] || ""}
                      placeholder="0"
                      onChange={(event) =>
                        onPricesChange({
                          ...prices,
                          [model]: {
                            ...NO_PRICES,
                            ...prices[model],
                            [key]: event.target.valueAsNumber || 0,
                          },
                        })
                      }
                      className="h-6.5 w-full rounded-md border border-field bg-transparent px-1.5 text-end tabular-nums outline-none focus:border-focus"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </PopoverContent>
    </Popover>
  );
}

function sum(calls: AiCall[], key: "inputTokens" | "outputTokens") {
  return calls.reduce((total, call) => total + call[key], 0);
}
