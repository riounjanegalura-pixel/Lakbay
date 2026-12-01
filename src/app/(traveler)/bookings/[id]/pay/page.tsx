import type { Metadata } from "next";
import { Suspense } from "react";
import { FrameSkeleton } from "@/components/bookings/booking-frame";
import { PayView } from "@/components/bookings/pay-view";

export const metadata: Metadata = { title: "Pay and upload receipt" };

export default function PayPage({ params }: PageProps<"/bookings/[id]/pay">) {
  return (
    <div className="page-read">
      <Suspense fallback={<FrameSkeleton label="Loading payment" />}>
        {params.then(({ id }) => (
          <PayView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
