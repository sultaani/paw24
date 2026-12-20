import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import sharp from "sharp";
import { LOGO_PNG_B64, POPPINS_400_B64, POPPINS_600_B64, POPPINS_700_B64 } from "./assets.generated";
import { one } from "./db";
import { formatEventDate, formatTimeRange } from "./format";
import { qrPayload, ticketToken } from "./tickets";
import type { EventRow, Settings } from "./settings";

export type PdfTicket = {
  uid: string;
  reference: string;
  order_reference: string;
  attendee_name: string;
  activity_name: string;
};

const W = 420;
const H = 780;
const SCALE = 2;

const hex = (h: string, a?: number) => {
  const n = parseInt(h.replace("#", ""), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

const CARD = "M48,190 H372 A24,24 0 0 1 396,214 V514 A14,14 0 0 0 396,542 V682 A24,24 0 0 1 372,706 H48 A24,24 0 0 1 24,682 V542 A14,14 0 0 0 24,514 V214 A24,24 0 0 1 48,190 Z";

const SPARKLES: [number, number, number, number][] = [
  [52, 160, 1.4, 0.7], [210, 22, 1.2, 0.5], [300, 150, 1.6, 0.6], [372, 124, 1.3, 0.8], [190, 176, 1.1, 0.5],
  [18, 300, 1.4, 0.35], [404, 360, 1.2, 0.35], [12, 612, 1.5, 0.3], [408, 640, 1.3, 0.3], [60, 744, 1.6, 0.45],
  [200, 766, 1.2, 0.4], [350, 748, 1.5, 0.45], [150, 14, 1.0, 0.5], [398, 30, 1.6, 0.7], [330, 70, 1.1, 0.5],
];
const STARS: [number, number, number][] = [[352, 40, 7], [318, 102, 4.5], [396, 156, 5], [224, 46, 4]];

function star(x: number, y: number, r: number) {
  const k = r * 0.28;
  return `M${x},${y - r} L${x + k},${y - k} L${x + r},${y} L${x + k},${y + k} L${x},${y + r} L${x - k},${y + k} L${x - r},${y} L${x - k},${y - k} Z`;
}

let bgCache: Buffer | null = null;
async function background(): Promise<Buffer> {
  if (bgCache) return bgCache;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * SCALE}" height="${H * SCALE}" viewBox="0 0 ${W} ${H}">
<defs>
<linearGradient id="bg" x1="0" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="#2e0b38"/><stop offset="0.45" stop-color="#6a2072"/><stop offset="1" stop-color="#a832a8"/></linearGradient>
<radialGradient id="g1" cx="0.88" cy="0.06" r="0.55"><stop offset="0" stop-color="#ff7be8" stop-opacity="0.6"/><stop offset="1" stop-color="#ff7be8" stop-opacity="0"/></radialGradient>
<radialGradient id="g2" cx="0.05" cy="1" r="0.75"><stop offset="0" stop-color="#9a1f3f" stop-opacity="0.95"/><stop offset="1" stop-color="#9a1f3f" stop-opacity="0"/></radialGradient>
<linearGradient id="bar" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#702477"/><stop offset="0.6" stop-color="#a832a8"/><stop offset="1" stop-color="#781f35"/></linearGradient>
<clipPath id="card"><path d="${CARD}"/></clipPath>
<filter id="blur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="10"/></filter>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<rect width="${W}" height="${H}" fill="url(#g1)"/>
<rect width="${W}" height="${H}" fill="url(#g2)"/>
<g fill="none" stroke="#fff" stroke-opacity="0.09" stroke-width="1"><circle cx="392" cy="36" r="110"/><circle cx="392" cy="36" r="170"/><circle cx="392" cy="36" r="230"/><circle cx="20" cy="770" r="120"/><circle cx="20" cy="770" r="190"/></g>
<g fill="#fff">${SPARKLES.map(([x, y, r, o]) => `<circle cx="${x}" cy="${y}" r="${r}" fill-opacity="${o}"/>`).join("")}</g>
<g fill="#ffd9f3">${STARS.map(([x, y, r]) => `<path d="${star(x, y, r)}" fill-opacity="0.85"/>`).join("")}</g>
<path d="${CARD}" fill="#240829" opacity="0.5" transform="translate(0 9)" filter="url(#blur)"/>
<path d="${CARD}" fill="#ffffff"/>
<g clip-path="url(#card)"><rect x="24" y="190" width="372" height="16" fill="url(#bar)"/><rect x="24" y="528" width="372" height="190" fill="#F8F1FA"/></g>
<line x1="44" y1="528" x2="376" y2="528" stroke="#D5BDDC" stroke-width="1.2" stroke-dasharray="5 5"/>
<rect x="28" y="28" width="96" height="96" rx="20" fill="#ffffff"/>
<rect x="240" y="540" width="140" height="140" rx="16" fill="#ffffff" stroke="#E6D4EA" stroke-width="1.5"/>
</svg>`;
  bgCache = await sharp(Buffer.from(svg)).jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toBuffer();
  return bgCache;
}

async function logoBytes(settings: Settings): Promise<Uint8Array> {
  const url = settings.logo_url || "";
  const m = url.match(/^\/api\/media\/([0-9a-f-]{36})/);
  if (m) {
    const row = await one<{ data: Buffer; mime: string }>("SELECT data, mime FROM media WHERE id=$1", [m[1]]);
    if (row) {
      const png = await sharp(row.data).trim({ threshold: 12 }).resize({ width: 520, withoutEnlargement: true }).png().toBuffer();
      return png;
    }
  }
  return Buffer.from(LOGO_PNG_B64, "base64");
}

// ---------------------------------------------------------------- drawing helpers
function safe(font: PDFFont, text: string): string {
  const set = new Set(font.getCharacterSet());
  let out = "";
  for (const ch of text.normalize("NFC")) {
    const cp = ch.codePointAt(0)!;
    if (set.has(cp)) { out += ch; continue; }
    const base = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (base && [...base].every((b) => set.has(b.codePointAt(0)!))) out += base;
    else if (ch === "–" || ch === "—") out += "-";
    else if (ch === "’" || ch === "‘") out += "'";
    else if (ch === "“" || ch === "”") out += '"';
    else out += "?";
  }
  return out;
}

function fitSize(font: PDFFont, text: string, maxW: number, start: number, min: number): number {
  let s = start;
  while (s > min && font.widthOfTextAtSize(text, s) > maxW) s -= 0.5;
  return s;
}

function truncate(font: PDFFont, text: string, size: number, maxW: number): string {
  if (font.widthOfTextAtSize(text, size) <= maxW) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(t + "…", size) > maxW) t = t.slice(0, -1);
  return t.trimEnd() + "...";
}

function wrap(font: PDFFont, text: string, size: number, maxW: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const test = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(test, size) <= maxW) line = test;
    else { if (line) lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

function trackedWidth(font: PDFFont, text: string, size: number, spacing: number) {
  return [...text].reduce((w, ch) => w + font.widthOfTextAtSize(ch, size) + spacing, 0) - spacing;
}

function rrect(page: PDFPage, x: number, top: number, w: number, h: number, r: number, color: ReturnType<typeof rgb>) {
  const p = `M${r},0 H${w - r} A${r},${r} 0 0 1 ${w},${r} V${h - r} A${r},${r} 0 0 1 ${w - r},${h} H${r} A${r},${r} 0 0 1 0,${h - r} V${r} A${r},${r} 0 0 1 ${r},0 Z`;
  page.drawSvgPath(p, { x, y: H - top, color });
}

// ---------------------------------------------------------------- main
export async function buildTicketsPdf(
  tickets: PdfTicket[],
  ev: EventRow,
  settings: Settings,
  baseUrl: string
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(`${ev.name}${ev.edition ? " " + ev.edition : ""} ticket`);
  doc.setAuthor(settings.brand_name || "Pleasant Art World");
  doc.setCreator("Pleasant Art World events");

  const f4 = await doc.embedFont(Buffer.from(POPPINS_400_B64, "base64"), { subset: true });
  const f6 = await doc.embedFont(Buffer.from(POPPINS_600_B64, "base64"), { subset: true });
  const f7 = await doc.embedFont(Buffer.from(POPPINS_700_B64, "base64"), { subset: true });
  const bg = await doc.embedJpg(await background());
  const logo = await doc.embedPng(await logoBytes(settings));
  const logoH = (80 * logo.height) / logo.width;

  const dateText = formatEventDate(ev.event_date, "short");
  const timeText = formatTimeRange(ev.start_time, ev.end_time);
  const brand = settings.brand_name || "Pleasant Art World";
  const eventTitle = safe(f7, ev.name);
  const edition = safe(f7, ev.edition || "");
  const theme = safe(f6, ev.theme || "");
  const venue = safe(f6, ev.venue_name || "Venue to be announced");

  const WHITE = rgb(1, 1, 1);
  const INK = hex("#211D24");
  const MUTED = hex("#706A72");
  const PURPLE = hex("#A832A8");
  const DEEP = hex("#702477");
  const BURG = hex("#781F35");

  for (const t of tickets) {
    const page = doc.addPage([W, H]);
    const Y = (top: number) => H - top;
    page.drawImage(bg, { x: 0, y: 0, width: W, height: H });

    // header
    page.drawImage(logo, { x: 36, y: Y(28 + (96 - logoH) / 2 + logoH), width: 80, height: logoH });
    const hx = 142;
    page.drawText(safe(f4, `${brand} presents`), { x: hx, y: Y(52), font: f4, size: 9, color: hex("#F3D3F0") });
    const ts = fitSize(f7, eventTitle, W - hx - 24, 26, 15);
    page.drawText(eventTitle, { x: hx, y: Y(84), font: f7, size: ts, color: WHITE });
    if (edition) {
      const es = 11.5;
      const cw = f7.widthOfTextAtSize(edition, es) + 26;
      rrect(page, hx, 96, cw, 24, 12, BURG);
      page.drawText(edition, { x: hx + 13, y: Y(112), font: f7, size: es, color: WHITE });
    }
    if (theme) {
      const s = fitSize(f6, theme, 250, 22, 13);
      page.drawText(theme, { x: 28, y: Y(166), font: f6, size: s, color: WHITE });
    }
    const admit = "ADMIT ONE";
    const aw = trackedWidth(f6, admit, 8.5, 1.8);
    let ax = W - 28 - aw;
    for (const ch of admit) {
      page.drawText(ch, { x: ax, y: Y(166), font: f6, size: 8.5, color: hex("#F3D3F0") });
      ax += f6.widthOfTextAtSize(ch, 8.5) + 1.8;
    }

    // activity chip
    const act = truncate(f7, safe(f7, t.activity_name), 11.5, 300);
    const chipW = f7.widthOfTextAtSize(act, 11.5) + 28;
    rrect(page, 46, 224, chipW, 26, 13, BURG);
    page.drawText(act, { x: 60, y: Y(241.5), font: f7, size: 11.5, color: WHITE });

    // attendee
    page.drawText("Attendee", { x: 46, y: Y(282), font: f4, size: 8.5, color: MUTED });
    const nm = safe(f7, t.attendee_name);
    const nsz = fitSize(f7, nm, 328, 26, 13);
    page.drawText(truncate(f7, nm, nsz, 328), { x: 46, y: Y(312), font: f7, size: nsz, color: INK });
    page.drawLine({ start: { x: 46, y: Y(332) }, end: { x: 374, y: Y(332) }, thickness: 0.8, color: hex("#E7E0E7") });

    const field = (label: string, value: string, x: number, top: number, maxW: number, color = INK) => {
      page.drawText(label, { x, y: Y(top), font: f4, size: 8, color: MUTED });
      const v = safe(f6, value);
      const s = fitSize(f6, v, maxW, 12.5, 8.5);
      page.drawText(truncate(f6, v, s, maxW), { x, y: Y(top + 17), font: f6, size: s, color });
    };
    field("Date", dateText, 46, 354, 170);
    field("Time", timeText, 228, 354, 146);
    field("Venue", ev.venue_name || "Venue to be announced", 46, 402, 170);
    field("Order", t.order_reference, 228, 402, 146);
    field("Ticket ID", t.reference, 46, 450, 170, DEEP);
    field("Admits", "1 person", 228, 450, 146);

    const note = safe(f4, `Valid for one entry to ${t.activity_name}. Show this ticket on your phone or printed.`);
    wrap(f4, note, 8.2, 328).slice(0, 2).forEach((line, i) =>
      page.drawText(line, { x: 46, y: Y(494 + i * 11.5), font: f4, size: 8.2, color: MUTED })
    );

    // QR section
    page.drawText("Scan to enter", { x: 46, y: Y(574), font: f7, size: 15, color: INK });
    wrap(f4, "Hold this code up to the scanner at the entrance. It works once, so please keep it to yourself.", 8.8, 172).forEach((line, i) =>
      page.drawText(line, { x: 46, y: Y(594 + i * 12.5), font: f4, size: 8.8, color: MUTED })
    );
    page.drawText(safe(f6, `Ticket ${t.reference}`), { x: 46, y: Y(666), font: f6, size: 9, color: PURPLE });

    const qr: any = QRCode.create(qrPayload(ticketToken(t.uid), baseUrl), { errorCorrectionLevel: "M" });
    const n: number = qr.modules.size;
    const qrSize = 116;
    const m = qrSize / n;
    const qx = 252;
    const qtop = 552;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.modules.get(r, c)) {
          page.drawRectangle({ x: qx + c * m - 0.15, y: Y(qtop + (r + 1) * m) - 0.15, width: m + 0.3, height: m + 0.3, color: INK });
        }
      }
    }
    const cap = "Scan at the gate";
    page.drawText(cap, { x: 310 - f6.widthOfTextAtSize(cap, 8.5) / 2, y: Y(696), font: f6, size: 8.5, color: DEEP });

    // footer on the gradient
    const contact = safe(f4, `Questions? WhatsApp ${settings.whatsapp_number || ""}  |  ${settings.contact_email || ""}`);
    page.drawText(contact, { x: W / 2 - f4.widthOfTextAtSize(contact, 8.5) / 2, y: Y(735), font: f4, size: 8.5, color: hex("#F3D3F0") });
    const foot = safe(f4, `${brand}  |  ${ev.name}${ev.edition ? ", " + ev.edition : ""}`);
    page.drawText(foot, { x: W / 2 - f4.widthOfTextAtSize(foot, 7.5) / 2, y: Y(752), font: f4, size: 7.5, color: hex("#D9A7D6") });
  }

  return doc.save();
}
