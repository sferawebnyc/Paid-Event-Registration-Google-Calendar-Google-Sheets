/**
 * Paid Event Registration → Google Calendar + Google Sheets
 * Zapier durable workflow (Next Gen Zap) source.
 *
 * Trigger (configured on the workflow, not in this file):
 *   Jotform › New Submission  (params: { formID: "<YOUR_JOTFORM_FORM_ID>" })
 *
 * Connections (bind these aliases to your own Zapier connections):
 *   calendar_demo → Google Calendar connection
 *   sheets_demo   → Google Sheets connection
 *
 * Replace every <PLACEHOLDER> below before publishing. See README.md for details.
 */
import { defineDurable } from "@zapier/zapier-durable";
import { createZapierSdk } from "@zapier/zapier-sdk";
import { z } from "zod";

const sdk = createZapierSdk();

// --- Configuration: replace with your own values ---
const CALENDAR_APP = "GoogleCalendarCLIAPI";
const CALENDAR_CONNECTION = "calendar_demo";
const CALENDAR_ID = "<YOUR_CALENDAR_ID>"; // usually the calendar owner's email address
const EVENT_ID = "<YOUR_EVENT_ID>"; // the Google Meet event attendees are added to
const EVENT_NAME_FALLBACK = "<YOUR_EVENT_NAME>";

const SHEETS_APP = "GoogleSheetsV2CLIAPI";
const SHEETS_CONNECTION = "sheets_demo";
const SPREADSHEET_ID = "<YOUR_SPREADSHEET_ID>";
const WORKSHEET_ID = "0"; // "0" = first tab; change if you log to a different worksheet

const TIME_ZONE = "America/New_York"; // used for the "Registered At" timestamp
const TIME_ZONE_LABEL = "ET";

// Jotform field labels this workflow reads. Rename to match your form.
const FIELDS = {
  firstName: "Name - First Name",
  lastName: "Name - Last Name",
  email: "Email",
  phone: "Phone Number",
  jobTitle: "Job Title",
  company: "Company",
  guestFirstName: "Guest Name - First Name",
  guestLastName: "Guest Name - Last Name",
  guestEmail: "Guest Email",
};

const InputSchema = z
  .object({
    id: z.unknown().nullable().optional(),
    form_id: z.unknown().nullable().optional(),
    created_at: z.string().nullable().optional(),
    answers: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .loose();

const str = (v: unknown): string => {
  if (v === null || v === undefined || v === false) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return "";
};

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

type Obj = Record<string, unknown>;
const asObj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};

// Locate the Jotform payment field by shape (has product + total), so renaming the field doesn't break it.
const findPayment = (answers: Obj): Obj => {
  for (const value of Object.values(answers)) {
    const o = asObj(value);
    if ("total" in o && ("product" in o || "currency" in o)) return o;
  }
  for (const [key, value] of Object.entries(answers)) {
    if (key.endsWith("(raw)") && typeof value === "string") {
      try {
        const o = asObj(JSON.parse(value));
        if ("total" in o) return o;
      } catch {
        /* ignore */
      }
    }
  }
  return {};
};

const processorOf = (payment: Obj): { name: string; data: Obj } => {
  const known: Record<string, string> = {
    stripeData: "Stripe",
    paypalData: "PayPal",
    squareData: "Square",
    authnetData: "Authorize.Net",
    braintreeData: "Braintree",
  };
  for (const [key, label] of Object.entries(known)) {
    if (key in payment) return { name: label, data: asObj(payment[key]) };
  }
  const other = Object.keys(payment).find((k) => k.endsWith("Data"));
  if (other) {
    const n = other.replace(/Data$/, "");
    return { name: n.charAt(0).toUpperCase() + n.slice(1), data: asObj(payment[other]) };
  }
  return { name: "", data: {} };
};

// Finds the "bring a guest?" question by wording, so the exact label can vary.
const findGuestChoice = (answers: Obj): string => {
  const key = Object.keys(answers).find((k) => /guest/i.test(k) && /invite|bring|would you like/i.test(k));
  return key ? str(answers[key]) : "";
};

export default defineDurable({
  name: "paid-event-registration",
  inputSchema: InputSchema,
  run: async (ctx, rawInput) => {
    const input = InputSchema.parse(rawInput ?? {});
    const a = asObj(input.answers);

    // --- Submission details ---
    const submissionId = str(input.id);
    const submittedAt = str(input.created_at);
    const firstName = str(a[FIELDS.firstName]);
    const lastName = str(a[FIELDS.lastName]);
    const email = str(a[FIELDS.email]);
    const phone = str(a[FIELDS.phone]);
    const jobTitle = str(a[FIELDS.jobTitle]);
    const company = str(a[FIELDS.company]);

    const guestChoice = findGuestChoice(a);
    const wantsGuest = /^yes/i.test(guestChoice);
    const guestFirst = wantsGuest ? str(a[FIELDS.guestFirstName]) : "";
    const guestLast = wantsGuest ? str(a[FIELDS.guestLastName]) : "";
    const guestEmail = wantsGuest ? str(a[FIELDS.guestEmail]) : "";

    // --- Payment details ---
    const payment = findPayment(a);
    const processor = processorOf(payment);
    const products = Array.isArray(payment.product)
      ? (payment.product as unknown[]).map(str).filter(Boolean).join("; ")
      : str(payment.product);
    const total = str(payment.total);
    const currency = str(payment.currency);
    const transactionId = str(payment.transactionid);
    const customerId = str(payment.customerid) || str(processor.data.customerID);
    const last4 = str(payment.last4);
    const chargedRaw = processor.data.isCharged;
    const charged =
      chargedRaw === true || chargedRaw === "true" ? "Yes" : chargedRaw === false || chargedRaw === "false" ? "No" : "";

    // --- Build attendee list ---
    const attendees: string[] = [];
    const problems: string[] = [];
    if (isEmail(email)) attendees.push(email);
    else problems.push(email ? `invalid registrant email "${email}"` : "no registrant email on submission");
    if (wantsGuest) {
      if (isEmail(guestEmail)) {
        if (!attendees.includes(guestEmail)) attendees.push(guestEmail);
      } else problems.push(guestEmail ? `invalid guest email "${guestEmail}"` : "guest requested but no guest email");
    }

    // --- Step 1: register for the event (errors captured, never fatal) ---
    let eventName = EVENT_NAME_FALLBACK;
    let eventStart = "";
    let attendeesAdded = "";
    let status = "";

    if (attendees.length === 0) {
      status = `Failed: ${problems.join("; ")}`;
    } else {
      const registration = await ctx.step("add-attendees-to-event", async () => {
        try {
          const res = await sdk.runAction({
            appKey: CALENDAR_APP,
            actionType: "write",
            actionKey: "add_attendees",
            connection: CALENDAR_CONNECTION,
            inputs: { calendarid: CALENDAR_ID, eventid: EVENT_ID, attendees: attendees.join(",") },
          });
          const ev = asObj(res.data?.[0]);
          const start = asObj(ev.start);
          return {
            ok: true as const,
            summary: str(ev.summary),
            start: str(start.dateTime_pretty) || str(start.dateTime) || str(start.date),
            timeZone: str(start.timeZone),
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return { ok: false as const, error: msg.slice(0, 300) };
        }
      });

      if (registration.ok) {
        eventName = registration.summary || EVENT_NAME_FALLBACK;
        eventStart = registration.timeZone ? `${registration.start} (${registration.timeZone})` : registration.start;
        attendeesAdded = attendees.join(", ");
        status = problems.length ? `Registered (warning: ${problems.join("; ")})` : "Registered";
      } else {
        status = `Failed: ${registration.error}`;
      }
    }

    const registeredAt = status.startsWith("Registered")
      ? await ctx.step(
          "capture-registered-at",
          async () =>
            new Date().toLocaleString("en-US", { timeZone: TIME_ZONE, dateStyle: "medium", timeStyle: "short" }) +
            ` ${TIME_ZONE_LABEL}`,
        )
      : "";

    // --- Step 2: log to Google Sheets (always runs) ---
    // COL$A–COL$Y map to the sheet's columns A–Y; see README.md for the expected header order.
    const row = await ctx.step("log-submission-to-sheet", async () =>
      sdk.runAction({
        appKey: SHEETS_APP,
        actionType: "write",
        actionKey: "add_row",
        connection: SHEETS_CONNECTION,
        inputs: {
          spreadsheet: SPREADSHEET_ID,
          worksheet: WORKSHEET_ID,
          "COL$A": submissionId,
          "COL$B": submittedAt,
          "COL$C": firstName,
          "COL$D": lastName,
          "COL$E": email,
          "COL$F": phone,
          "COL$G": jobTitle,
          "COL$H": company,
          "COL$I": guestChoice,
          "COL$J": guestFirst,
          "COL$K": guestLast,
          "COL$L": guestEmail,
          "COL$M": products,
          "COL$N": total,
          "COL$O": currency,
          "COL$P": processor.name,
          "COL$Q": transactionId,
          "COL$R": customerId,
          "COL$S": last4,
          "COL$T": charged,
          "COL$U": eventName,
          "COL$V": eventStart,
          "COL$W": attendeesAdded,
          "COL$X": status,
          "COL$Y": registeredAt,
        },
      }),
    );

    return {
      submissionId,
      registrationStatus: status,
      attendeesAdded,
      eventName,
      eventStart,
      sheetRowWritten: Boolean(row.data?.[0]),
    };
  },
});
