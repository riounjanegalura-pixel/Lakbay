import type { Metadata } from "next";
import { Suspense } from "react";
import { FrameSkeleton } from "@/components/bookings/booking-frame";
import { CancelView } from "@/components/bookings/cancel-view";

export const metadata: Metadata = { title: "Cancel booking" };

export default function CancelPage({ params }: PageProps<"/bookings/[id]/cancel">) {
  return (
    <div className="page-read">
      <Suspense fallback={<FrameSkeleton label="Loading booking" />}>
        {params.then(({ id }) => (
          <CancelView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
