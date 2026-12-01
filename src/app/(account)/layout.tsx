import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";

/** Profile and notifications belong to every role, so they wear the signed-in person's own shell. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AppShell role="auto">{children}</AppShell>;
}
