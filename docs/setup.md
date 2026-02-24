# Setup

## 1. Create Apps Script project
1. Create a Google Sheet.
2. Open Extensions -> Apps Script.
3. Copy files from `apps-script/src/` into project files.
4. Replace manifest with `apps-script/appsscript.json`.

## 2. Initialize schema
1. Reload sheet.
2. Use menu `Speaker Ops -> Initialize / Verify Schema`.
3. Confirm tabs were created and headers match expected schema.

## 3. Set config defaults
1. Open `Config` tab.
2. Verify keys exist:
- `DRY_RUN=true`
- `MAX_BATCH_SIZE=20`
- `MAX_RETRIES=4`
- `ALLOWED_DOMAINS=` (comma-separated; blank disables restriction)
- `DEFAULT_FROM_NAME=Speaker Operations`

## 4. Authorize scopes
Run each menu item once to grant permissions:
- Validate Data
- Queue Emails
- Sync Calendar
- Process Queue

## 5. Load sample data (optional)
Import CSV files from `samples/` into matching tabs.

## 6. Go-live recommendation
- Keep `DRY_RUN=true` until test checklist passes.
- Then set `DRY_RUN=false`.
