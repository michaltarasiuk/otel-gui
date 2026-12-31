import dedent from "dedent";
import { expect, test } from "vitest";
import { setupGuides } from "./setup-guides.ts";

function runCommand(project: string) {
  const { steps } = setupGuides({ address: "127.0.0.1:4318", project }).python;
  return steps.at(-1)?.code;
}

test("sends to the default project without a header", () => {
  expect(runCommand("local")).toBe(
    dedent(String.raw`
      OTEL_SERVICE_NAME=my-service \
        OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:4318 \
        OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \
        opentelemetry-instrument python app.py
    `),
  );
});

test("names another project in a header", () => {
  expect(runCommand("shop")).toContain("OTEL_EXPORTER_OTLP_HEADERS=x-otel-gui-project=shop \\");
});
