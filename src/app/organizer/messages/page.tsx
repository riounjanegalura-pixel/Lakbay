import type { Metadata } from "next";
import { Suspense } from "react";
import { OrganizerMessages } from "@/components/organizer/messages";
import { Loading, Skeleton } from "@/components/ui/surface";

export const metadata: Metadata = { title: "Messages" };

export default function Page() {
  return (
    <div className="page-read">
      <Suspense
        fallback={
          <Loading label="Loading messages">
            <Skeleton className="h-9 w-44" />
          </Loading>
        }
      >
        <OrganizerMessages />
      </Suspense>
    </div>
  );
}
