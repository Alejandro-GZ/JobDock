// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { knownStatuses, StatusBadge } from "./status-badge";

afterEach(cleanup);
it("shows a readable name and an icon for every status", () => {
  for (const status of [...knownStatuses, "SOMETHING_NEW"]) {
    const badge = render(<StatusBadge status={status}/>).container.querySelector(`[data-status="${status}"]`)!;
    expect(badge.textContent).toMatch(/^[A-Z][a-z ]+$/);
    expect(badge.querySelector("svg")).toBeTruthy();
    cleanup();
  }
});
it("only moves while work is in progress", () => {
  const moving = (status: string) => render(<StatusBadge status={status}/>).container.querySelector(".animate-pulse") !== null;
  expect(moving("RUNNING")).toBe(true); cleanup();
  expect(moving("SUCCEEDED")).toBe(false);
});
