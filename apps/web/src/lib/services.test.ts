import { expect, test } from "vitest";
import { assignColors, serviceClass } from "./services.ts";

test("gives the first five services different colours and keeps them", () => {
  const services = ["a", "f", "k", "p", "u"];
  assignColors(services);
  const colours = services.map(serviceClass);

  expect(new Set(colours).size).toBe(5);

  assignColors(["other", ...services]);
  expect(services.map(serviceClass)).toEqual(colours);
  expect(colours).toContain(serviceClass("other"));
});
