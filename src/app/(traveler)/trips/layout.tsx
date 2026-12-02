import { MuiProvider } from "@/components/mui/theme";

/**
 * Material UI (and Emotion, dayjs) only where it is used: the price slider on /trips and the
 * birth-date picker on /trips/[id]/book. Every other route ships without it. Not async and never
 * reads params, so it stays part of the static shell.
 */
export default function TripsLayout({ children }: LayoutProps<"/trips">) {
  return <MuiProvider>{children}</MuiProvider>;
}
