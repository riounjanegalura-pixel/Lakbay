import type { Metadata } from "next";
import { OrganizerDisputes } from "@/components/organizer/disputes";

export const metadata: Metadata = { title: "Disputes" };

export default function Page() {
  return <OrganizerDisputes />;
}
