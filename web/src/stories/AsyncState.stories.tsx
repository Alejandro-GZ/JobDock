import { Boxes, Plus } from "lucide-react";
import { fn } from "storybook/test";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { AsyncState, type AsyncQuery } from "@/components/async-state";
import { EmptyState, framedState } from "@/components/empty-state";
import { TableSkeleton } from "@/components/skeletons";
import { Button } from "@/components/ui/button";

type Args = { query: AsyncQuery<string[]> };
const query: AsyncQuery<string[]> = { isPending: false, isError: false, error: null, refetch: fn() };

/** What a list shows while it loads, when it fails, when it is empty and when a refresh fails. */
function List({ query }: Args) {
  return <AsyncState query={query} name="projects" framed skeleton={<TableSkeleton label="Loading projects" rows={3}/>} isEmpty={items => items.length === 0}
    empty={<EmptyState icon={Boxes} title="No projects yet" description="Projects group related jobs." className={framedState} action={<Button size="sm"><Plus className="size-4"/>New project</Button>} secondaryAction={<Button size="sm" variant="outline">Import</Button>}/>}>
    {items => <ul className="mt-2 divide-y rounded-md border text-sm">{items.map(item => <li key={item} className="px-3 py-2">{item}</li>)}</ul>}
  </AsyncState>;
}

const meta = { title: "UI/AsyncState", component: List, args: { query: { ...query, data: ["Forecasting", "Vision"] } } } satisfies Meta<typeof List>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Data: Story = {};
export const Loading: Story = { args: { query: { ...query, isPending: true } } };
export const Empty: Story = { args: { query: { ...query, data: [] } } };
export const Failed: Story = { args: { query: { ...query, isError: true, error: new Error("The server did not answer.") } } };
export const RefreshFailed: Story = { args: { query: { ...query, data: ["Forecasting", "Vision"], isError: true, error: new Error("The server did not answer.") } } };
