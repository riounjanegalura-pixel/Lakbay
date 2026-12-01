import type { Metadata } from "next";
import { Suspense } from "react";
import { BookingList } from "@/components/bookings/booking-list";
import { Loading, Skeleton } from "@/components/ui/surface";

export const metadata: Metadata = { title: "My bookings" };

export default function BookingsPage() {
  return (
    <Suspense
      fallback={
        <Loading label="Loading bookings">
          <Skeleton className="mb-5 h-10 w-48" />
          <Skeleton className="h-32 rounded-lg" />
        </Loading>
      }
    >
      <BookingList />
    </Suspense>
  );
}
