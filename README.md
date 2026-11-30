# notes

## Google Docs rich-text sync

`Code.gs` is the Google Apps Script web app used by the app. Replace the existing
web app source with this file and deploy a new version while keeping the same
folder ID, API token, and deployment URL. Copy the folder ID and API token
from your existing Apps Script into the two constants at the top of `Code.gs`.
In Apps Script, choose **Deploy → Manage deployments → Edit → New version →
Deploy**. Keep the web app URL unchanged; `script.js` already calls it. The app
and deployed bridge must both be updated for rich-text syncing to work. If the
bridge still returns plain text, the app now reports that version mismatch
instead of silently displaying the note without formatting.

Google Docs notes now round-trip headings, inline text styles, links, lists,
tables, highlights, callouts, images, and the note's app background/font theme.
Text formatting and callout fills are native Google Docs formatting; the saved
app background is restored when the note is reopened in the app. Google Docs'
own page layout and the app's sidebars remain specific to their respective
interfaces.