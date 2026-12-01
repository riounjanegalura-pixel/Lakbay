import type { Metadata } from "next";
import { OrganizerOverview } from "@/components/organizer/overview";

export const metadata: Metadata = { title: "Organizer overview" };

export default function OrganizerOverviewPage() {
  return <OrganizerOverview />;
}
