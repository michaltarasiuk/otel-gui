import { expect, test } from "vitest";
import { withView } from "./saved-views.ts";

test("keeps views sorted and replaces one with the same name", () => {
  const views = [
    { name: "a", filters: {} },
    { name: "c", filters: {} },
  ];

  expect(withView(views, { name: "b", filters: {} }).map(({ name }) => name)).toEqual([
    "a",
    "b",
    "c",
  ]);
  expect(withView(views, { name: "c", filters: { errors: true } })).toEqual([
    { name: "a", filters: {} },
    { name: "c", filters: { errors: true } },
  ]);
});
