import { SummaryPage } from "@/components/trip/summary-page";
export const metadata = { title: "Trip summary · TripSplit" };
export default async function Summary({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SummaryPage tripId={id} />;
}
