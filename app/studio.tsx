"use client";

import { ThemeProvider } from "@sarchauhan/chat";
import { Dropmark } from "./dropmark";

export function Studio() {
  return (
    <ThemeProvider defaultTheme="system" storageKey="dropmark-theme">
      <Dropmark />
    </ThemeProvider>
  );
}
