import { Component, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";

type Props = { title: string; children: ReactNode; className?: string; /** A new value tries again: other data, another page. */ resetKey?: unknown };

/** Keeps a component that cannot draw itself from taking the rest of the page with it. */
export class ErrorBoundary extends Component<Props, { error?: Error; resetKey?: unknown }> {
  state: { error?: Error; resetKey?: unknown } = { resetKey: this.props.resetKey };
  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(props: Props, state: { resetKey?: unknown }) { return props.resetKey === state.resetKey ? null : { error: undefined, resetKey: props.resetKey }; }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <div role="alert" className={this.props.className}><EmptyState className="h-full min-h-0 overflow-auto py-4" icon={TriangleAlert} title={this.props.title} description={error.message} action={<Button size="sm" variant="outline" onClick={() => this.setState({ error: undefined })}>Try again</Button>}/></div>;
  }
}
