// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ErrorBoundary } from "./error-boundary";

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
function Drawing({ broken }: { broken: boolean }) { if (broken) throw new Error("Unexpected data"); return <p>drawn</p>; }
const page = (broken: boolean, resetKey: number) => <><p>rest of the page</p><ErrorBoundary title="Could not draw this widget" resetKey={resetKey}><Drawing broken={broken}/></ErrorBoundary></>;

it("contains a failure and recovers when the data changes", () => {
  const { rerender } = render(page(true, 1));
  expect(screen.getByText("rest of the page")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("Unexpected data");
  rerender(page(false, 2));
  expect(screen.getByText("drawn")).toBeTruthy();
});
