import type { Metadata } from "next";
import { Suspense } from "react";
import { TripDiscovery } from "@/components/trips/trip-discovery";
import { TripCardSkeleton } from "@/components/trips/trip-card";
import { Loading, Skeleton } from "@/components/ui/surface";

export const metadata: Metadata = { title: "Trips" };

function Fallback() {
  return (
    <Loading label="Loading trips">
      <Skeleton className="mb-2 h-10 w-40" />
      <Skeleton className="mb-6 h-5 w-72 max-w-full" />
      <Skeleton className="mb-4 h-12 w-full" />
      <div className="trip-grid">
        {Array.from({ length: 6 }, (_, i) => (
          <TripCardSkeleton key={i} />
        ))}
      </div>
    </Loading>
  );
}

export default function TripsPage() {
  return (
    <Suspense fallback={<Fallback />}>
      <TripDiscovery />
    </Suspense>
  );
}
