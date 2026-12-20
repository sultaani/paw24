import "./load-env.mjs";
import crypto from "node:crypto";
import pg from "pg";
import bcrypt from "bcryptjs";

const url = process.env.DATABASE_URL;
if (!url) { console.error("DATABASE_URL is not set."); process.exit(1); }
const client = new pg.Client({ connectionString: url });
await client.connect();

async function main() {
  // ---- Event -------------------------------------------------------------
  let { rows } = await client.query("SELECT id FROM events WHERE is_current LIMIT 1");
  let eventId = rows[0]?.id;
  if (!eventId) {
    const ev = await client.query(
      `INSERT INTO events (name, edition, theme, tagline, description, about, event_date, start_time, end_time,
         venue_name, venue_address, registration_closes_at, registration_enabled, pending_hold_minutes, is_current)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,true,0,true) RETURNING id`,
      [
        "Art Experience 4.0",
        "Ember Version",
        "Create Your Style",
        "A day of hands-on making. Pick your craft and leave with something that is entirely yours.",
        "Art Experience 4.0: Ember Version is a full day of hands-on creativity, themed Create Your Style. Choose the craft that speaks to you, or try more than one, and spend the day making something that is unmistakably yours.\n\nEach activity is ticketed separately, so you only pay for what you want to do. Booking for friends or family? Add everyone in one order and each person gets their own ticket.",
        "Pleasant Art World brings creative people together to make, share and celebrate art. Art Experience is our hands-on event series, and this is its fourth edition.\n\nBring your curiosity. Whether you have worked with your hands before or this is your first time, there is a seat for you.",
        "2026-12-26",
        "10:00",
        "16:00",
        "Zara Garden",
        "",
        "2026-12-23T23:59:00+01:00",
      ]
    );
    eventId = ev.rows[0].id;
    console.log("Created event", eventId);
  }

  // ---- Site settings -----------------------------------------------------
  const settings = {
    brand_name: "Pleasant Art World",
    contact_email: "pleasantartworld24@gmail.com",
    notify_email: "pleasantartworld24@gmail.com",
    whatsapp_number: "07089005083",
    whatsapp_message:
      "Hello Pleasant Art World, I have paid for order {ref} ({amount}). Please find my payment receipt attached.",
    bank_name: "ALAT by Wema",
    account_name: "Abel Naomi ufedo-Ojo",
    account_number: "0459011723",
    carousel_interval: "6",
    footer_text: "Art Experiences by Pleasant Art World.",
    ticket_instructions:
      "Show this ticket at the entrance, on your phone or printed. Each QR code works for one entry only.",
    email_signature: "With love,\nThe Pleasant Art World team",
    terms:
      "Tickets are sold per activity and per person. A ticket becomes valid only after we confirm your payment. Each ticket can be used once.\n\nPlease contact us if you need to change an attendee name. Refunds and transfers are handled by the organizer on request.",
    privacy:
      "We collect your name, phone number and email address, and the names of the people you register, only to manage registration, payment verification, tickets and entry on the day. We do not publish attendee lists or sell your information. Contact us to correct or remove your details.",
    registration_help: "Need help registering? Message us on WhatsApp and we will sort it out.",
  };
  for (const [k, v] of Object.entries(settings)) {
    await client.query(
      "INSERT INTO site_settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO NOTHING",
      [k, v]
    );
  }

  // ---- Activities ----------------------------------------------------------
  const { rows: existing } = await client.query("SELECT count(*)::int AS n FROM activities WHERE event_id=$1", [eventId]);
  if (existing[0].n === 0) {
    const acts = [
      ["Pottery", "pottery", 2000000, "Shape clay with your own hands and make a piece you will want to keep.", "pottery"],
      ["DIY Cap Customization", "diy-cap-customization", 1500000, "Turn a plain cap into a one-of-a-kind piece with your own design.", "cap"],
      ["Bedazzle Art", "bedazzle-art", 1500000, "Add sparkle, colour and texture and make your piece shine.", "bedazzle"],
      ["Boho Thread Painting", "boho-thread-painting", 1500000, "Paint with thread: layered colour and pattern in a relaxed boho style.", "boho"],
    ];
    let i = 0;
    for (const [name, slug, price, short, img] of acts) {
      await client.query(
        `INSERT INTO activities (event_id, name, slug, short_description, full_description, image_url, price_kobo, display_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [eventId, name, slug, short, short, `/slides/${img}.svg`, price, i++]
      );
    }
    console.log("Seeded 4 activities");

    const slides = [
      ["pottery", "Hands shaping a clay pot on a pottery wheel", "Pottery: shape it with your hands"],
      ["cap", "A cap being customised with paint and patches", "DIY Cap Customization: wear your own design"],
      ["bedazzle", "Sparkling gems used in bedazzle art", "Bedazzle Art: make it shine"],
      ["boho", "A hoop filled with colourful boho thread painting", "Boho Thread Painting: colour in every strand"],
    ];
    let s = 0;
    for (const [img, alt, caption] of slides) {
      await client.query(
        `INSERT INTO carousel_slides (event_id, image_url, alt, caption, cta_label, cta_href, display_order)
         VALUES ($1,$2,$3,$4,'Get tickets','#activities',$5)`,
        [eventId, `/slides/${img}.svg`, alt, caption, s++]
      );
    }
    console.log("Seeded carousel");
  }

  // ---- FAQs ------------------------------------------------------------------
  const { rows: faqCount } = await client.query("SELECT count(*)::int AS n FROM faqs WHERE event_id=$1", [eventId]);
  if (faqCount[0].n === 0) {
    const faqs = [
      ["How do I pay?", "After you place your order you will get an order code and our bank details. Make a bank transfer, use the order code as the narration, then send the receipt to us on WhatsApp."],
      ["When do I get my ticket?", "Once we confirm your payment, your order becomes Active. Your tickets are emailed to you and also appear on the Track Your Ticket page."],
      ["Can I attend more than one activity?", "Yes. Each activity needs its own ticket, so add every activity you want to your cart."],
      ["Can I buy for friends or family?", "Yes. Add each person's name at checkout and choose which activities they will join. Every attendee gets their own ticket with its own QR code."],
      ["What should I bring on the day?", "Your ticket, on your phone or printed. The QR code is scanned at the entrance and works for one entry only."],
      ["I did not receive my ticket email", "Check your spam folder first. You can always download your tickets from Track Your Ticket using your order code and the phone number or email you registered with."],
    ];
    let f = 0;
    for (const [q, a] of faqs) {
      await client.query("INSERT INTO faqs (event_id, question, answer, display_order) VALUES ($1,$2,$3,$4)", [eventId, q, a, f++]);
    }
  }

  // ---- First super admin -------------------------------------------------------
  const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  if (!email) {
    const { rows: admins } = await client.query("SELECT count(*)::int AS n FROM admin_users");
    if (admins[0].n === 0) console.warn("No ADMIN_EMAIL set: no admin account was created. Set ADMIN_EMAIL and ADMIN_PASSWORD and run again.");
  } else {
    const { rows: found } = await client.query("SELECT id FROM admin_users WHERE email=$1", [email]);
    if (found.length === 0) {
      let password = process.env.ADMIN_PASSWORD;
      let generated = false;
      if (!password) { password = crypto.randomBytes(9).toString("base64url"); generated = true; }
      const hash = await bcrypt.hash(password, 10);
      await client.query(
        "INSERT INTO admin_users (name, email, password_hash, role) VALUES ($1,$2,$3,'super_admin')",
        [process.env.ADMIN_NAME || "Administrator", email, hash]
      );
      console.log(`Created Super Administrator ${email}` + (generated ? ` with password: ${password}` : ""));
    } else {
      console.log("Admin account already exists:", email);
    }
  }
}

try { await main(); console.log("Seed complete."); } finally { await client.end(); }
