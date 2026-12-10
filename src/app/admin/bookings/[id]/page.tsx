import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminBooking } from "@/components/admin/booking";

export const metadata: Metadata = { title: "Booking record" };

export default function Page({ params }: PageProps<"/admin/bookings/[id]">) {
  return (
    <div className="page-read">
      <Suspense fallback={null}>
        {params.then(({ id }) => (
          <AdminBooking id={id} />
        ))}
      </Suspense>
    </div>
  );
}
