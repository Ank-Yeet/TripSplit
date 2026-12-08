"use client";
import { ErrorState } from "@/components/common";
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return <main className="mx-auto max-w-md p-6"><ErrorState onRetry={reset} /></main>;
}
