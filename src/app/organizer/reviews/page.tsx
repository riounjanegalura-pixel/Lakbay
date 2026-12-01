import type { Metadata } from "next";
import { OrganizerReviews } from "@/components/organizer/reviews";

export const metadata: Metadata = { title: "Reviews" };

export default function Page() {
  return (
    <div className="page-read">
      <OrganizerReviews />
    </div>
  );
}
