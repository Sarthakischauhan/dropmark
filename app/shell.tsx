"use client";

import { useTheme } from "@sarchauhan/chat";
import { SidebarProvider } from "../components/ui/sidebar";
import { ShellContent } from "./shell-content";

export function Shell(props: { onReset: () => void; sendRef: React.MutableRefObject<(text: string) => void> }) {
  const { resolvedTheme } = useTheme();
  return <SidebarProvider defaultOpen={false} className="app" data-theme={resolvedTheme}><ShellContent {...props} /></SidebarProvider>;
}
