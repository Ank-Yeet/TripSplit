import {
  Bike, Bus, Car, Footprints, Plane, TrainFront, BedDouble, Utensils, Ticket, ShoppingBag, CircleEllipsis, Navigation,
  type LucideIcon,
} from "lucide-react";
import type { Category, TravelMode } from "./types";

export const MODE_META: Record<TravelMode, { label: string; icon: LucideIcon; color: string; dash?: string }> = {
  car: { label: "Car / cab", icon: Car, color: "#0F766E" },
  bus: { label: "Bus", icon: Bus, color: "#B45309" },
  train: { label: "Train", icon: TrainFront, color: "#4338CA" },
  flight: { label: "Flight", icon: Plane, color: "#BE185D", dash: "8 8" },
  bike: { label: "Bike", icon: Bike, color: "#15803D" },
  walk: { label: "Walk", icon: Footprints, color: "#57534E", dash: "2 6" },
};

export const CATEGORY_META: Record<Category, { label: string; icon: LucideIcon; color: string }> = {
  stay: { label: "Stay", icon: BedDouble, color: "#0F766E" },
  food: { label: "Food", icon: Utensils, color: "#D97706" },
  transport: { label: "Transport", icon: Navigation, color: "#4F46E5" },
  activities: { label: "Activities", icon: Ticket, color: "#DB2777" },
  shopping: { label: "Shopping", icon: ShoppingBag, color: "#7C3AED" },
  other: { label: "Other", icon: CircleEllipsis, color: "#64748B" },
};

export const QUICK_PICKS: { title: string; category: Category }[] = [
  { title: "Breakfast", category: "food" }, { title: "Lunch", category: "food" }, { title: "Dinner", category: "food" },
  { title: "Cab", category: "transport" }, { title: "Fuel", category: "transport" }, { title: "Tickets", category: "activities" },
  { title: "Hotel", category: "stay" }, { title: "Snacks", category: "food" },
];

const AVATAR_COLORS = ["#0F766E", "#B45309", "#4338CA", "#BE185D", "#15803D", "#7C3AED", "#0369A1", "#B91C1C"];
export function avatarColor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}
export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}
