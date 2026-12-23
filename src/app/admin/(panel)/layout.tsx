import { BarChart3, ClipboardList, FileText, History, LayoutDashboard, Contact, Mail, Newspaper, Palette, QrCode, Settings, ShieldCheck, Sparkles, UserRound, Users } from "lucide-react";
import { can, requirePage, ROLES } from "@/lib/auth";
import { AdminNav, type NavItem } from "@/components/admin-ui";
import { logoutAction } from "../actions";
import Link from "next/link";
import { OfflineBanner, SwRegister } from "@/components/offline-bits";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: { index: false, follow: false }, manifest: "/admin.webmanifest", appleWebApp: { capable: true, title: "PAW Admin", statusBarStyle: "default" as const } };

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePage();
  const all: (NavItem & { perm: Parameters<typeof can>[1] })[] = [
    { href: "/admin", label: "Dashboard", icon: <LayoutDashboard size={18} />, perm: "dashboard.view" },
    { href: "/admin/orders", label: "Orders", icon: <ClipboardList size={18} />, perm: "orders.view" },
    { href: "/admin/attendees", label: "Attendees", icon: <Users size={18} />, perm: "orders.view" },
    { href: "/admin/scanner", label: "Scanner and check-in", icon: <QrCode size={18} />, perm: "scanner.use" },
    { href: "/admin/activities", label: "Activities and tickets", icon: <Sparkles size={18} />, perm: "activities.manage" },
    { href: "/admin/content", label: "Website content", icon: <Palette size={18} />, perm: "content.manage" },
    { href: "/admin/reports", label: "Reports and exports", icon: <BarChart3 size={18} />, perm: "reports.view" },
    { href: "/admin/subscribers", label: "Subscribers", icon: <Contact size={18} />, perm: "newsletter.manage" },
    { href: "/admin/newsletters", label: "Newsletters", icon: <Newspaper size={18} />, perm: "newsletter.manage" },
    { href: "/admin/emails", label: "Email log", icon: <Mail size={18} />, perm: "tickets.manage" },
    { href: "/admin/settings", label: "Settings", icon: <Settings size={18} />, perm: "settings.manage" },
    { href: "/admin/users", label: "Admin users", icon: <ShieldCheck size={18} />, perm: "users.manage" },
    { href: "/admin/audit", label: "Audit log", icon: <History size={18} />, perm: "audit.view" },
    { href: "/admin/account", label: "My account", icon: <UserRound size={18} />, perm: "scanner.use" },
  ];
  const items = all.filter((i) => can(user, i.perm) || i.href === "/admin/account").map(({ perm, ...i }) => i);
  return (
    <AdminNav
      items={items}
      user={{ name: user.name, role: ROLES[user.role].label }}
      footer={
        <>
          <form action={logoutAction}><button className="btn btn-ghost btn-sm w-full">Sign out</button></form>
          <Link href="/" target="_blank" className="mt-2 block rounded-xl px-3 py-2 text-center text-sm font-medium text-deep hover:bg-lilac">View public site</Link>
        </>
      }
    >
      <SwRegister />
      <OfflineBanner />
      {children}
    </AdminNav>
  );
}
