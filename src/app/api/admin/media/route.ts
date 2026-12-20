import { NextResponse } from "next/server";
import sharp from "sharp";
import { one } from "@/lib/db";
import { can, getUser } from "@/lib/auth";
import { audit } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function POST(req: Request) {
  const u = await getUser();
  if (!u || !(can(u, "content.manage") || can(u, "activities.manage"))) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  // Same-origin only: the session cookie is SameSite=Lax, and this check covers older browsers.
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  if (file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "That image is too large. Use one under 4 MB." }, { status: 400 });
  try {
    const img = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 60_000_000 });
    const meta = await img.metadata();
    if (!meta.format || !["jpeg", "png", "webp", "gif"].includes(meta.format)) throw new Error("type");
    const out = await img.rotate().resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer({ resolveWithObject: true });
    const row = await one<{ id: string }>("INSERT INTO media (kind, mime, data, width, height) VALUES ('public','image/webp',$1,$2,$3) RETURNING id", [out.data, out.info.width, out.info.height]);
    await audit({ id: u.id, name: u.name }, "image_uploaded", "media", row!.id);
    return NextResponse.json({ url: `/api/media/${row!.id}` });
  } catch {
    return NextResponse.json({ error: "Upload a JPG, PNG, WebP or GIF image." }, { status: 400 });
  }
}
