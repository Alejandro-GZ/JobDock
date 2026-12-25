import { Boxes, KeyRound, KeySquare, LayoutDashboard, PackageSearch, ScrollText, Server, Users } from "lucide-react";
import type { User } from "@/types";

const sections = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/jobs", label: "Jobs", icon: Boxes },
  { to: "/builds", label: "Builds", icon: PackageSearch },
  { to: "/nodes", label: "Nodes", icon: Server },
  { to: "/secrets", label: "Secrets", icon: KeyRound },
  { to: "/tokens", label: "Tokens", icon: KeySquare },
  { to: "/users", label: "Users", icon: Users, admin: true },
  { to: "/audit", label: "Audit", icon: ScrollText, admin: true },
];
/** The sections this user can open, in the order the navigation shows them. */
export const sectionsFor = (user: User) => sections.filter(item => !item.admin || user.role === "admin");
export const sectionTitle = (pathname: string) => sections.find(item => item.to !== "/" && pathname.startsWith(item.to))?.label ?? "Overview";
