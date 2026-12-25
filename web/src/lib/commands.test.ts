import { expect, it } from "vitest";
import { matchCommands } from "./commands";

const names = ["nightly training", "Train vision", "vision export", "cleanup"];
const find = (query: string, limit?: number) => matchCommands(names, query, item => item, limit);

it("matches every word in any order and puts names that start with the text first", () => {
  expect(find("train")).toEqual(["Train vision", "nightly training"]);
  expect(find("vision tr")).toEqual(["Train vision"]);
  expect(find("missing")).toEqual([]);
});
it("lists everything without a query, up to the limit", () => {
  expect(find("  ")).toEqual(names);
  expect(find("", 2)).toEqual(names.slice(0, 2));
});
