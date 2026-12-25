// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Boxes } from "lucide-react";
import { afterEach, expect, it, vi } from "vitest";
import { AsyncState, type AsyncQuery } from "./async-state";
import { EmptyState } from "./empty-state";

afterEach(cleanup);
const show = (query: Partial<AsyncQuery<string[]>>) => render(<AsyncState name="jobs" query={{ isPending: false, isError: false, error: null, refetch: vi.fn(), ...query }} skeleton={<p>skeleton</p>} isEmpty={items => !items.length} empty={<EmptyState icon={Boxes} title="No jobs yet"/>}>{items => <p>{items.join()}</p>}</AsyncState>);

it("shows the skeleton, the empty state or the data", () => {
  show({ isPending: true });
  expect(screen.getByText("skeleton")).toBeTruthy();
  cleanup(); show({ data: [] });
  expect(screen.getByRole("heading", { name: "No jobs yet" })).toBeTruthy();
  cleanup(); show({ data: ["a", "b"] });
  expect(screen.getByText("a,b")).toBeTruthy();
});
it("says what failed and retries", async () => {
  const refetch = vi.fn();
  show({ isError: true, error: new Error("Server unreachable"), refetch });
  expect(screen.getByRole("alert").textContent).toContain("Server unreachable");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(refetch).toHaveBeenCalledOnce();
});
it("keeps the data on screen when a refresh fails", () => {
  show({ data: ["a"], isError: true, error: new Error("offline") });
  expect(screen.getByText("a")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("showing the last version received");
});
