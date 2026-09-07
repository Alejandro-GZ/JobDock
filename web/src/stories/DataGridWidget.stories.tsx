import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { DataGridWidget } from "@/components/data-grid-widget";
import { widget } from "./support/data";
import { interactiveWidget } from "./support/widget-story";

const meta = {
  title: "Widgets/DataGridWidget", component: DataGridWidget, parameters: { widget: true },
  args: { onUpdate: fn(), jobID: "story-job", attemptID: "story-attempt", widget: { ...widget("data_grid"), table_page_size: 10 } },
  render: interactiveWidget(DataGridWidget),
} satisfies Meta<typeof DataGridWidget>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Loading: Story = { args: { widget: widget("data_grid", "fixture-loading") } };
export const Error: Story = { args: { widget: widget("data_grid", "fixture-error") } };
export const Empty: Story = { args: { widget: widget("data_grid", "grid-empty") } };
export const SinglePoint: Story = { args: { widget: widget("data_grid", "grid-single") } };
export const SmallDataset: Story = { args: { widget: widget("data_grid", "grid-small") } };
export const MediumDataset: Story = { args: { widget: widget("data_grid", "grid-medium") } };
export const LargeDataset: Story = { args: { widget: widget("data_grid", "grid-large") } };
export const LongLabels: Story = { args: { widget: widget("data_grid", "grid-long-labels") } };
export const NegativeValues: Story = { args: { widget: widget("data_grid", "grid-negative") } };
export const MissingValues: Story = { args: { widget: widget("data_grid", "grid-missing") } };
export const ExtremeValues: Story = { args: { widget: widget("data_grid", "grid-extreme") } };
export const HighCardinality: Story = { args: { widget: widget("data_grid", "grid-high-cardinality") } };
export const Compact: Story = { args: { widget: { ...widget("data_grid"), appearance: { schema_version: 1, density: "compact", striped_rows: true } } } };
export const Comfortable: Story = { args: { widget: { ...widget("data_grid"), appearance: { schema_version: 1, density: "comfortable", striped_rows: false } } } };
export const SelectedColumns: Story = { args: { widget: { ...widget("data_grid"), table_columns: ["score"], table_sort_by: "score", table_sort_order: "desc" } } };
export const VirtualPage: Story = { args: { widget: { ...widget("data_grid", "grid-large"), table_page_size: 500 } } };
export const VirtualCompact: Story = { args: { widget: { ...widget("data_grid", "grid-large"), table_page_size: 500, appearance: { schema_version: 1, density: "compact", striped_rows: true } } } };
export const VirtualComfortable: Story = { args: { widget: { ...widget("data_grid", "grid-large"), table_page_size: 500, appearance: { schema_version: 1, density: "comfortable", striped_rows: false } } } };
