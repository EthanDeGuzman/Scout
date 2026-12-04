import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

// React only catches render errors in a class component. Without this, one
// bug in a page leaves a blank screen.
export class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="space-y-3 p-10 text-sm" role="alert">
        <p className="font-medium">Something went wrong on this page</p>
        <p className="text-muted-foreground">
          Reloading usually fixes it. If it keeps happening, check the browser
          console.
        </p>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}
