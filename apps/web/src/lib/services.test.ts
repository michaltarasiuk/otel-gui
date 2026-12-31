import { expect, test } from "vitest";
import { rememberServices, serviceClass } from "./services.ts";

test("gives the first five services different colours and keeps them", () => {
  const services = ["a", "f", "k", "p", "u"];
  rememberServices(services);
  const colours = services.map(serviceClass);

  expect(new Set(colours).size).toBe(5);

  rememberServices(["other", ...services]);
  expect(services.map(serviceClass)).toEqual(colours);
  expect(colours).toContain(serviceClass("other"));
});
