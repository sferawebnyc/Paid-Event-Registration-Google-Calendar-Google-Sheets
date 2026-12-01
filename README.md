# Zapier Prompt: Paid Event Registration → Google Calendar + Google Sheets

A natural-language prompt for Claude (with Zapier MCP) that builds a complete
event-registration workflow: Jotform submission → add attendee (and guest) to a
Google Meet event → log submission, payment, and registration details to Google Sheets.

## Prerequisites
- Claude with the Zapier MCP connector enabled
- Zapier connections for Jotform, Google Calendar, and Google Sheets
- A Jotform registration form (with payment field and optional guest questions)
- An existing Google Calendar event with Google Meet
- A Google Sheet whose first row contains column headers for the fields below

## Placeholders
| Placeholder | Replace with |
|---|---|
| `{{FORM_NAME}}` | Your Jotform form name |
| `{{EVENT_NAME}}` | Your Google Calendar event title |
| `{{GOOGLE_ACCOUNT}}` | The Google account that owns the calendar and sheet |
| `{{SPREADSHEET_NAME}}` | Your Google Sheet name |
| `{{WORKSHEET_NAME}}` | The tab to write to (e.g., Sheet1) |

## Prompt

```text
Using Zapier, build a workflow for my "{{FORM_NAME}}" Jotform.

Trigger: each new submission to that form.

Step 1 – Register for the event: Add the registrant's email as a guest on the
Google Calendar event "{{EVENT_NAME}}" (the Google Meet event) in the
{{GOOGLE_ACCOUNT}} calendar. If the registrant chose to bring a guest, add the
guest's email too.

Step 2 – Log to Google Sheets: Add a row to {{WORKSHEET_NAME}} of
"{{SPREADSHEET_NAME}}" ({{GOOGLE_ACCOUNT}} account). Map each column by its
header. Include:

- Submission details: submission ID, submitted time, name, email, phone, job
  title, company, and guest details
- Payment details from the submission: product, total, currency, payment
  processor, transaction ID, customer ID, card last 4, and whether it was charged
- Registration confirmation: event name, event start time, guests added,
  registration status, and registered time

If adding guests to the event fails, still write the row, with Registration
Status set to "Failed" and the reason, so no paid registrant is lost.

Use only the {{GOOGLE_ACCOUNT}} Google account for Calendar and Sheets. Test
with the most recent form submission, show me the result, then publish the
workflow as private and enabled.
```

## Workflow source

[`workflow/workflow.ts`](workflow/workflow.ts) is the source of a working version
of this workflow, built from the prompt above. It's a Zapier durable workflow
(Next Gen Zap) written in TypeScript. Account-specific IDs are replaced with
`<PLACEHOLDERS>`.

Use it to see how the workflow is built, or hand it to Claude with Zapier MCP and
ask it to recreate the workflow in your account. Before publishing:

1. Replace `<YOUR_CALENDAR_ID>`, `<YOUR_EVENT_ID>`, `<YOUR_EVENT_NAME>`, and
   `<YOUR_SPREADSHEET_ID>`.
2. Update `FIELDS` to match your Jotform field labels.
3. Set the trigger to **Jotform › New Submission** with your form ID.
4. Bind the `calendar_demo` and `sheets_demo` connection aliases to your own
   Google Calendar and Google Sheets connections.

The Sheets step writes to columns A–Y in this order:

| Col | Header | Col | Header | Col | Header |
|---|---|---|---|---|---|
| A | Submission ID | J | Guest First Name | S | Card Last 4 |
| B | Submitted At | K | Guest Last Name | T | Payment Charged |
| C | First Name | L | Guest Email | U | Event |
| D | Last Name | M | Product | V | Event Start |
| E | Email | N | Payment Total | W | Attendees Added |
| F | Phone | O | Currency | X | Registration Status |
| G | Job Title | P | Payment Processor | Y | Registered At |
| H | Company | Q | Transaction ID | | |
| I | Guest Invited | R | Stripe Customer ID | | |

## Notes
- **Test side effects:** The test run adds a real row to your sheet and sends real
  calendar invites to the test submission's emails. Use test data.
- **Account pinning:** If you have more than one Google account connected in
  Zapier, naming the account explicitly keeps Claude from defaulting to the wrong one.
- **No dedup:** The workflow doesn't check for submissions it has already
  processed. Ask for a "skip if Submission ID already exists" lookup step if you need one.
