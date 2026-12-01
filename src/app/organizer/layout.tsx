import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";

export default function OrganizerLayout({ children }: { children: ReactNode }) {
  return <AppShell role="organizer">{children}</AppShell>;
}
