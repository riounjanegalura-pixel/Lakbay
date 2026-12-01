import type { Metadata } from "next";
import { NotificationsPage } from "@/components/notifications/notifications";

export const metadata: Metadata = { title: "Notifications" };

export default function Page() {
  return (
    <div className="page-read">
      <NotificationsPage />
    </div>
  );
}
