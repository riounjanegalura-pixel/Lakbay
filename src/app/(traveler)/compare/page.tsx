import type { Metadata } from "next";
import { Suspense } from "react";
import { CompareView } from "@/components/compare/compare-view";
import { Loading, Skeleton } from "@/components/ui/surface";

export const metadata: Metadata = { title: "Compare trips" };

export default function ComparePage() {
  return (
    <Suspense
      fallback={
        <Loading label="Loading comparison">
          <Skeleton className="mb-3 h-10 w-56" />
          <Skeleton className="h-96 rounded-lg" />
        </Loading>
      }
    >
      <CompareView />
    </Suspense>
  );
}
