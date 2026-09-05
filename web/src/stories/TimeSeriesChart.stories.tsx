import type { Meta, StoryObj } from "@storybook/react-vite";
import { TimeSeriesChart } from "@/components/time-series-chart";
import { timeSeriesFixture } from "@/test/fixtures";

function data(anomalies = false) {
  const series = timeSeriesFixture(anomalies);
  return { title: series.name, points: series.points.map(point => ({ timestamp: Date.parse(point.captured_at), value: point.value, step: point.step })),
    markers: anomalies ? series.points.filter(point => [30, 80].includes(point.step!)).map(point => ({ id: `anomaly-${point.step}`, timestamp: Date.parse(point.captured_at), step: point.step, label: `Anomaly at step ${point.step}` })) : [] };
}
const meta = { title: "Charts/TimeSeriesChart", component: TimeSeriesChart, args: data(), parameters: { widget: true } } satisfies Meta<typeof TimeSeriesChart>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const AnomalyPoints: Story = { args: data(true) };
