import { useMemo, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { SlicerWidget } from "@/components/slicer-widget";
import { removeFilter, setFilter, toggleFilterValue, type DashboardFilter } from "@/lib/dashboard-filters";
import { DashboardFilters } from "@/lib/use-dashboard-filters";
import { timeSeriesFixture } from "@/test/fixtures";
import { widget } from "./support/data";

const points = timeSeriesFixture().points.map(point => ({ timestamp: Date.parse(point.captured_at), value: point.value, step: point.step }));
const numericSources = ["loss", "accuracy", "learning_rate"].map(name => ({ kind: "metric" as const, name, title: name, unit: "", points }));
const series = { ...widget("slicer"), title: undefined, sources: numericSources.map(({ kind, name }) => ({ kind, name })) };

/** The filters a dashboard would share with its other widgets. */
function WithFilters(args: Parameters<typeof SlicerWidget>[0]) {
  const [filters, setFilters] = useState<DashboardFilter[]>([]);
  const context = useMemo(() => ({
    jobID: args.jobID, attemptID: args.attemptID, filters, enabled: true,
    set: (filter: DashboardFilter) => setFilters(current => setFilter(current, filter)),
    toggle: (target: Parameters<typeof toggleFilterValue>[1], value: string, additive?: boolean) => setFilters(current => toggleFilterValue(current, target, value, additive)),
    clear: (target: Parameters<typeof removeFilter>[1]) => setFilters(current => removeFilter(current, target)),
  }), [args.jobID, args.attemptID, filters]);
  return <DashboardFilters.Provider value={context}><SlicerWidget {...args}/></DashboardFilters.Provider>;
}

const meta = { title: "Widgets/SlicerWidget", component: SlicerWidget, parameters: { widget: true }, render: WithFilters, args: { jobID: "story-job", attemptID: "story-attempt", widget: series, numericSources } } satisfies Meta<typeof SlicerWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Series: Story = {};
export const StepRange: Story = { args: { widget: { ...series, slicer_dimension: "step" } } };
export const TimeRange: Story = { args: { widget: { ...series, slicer_dimension: "time" } } };
export const TableColumn: Story = { args: { widget: { ...widget("slicer", "pie_chart"), title: undefined } } };
