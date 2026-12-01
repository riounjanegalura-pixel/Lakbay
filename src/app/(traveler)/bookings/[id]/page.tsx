import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingDetail, BookingDetailSkeleton } from "@/components/bookings/booking-detail";

export const metadata: Metadata = { title: "Booking" };

export default function BookingPage({ params }: PageProps<"/bookings/[id]">) {
  return (
    <div className="page-read">
      <Suspense fallback={<BookingDetailSkeleton />}>
        {params.then(({ id }) => (
          <BookingDetail id={id} />
        ))}
      </Suspense>
    </div>
  );
}
