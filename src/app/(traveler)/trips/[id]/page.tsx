import type { Metadata } from "next";
import { Suspense } from "react";
import { TripDetail, TripDetailSkeleton } from "@/components/trips/trip-detail";

export const metadata: Metadata = { title: "Trip" };

export default function TripPage({ params }: PageProps<"/trips/[id]">) {
  return (
    <div className="page-read">
      <Suspense fallback={<TripDetailSkeleton />}>
        {params.then(({ id }) => (
          <TripDetail id={id} />
        ))}
      </Suspense>
    </div>
  );
}
