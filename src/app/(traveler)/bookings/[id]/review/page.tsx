import type { Metadata } from "next";
import { Suspense } from "react";
import { FrameSkeleton } from "@/components/bookings/booking-frame";
import { ReviewView } from "@/components/bookings/review-view";

export const metadata: Metadata = { title: "Review this trip" };

export default function ReviewPage({ params }: PageProps<"/bookings/[id]/review">) {
  return (
    <div className="page-read">
      <Suspense fallback={<FrameSkeleton label="Loading review" />}>
        {params.then(({ id }) => (
          <ReviewView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
