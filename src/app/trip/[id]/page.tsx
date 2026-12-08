import { TripApp } from "@/components/trip/trip-app";
export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TripApp tripId={id} />;
}
