import type { Meta, StoryObj } from "@storybook/react-vite";
import { ObservationPlot } from "@/components/observation-plot";
import { timeSeriesFixture } from "@/test/fixtures";

function data(anomalies = false) {
  const source = timeSeriesFixture(anomalies);
  const points = source.points.map(point => ({ timestamp: Date.parse(point.captured_at), value: point.value, step: point.step }));
  return {
    type: "lineplot" as const, title: source.name,
    series: [{ id: `metric:${source.name}`, title: source.name, unit: source.unit ?? "", points }],
    markers: anomalies ? points.filter(point => [30, 80].includes(point.step!)).map(point => ({ id: `anomaly-${point.step}`, timestamp: point.timestamp, step: point.step, label: `Anomaly at step ${point.step}` })) : [],
  };
}

const meta = { title: "Charts/ObservationPlot", component: ObservationPlot, args: data(), parameters: { widget: true } } satisfies Meta<typeof ObservationPlot>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const AnomalyPoints: Story = { args: data(true) };
