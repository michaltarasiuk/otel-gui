import { expect, it } from "vitest";
import { parseQuery } from "./search-query.ts";

it("splits words from attributes", () => {
  expect(parseQuery('  checkout http.route=/orders user="Jan Nowak" ')).toEqual({
    words: ["checkout"],
    attributes: [
      { key: "http.route", value: "/orders" },
      { key: "user", value: "Jan Nowak" },
    ],
  });
});

it("keeps quoted text together", () => {
  expect(parseQuery(String.raw`"WHERE id=$1" sql="FROM \"users\" C:\\temp"`)).toEqual({
    words: ["WHERE id=$1"],
    attributes: [{ key: "sql", value: String.raw`FROM "users" C:\temp` }],
  });
});

it("treats an unfinished attribute as a word", () => {
  expect(parseQuery("http.route=")).toEqual({ words: ["http.route="], attributes: [] });
});
