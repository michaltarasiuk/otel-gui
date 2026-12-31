import { expect, it } from "vitest";
import { messagePattern } from "./message-pattern.ts";

it("replaces the parts that change between messages", () => {
  expect(messagePattern("Order 1234 not found")).toBe("Order * not found");
  expect(messagePattern("No user ada@example.com")).toBe("No user *");
  expect(messagePattern('Unknown column "total" in 0.5 s')).toBe("Unknown column * in * s");
  expect(messagePattern("Lock 4bf92f3577b34da6a3ce929d0e0e4736 expired")).toBe("Lock * expired");
  expect(messagePattern("Cart 8f14e45f-ceea-467f-a0e6-1d2f3a4b5c6d is empty")).toBe(
    "Cart * is empty",
  );
});

it("keeps ordinary words", () => {
  expect(messagePattern("Can't connect, the server didn't answer")).toBe(
    "Can't connect, the server didn't answer",
  );
});
