import type { Metadata } from "next";
import { Suspense } from "react";
import { FrameSkeleton } from "@/components/bookings/booking-frame";
import { RebookView } from "@/components/bookings/rebook-view";

export const metadata: Metadata = { title: "Move to another date" };

export default function RebookPage({ params }: PageProps<"/bookings/[id]/rebook">) {
  return (
    <div className="page-read">
      <Suspense fallback={<FrameSkeleton label="Loading booking" />}>
        {params.then(({ id }) => (
          <RebookView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
