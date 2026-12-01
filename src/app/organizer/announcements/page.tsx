import type { Metadata } from "next";
import { Suspense } from "react";
import { OrganizerAnnouncements } from "@/components/organizer/announcements";

export const metadata: Metadata = { title: "Announcements" };

export default function Page() {
  return (
    <div className="page-read">
      <Suspense fallback={null}>
        <OrganizerAnnouncements />
      </Suspense>
    </div>
  );
}
