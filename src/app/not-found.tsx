import Link from "next/link";
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="text-neutral-600">That link doesn&apos;t lead anywhere.</p>
      <Link href="/" className="font-medium text-primary underline">Back to TripSplit</Link>
    </main>
  );
}
