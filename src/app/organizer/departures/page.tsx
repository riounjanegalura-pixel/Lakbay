import type { Metadata } from "next";
import { OrganizerDepartures } from "@/components/organizer/departures";

export const metadata: Metadata = { title: "Departures" };

export default function Page() {
  return <OrganizerDepartures />;
}
