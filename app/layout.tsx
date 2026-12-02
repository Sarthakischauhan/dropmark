import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@sarchauhan/chat/styles.css";
import "./studio.css";

export const metadata: Metadata = { title: "Dropmark | Music sketchpad", description: "Compose, edit, and listen from chat." };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
