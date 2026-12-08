import { JoinFlow } from "@/components/join-flow";
export const metadata = { title: "Join trip · TripSplit" };
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinFlow code={decodeURIComponent(code).toUpperCase()} />;
}
