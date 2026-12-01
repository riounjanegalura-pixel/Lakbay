import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/app-shell";

export default function TravelerLayout({ children }: { children: ReactNode }) {
  /** Public and traveler pages: signed-out visitors and travelers get the traveler nav; organizers and admins keep their own nav while browsing. */
  return <AppShell role="auto">{children}</AppShell>;
}
