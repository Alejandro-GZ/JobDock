// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/api";
import { widget } from "@/stories/support/data";
import { DataGridWidget, dataGridQuery, formatCell } from "./data-grid-widget";
import { dataTableState } from "./data-table";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
it("maps table state to the existing encoded server query", () => {
  const query = new URLSearchParams(dataGridQuery(dataTableState({ pagination: { pageIndex: 2, pageSize: 25 }, sorting: [{ id: "score", desc: true }], columnFilters: [{ id: "label", value: "a&b=猫" }, { id: "zero", value: "0" }, { id: "empty", value: "" }] })));
  expect(Object.fromEntries(query)).toMatchObject({ limit: "25", offset: "50", sort: "score", order: "desc" });
  expect(query.getAll("search")).toEqual(["label=a&b=猫", "zero=0"]);
  expect([null, undefined, false, 0, { x: 1 }].map(formatCell)).toEqual(["—", "—", "false", "0", '{"x":1}']);
});

it("uses server rows, preserves units/formatting, resets pagination and persists sorting", async () => {
  const request = vi.spyOn(api, "table").mockImplementation(async (_job, _attempt, name, query) => ({
    attempt_id: "attempt", name, subtype: "table", columns: [{ name: "score", type: "number", unit: "ms" }],
    total: 30, items: [{ cursor: 1, timestamp: "", values: { score: new URLSearchParams(query).get("offset") === "10" ? 99 : null } }],
  }));
  const updated = vi.fn();
  function Example() {
    const [value, setValue] = useState({ ...widget("data_grid"), table_page_size: 10 });
    return <DataGridWidget jobID="job" attemptID="attempt" widget={value} onUpdate={next => { updated(next); setValue({ ...next, table_page_size: 10 }); }}/>;
  }
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Example/></QueryClientProvider>);
  const user = userEvent.setup();
  expect(await screen.findByText("(ms)")).toBeTruthy();
  expect(screen.getByText("—").getAttribute("title")).toBe("—");
  await user.click(screen.getByRole("button", { name: "Next page" }));
  expect(await screen.findByText("99")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: /^Filters/ }));
  await user.type(screen.getByLabelText("Filter score"), "9");
  await waitFor(() => expect(new URLSearchParams(request.mock.calls.at(-1)![3]).getAll("search")).toEqual(["score=9"]));
  expect(new URLSearchParams(request.mock.calls.at(-1)![3]).get("offset")).toBe("0");
  await waitFor(() => expect(screen.getByRole("button", { name: /score.*ms/ }).hasAttribute("disabled")).toBe(false));
  await user.click(screen.getByRole("button", { name: /score.*ms/ }));
  await waitFor(() => expect(updated).toHaveBeenLastCalledWith(expect.objectContaining({ table_sort_by: "score", table_sort_order: "asc" })));
  expect(new URLSearchParams(request.mock.calls.at(-1)![3]).get("sort")).toBe("score");
});
