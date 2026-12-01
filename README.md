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

## Notes
- **Test side effects:** The test run adds a real row to your sheet and sends real
  calendar invites to the test submission's emails. Use test data.
- **Account pinning:** If you have more than one Google account connected in
  Zapier, naming the account explicitly keeps Claude from defaulting to the wrong one.
- **No dedup:** The workflow doesn't check for submissions it has already
  processed. Ask for a "skip if Submission ID already exists" lookup step if you need one.
