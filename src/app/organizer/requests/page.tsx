import type { Metadata } from "next";
import { OrganizerRequests } from "@/components/organizer/requests";

export const metadata: Metadata = { title: "Booking requests" };

export default function Page() {
  return <OrganizerRequests />;
}
