import { expect, it } from "vitest";
import { queryPattern } from "./query-pattern.ts";

it.each([
  ["SELECT * FROM users WHERE id = 42", "SELECT * FROM users WHERE id = ?"],
  ["SELECT * FROM users WHERE id = $1", "SELECT * FROM users WHERE id = ?"],
  ["SELECT 1 FROM t1 WHERE name = 'it''s 5'", "SELECT ? FROM t1 WHERE name = ?"],
  ["SELECT * FROM a WHERE id IN (1, 2, 3)", "SELECT * FROM a WHERE id IN (?)"],
  ["INSERT INTO a VALUES (1, 'x'), (2, 'y')", "INSERT INTO a VALUES (?)"],
  ["SELECT 1\n  FROM a /*traceparent='00-1'*/", "SELECT ? FROM a"],
  ["GET cart:1042", "GET cart:?"],
  [
    String.raw`UPDATE a SET note = 'it\'s private' WHERE id = 1`,
    "UPDATE a SET note = ? WHERE id = ?",
  ],
  ["SELECT 'never closed", "SELECT ?"],
  ["SELECT a FROM b WHERE id IN (%s, %s, %s)", "SELECT a FROM b WHERE id IN (?)"],
  ["SELECT a FROM b WHERE id IN (@p1, @p2)", "SELECT a FROM b WHERE id IN (?)"],
  ["SELECT a::text FROM b WHERE id IN (:first, :second)", "SELECT a::text FROM b WHERE id IN (?)"],
])("turns %j into %j", (query, pattern) => {
  expect(queryPattern(query)).toBe(pattern);
});

it("reads double quotes as text only in MySQL", () => {
  const query = 'SELECT "a" FROM b';
  expect(queryPattern(query, "mysql")).toBe("SELECT ? FROM b");
  expect(queryPattern(query, "postgresql")).toBe(query);
});

it("stays fast with a long query", () => {
  const started = performance.now();
  queryPattern("'".repeat(1_000_000));
  queryPattern("/*".repeat(500_000));
  queryPattern("?,".repeat(500_000));

  expect(performance.now() - started).toBeLessThan(500);
});
