# In-app workspace data exports

NEXOpsFlow generates exports inside the application. Open **My Workspace → Tools → Workspace files** and use **Generate a downloadable export**.

## Export datasets

- **Workspace overview:** a combined file containing the current workspace's task records, deliverables and file metadata.
- **My assigned tasks:** tasks assigned to the signed-in member.
- **Workspace deliverables:** deliverable records visible in the current workspace.
- **Workspace file index:** metadata for files stored in the current workspace. It does not include the contents of uploaded files.

## Formats

CSV, JSON, JSONL, Markdown, HTML, plain text, XML, YAML and ZIP. ZIP contains CSV and JSON copies plus a manifest.

## Storage and permissions

Generated files are saved to the existing private `nexops-workspace-files` Supabase Storage bucket and registered in the existing `public.workspace_files` table. They then appear in the same in-app list as uploaded files and use the existing authenticated download route. No public bucket URL is created and no second file service or export database is added.

All exports are scoped to the selected workspace. Task exports are limited to tasks assigned to the signed-in member, matching the current My Tasks view. Deliverable and file-index exports follow the workspace membership and row-level security controls already used by the application.

Each source dataset is capped at 1,500 records per export. If a source contains more records, the export metadata marks it as truncated and reports the total count. The resulting file must remain under the existing 20 MiB per-file storage limit. If the generated output exceeds that limit, the export is rejected with a clear message; it is not silently saved partially.

Exports are data snapshots. Generating one does not approve a deliverable, execute a workflow, change a production website or deploy code.
