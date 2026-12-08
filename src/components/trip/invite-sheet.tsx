"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useTrip } from "./context";

export function InviteSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { trip } = useTrip();
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    const u = `${window.location.origin}/join/${trip.join_code}`;
    setUrl(u);
    QRCode.toDataURL(u, { margin: 1, width: 240, color: { dark: "#0F172A" } }).then(setQr).catch(() => setQr(null));
  }, [trip.join_code]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success("Invite link copied"); }
    catch { toast.error("Couldn't copy. Long-press the link to copy it."); }
  };
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: trip.name, text: `Join "${trip.name}" on TripSplit with code ${trip.join_code}`, url }); }
      catch { /* user cancelled */ }
    } else copy();
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] max-w-lg overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle>Invite people</SheetTitle>
          <SheetDescription>Anyone with this link or code can join. They only share expenses from the moment they join.</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col items-center gap-4 px-4 pb-6">
          <p className="font-mono text-5xl font-bold tracking-[0.3em] text-primary" aria-label={`Join code ${trip.join_code.split("").join(" ")}`}>
            {trip.join_code}
          </p>
          {/* eslint-disable-next-line @next/next/no-img-element -- local data: URL */}
          {qr && <img src={qr} alt={`QR code for ${url}`} width={200} height={200} className="rounded-lg ring-1 ring-neutral-200" />}
          <p className="w-full truncate rounded-lg bg-neutral-100 px-3 py-2 text-center text-sm select-all">{url}</p>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button variant="outline" onClick={copy}><Copy /> Copy link</Button>
            <Button onClick={share}><Share2 /> Share</Button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
