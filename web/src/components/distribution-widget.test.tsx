// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DistributionWidget } from "./distribution-widget";
import { EChart } from "./charts/echart";
import { distributionFixture } from "@/test/fixtures/ml";
vi.mock("./charts/echart", () => ({ EChart: vi.fn(({ label }: { label: string }) => <div role="img" aria-label={label}/>) }));
afterEach(() => { cleanup(); vi.clearAllMocks(); });
for (const type of ["histogram", "boxplot", "violin"] as const) it(`renders ${type} through the shared engine and preserves scores`, () => {
  render(<DistributionWidget type={type} title="Latency" items={[{ ...distributionFixture(), scores: { psi: 0.12 } }]}/>);
  expect(screen.getByRole("img", { name: `${type} distribution with 1 series` })).toBeTruthy();
  expect(screen.getByText(/psi 0[.,]12/)).toBeTruthy();
  expect(screen.getByRole("list", { name: "Distribution summaries" }).textContent).toContain("outliers 15");
});
it("passes source colors to the engine before the dashboard palette", () => {
  const item = distributionFixture();
  render(<DistributionWidget type="histogram" items={[item]} colors={["#abcdef"]} appearance={{ schema_version: 1, series: { [`distribution:${item.name}`]: { color: "#123456" } } }}/>);
  expect(vi.mocked(EChart).mock.lastCall?.[0].option).toMatchObject({ series: [{ itemStyle: { color: "#123456" } }] });
});
it("shows an explicit empty state without initializing a chart", () => {
  render(<DistributionWidget type="histogram" items={[]}/>);
  expect(screen.getByRole("status").textContent).toBe("No compatible distribution data.");
  expect(EChart).not.toHaveBeenCalled();
});
