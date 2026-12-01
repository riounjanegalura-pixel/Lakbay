import type { Metadata } from "next";
import { OrganizerPackages } from "@/components/organizer/packages";

export const metadata: Metadata = { title: "Packages" };

export default function Page() {
  return <OrganizerPackages />;
}
