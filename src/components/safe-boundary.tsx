"use client";
import { Component, type ReactNode } from "react";
import { ErrorView } from "./error-view";

/** Keeps a crash in one widget (chart, assistant…) from taking down the whole page. */
export class SafeBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }
  render() {
    if (this.state.error) return this.props.fallback ?? <ErrorView compact error={this.state.error} retry={() => this.setState({ error: null })} />;
    return this.props.children;
  }
}
