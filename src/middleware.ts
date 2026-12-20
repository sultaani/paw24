import { NextResponse, type NextRequest } from "next/server";

// Light gate only: the real authorization happens on the server for every page, action and API route.
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const open = ["/admin/login", "/admin/forgot", "/admin/reset"];
  if (open.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (!req.cookies.get("paw_admin")) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/admin/:path*"] };
