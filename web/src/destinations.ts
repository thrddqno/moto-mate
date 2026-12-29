import { Bike, BookOpen, LayoutDashboard, Settings } from "lucide-react";
export const destinations = [
  ["/dashboard", "Dashboard", LayoutDashboard],
  ["/bikes", "Garage", Bike],
  ["/history", "History", BookOpen],
  ["/settings", "Settings", Settings],
] as const;
