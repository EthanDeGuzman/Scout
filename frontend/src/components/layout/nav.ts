import { Briefcase, Inbox, LayoutDashboard, Settings } from "lucide-react";

export const NAV = [
  { to: "/", label: "Dashboard", end: true, icon: LayoutDashboard },
  { to: "/inbox", label: "Inbox", end: false, icon: Inbox },
  { to: "/jobs", label: "Jobs", end: false, icon: Briefcase },
  { to: "/settings", label: "Settings", end: false, icon: Settings },
];
