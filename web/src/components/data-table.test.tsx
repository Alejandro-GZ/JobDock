// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { DataTable, dataTableState, type DataTableColumn, type DataTableInstance, type DataTableState } from "./data-table";

type RecordRow = { id: string; name: string; score: number };
const rows = [{ id: "a", name: "Alpha", score: 20 }, { id: "b", name: "Beta", score: 3 }, { id: "c", name: "Gamma", score: 100 }];
const columns: DataTableColumn<RecordRow>[] = [{ accessorKey: "name", header: "Name", filterFn: "includesString", sortDescFirst: false }, { accessorKey: "score", header: "Score", sortDescFirst: false, cell: cell => <strong>{String(cell.getValue())}%</strong> }];
const props = { data: rows, columns, label: "Records", getRowId: (row: RecordRow) => row.id };
const toolbar = (table: DataTableInstance<RecordRow>) => <><input aria-label="Filter" value={String(table.getColumn("name")?.getFilterValue() ?? "")} onChange={event => table.getColumn("name")?.setFilterValue(event.target.value)}/><button onClick={() => table.getColumn("score")?.toggleVisibility()}>Toggle score</button></>;
const names = () => within(screen.getByRole("table")).getAllByRole("row").slice(1).map(row => within(row).getAllByRole("cell")[0].textContent);
afterEach(cleanup);

it("sorts numeric values, renders custom cells and resets filtering to page one", async () => {
  const user = userEvent.setup();
  render(<DataTable {...props} initialState={{ pagination: { pageIndex: 0, pageSize: 2 } }} renderToolbar={toolbar}/>);
  expect(names()).toEqual(["Alpha", "Beta"]);
  expect(screen.getByText("20%").tagName).toBe("STRONG");
  await user.click(screen.getByRole("button", { name: "Score" }));
  expect(names()).toEqual(["Beta", "Alpha"]);
  expect(screen.getByRole("columnheader", { name: "Score" }).getAttribute("aria-sort")).toBe("ascending");
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(names()).toEqual(["Gamma"]);
  await user.type(screen.getByLabelText("Filter"), "Alpha");
  expect(names()).toEqual(["Alpha"]);
  expect(screen.getByText("Page 1 of 1")).toBeTruthy();
  await user.click(screen.getByText("Toggle score"));
  expect(screen.queryByRole("columnheader", { name: "Score" })).toBeNull();
  expect(screen.queryByText("20%")).toBeNull();
});

it("renders loading/empty/all-hidden states with valid cell spans", () => {
  const view = render(<DataTable {...props} loading/>);
  expect(screen.getByText("Loading rows")).toBeTruthy();
  expect(screen.queryByText("Alpha")).toBeNull();
  view.rerender(<DataTable {...props} data={[]} emptyState="Nothing here"/>);
  expect(screen.getByText("Nothing here").closest("td")?.colSpan).toBe(2);
  cleanup();
  render(<DataTable {...props} initialState={{ columnVisibility: { name: false, score: false } } }/>);
  expect(screen.getByText("No visible columns.")).toBeTruthy();
});

it("clamps local pagination when data shrinks and resets when page size changes", async () => {
  const user = userEvent.setup();
  const view = render(<DataTable {...props} initialState={{ pagination: { pageIndex: 1, pageSize: 2 } }}/>);
  expect(names()).toEqual(["Gamma"]);
  view.rerender(<DataTable {...props} data={rows.slice(0, 1)}/>);
  expect(await screen.findByText("Alpha")).toBeTruthy();
  await user.selectOptions(screen.getByLabelText("Records rows per page"), "25");
  expect(screen.getByText("Page 1 of 1")).toBeTruthy();
});

it("leaves server rows untouched and emits atomic state updates", async () => {
  const user = userEvent.setup(), changed = vi.fn();
  let current: DataTableState;
  function Server() {
    const [state, setState] = useState(dataTableState({ pagination: { pageIndex: 2, pageSize: 10 }, sorting: [{ id: "score", desc: true }], columnFilters: [{ id: "name", value: "no-match" }] }));
    current = state;
    return <DataTable {...props} mode="server" rowCount={100} state={state} onStateChange={updater => { changed(updater); setState(updater); }} renderToolbar={toolbar}/>;
  }
  render(<Server/>);
  expect(names()).toEqual(["Alpha", "Beta", "Gamma"]);
  expect(screen.getByText("Page 3 of 10")).toBeTruthy();
  await user.click(screen.getByRole("button", { name: "Name" }));
  expect(current!.pagination.pageIndex).toBe(0);
  expect(current!.sorting).toEqual([{ id: "name", desc: false }]);
  expect(changed).toHaveBeenCalledTimes(1);
  expect(names()).toEqual(["Alpha", "Beta", "Gamma"]);
});
