import type { Metadata } from "next";
import { OrganizerRefunds } from "@/components/organizer/refunds";

export const metadata: Metadata = { title: "Refunds" };

export default function Page() {
  return <OrganizerRefunds />;
}
