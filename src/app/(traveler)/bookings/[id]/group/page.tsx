import type { Metadata } from "next";
import { Suspense } from "react";
import { FrameSkeleton } from "@/components/bookings/booking-frame";
import { GroupView } from "@/components/bookings/group-view";

export const metadata: Metadata = { title: "Group page" };

export default function GroupPage({ params }: PageProps<"/bookings/[id]/group">) {
  return (
    <div className="page-read">
      <Suspense fallback={<FrameSkeleton label="Loading group page" />}>
        {params.then(({ id }) => (
          <GroupView id={id} />
        ))}
      </Suspense>
    </div>
  );
}
