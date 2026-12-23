export const metadata = { robots: { index: false, follow: false } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="admin-ui grid min-h-screen place-items-center px-4 py-10" style={{ backgroundImage: "radial-gradient(circle at 85% 0%, rgba(168,50,168,.18), transparent 45%), radial-gradient(circle at 0% 100%, rgba(120,31,53,.14), transparent 50%)" }}>
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center gap-3">
          <img src="/logo.png" alt="" className="h-14 w-14 object-contain" />
          <div><p className="font-display text-xl font-semibold text-deep">Pleasant Art World</p><p className="text-sm text-muted">Event admin</p></div>
        </div>
        <div className="panel">{children}</div>
      </div>
    </div>
  );
}
