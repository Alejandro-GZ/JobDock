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

