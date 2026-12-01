import type { Metadata } from "next";
import { Suspense } from "react";
import { DepartureDetail } from "@/components/organizer/departures";

export const metadata: Metadata = { title: "Departure" };

export default function Page({ params }: PageProps<"/organizer/departures/[id]">) {
  return (
    <div className="page-read">
      <Suspense fallback={null}>
        {params.then(({ id }) => (
          <DepartureDetail id={id} />
        ))}
      </Suspense>
    </div>
  );
}
