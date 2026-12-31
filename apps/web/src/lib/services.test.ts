import { expect, test } from "vitest";
import { rememberServices, serviceClass } from "./services.ts";

test("gives the first five services different colours and then repeats them", () => {
  const services = ["a", "b", "c", "d", "e", "f"];
  rememberServices(services);
  const colours = services.map(serviceClass);

  expect(new Set(colours).size).toBe(5);
  expect(colours[5]).toBe(colours[0]);

  rememberServices(["b", "g"]);
  expect(serviceClass("b")).toBe(colours[1]);
});
