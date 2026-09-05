import { useArgs } from "storybook/preview-api";
import type { ComponentType } from "react";
import type { DashboardWidget } from "@/lib/dashboard-widgets";

export type WidgetArgs = { jobID: string; attemptID: string; widget: DashboardWidget; onUpdate?: (widget: DashboardWidget) => void };
type WidgetProps = WidgetArgs & { onUpdate: (widget: DashboardWidget) => void };

// Synchronize widget controls and Storybook's args rather than discarding onUpdate.
export function interactiveWidget(Component: ComponentType<WidgetProps>) {
  return function Render(args: WidgetArgs) {
    const [, updateArgs] = useArgs<WidgetArgs>();
    return <Component {...args} onUpdate={widget => { args.onUpdate?.(widget); updateArgs({ widget }); }} />;
  };
}
