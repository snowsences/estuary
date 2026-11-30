# Independent scheduled backup (Windows)

This optional local tool is separate from the browser. It reads the owner’s cloud documents in one read-only Firestore transaction and writes an authenticated, password-encrypted file compatible with Estuary’s existing restore dialog. It includes raw cloud recovery evidence and never writes to Firebase or deletes old backups. Unsynced device-only edits are not in cloud backups; use the local recovery export for those.

## Before use

1. Install Node.js 22+ and obtain a dedicated, least-privilege Google Cloud identity with Firestore read-only access (for example Cloud Datastore Viewer). Do not reuse an administrator or deployment identity. Configure Application Default Credentials for the Windows user running the task, outside the repository. Do not commit credential files or put a service account key in the web app.
2. From a **local checkout** of this repository, install the Admin SDK: `npm install --no-save --no-package-lock firebase-admin@13.6.0`. This tool is not part of the browser bundle. Review its separate dependency audit before deploying it. Its Firestore client prefers REST.
3. Create a private JSON configuration outside the repository with these keys (replace the placeholders):
   ```json
   {"projectId":"your-firebase-project","ownerUid":"your-authorized-uid","destination":"D:\\EstuaryBackups","passwordFile":"C:\\Private\\estuary-backup-password.txt"}
   ```
   Create the destination on a separate NTFS drive (or a synced NTFS folder). The password file contains a strong unique password, at least 12 characters. Restrict the configuration, password and credentials to the scheduled-task Windows account using NTFS permissions. Keep the recovery password independently. Do not put it in task arguments or command history.
4. Test manually: `node tools/backup.cjs "C:\\Private\\estuary-backup-config.json"`. Verify a generated file by decrypting it in an isolated test environment; do not restore it onto the live budget to test.
5. In Windows Task Scheduler, create a daily task running under that same identity. Program: the absolute path to `node.exe`. Arguments: the absolute paths to `tools/backup.cjs` and the private config, both quoted. Start in: the local checkout directory. Set “Do not start a new instance” if already running; enable task history and configure failure notifications/monitoring appropriate for your PC.

The backup is successful only if the command exits 0. It verifies the encrypted file by reopening and decrypting it, and atomically publishes a unique filename using a hard link. A filesystem without hard-link support fails visibly and leaves a verified .partial file for manual recovery. No overwrite or retention deletion is automatic. A cloud budget missing its settings or all month records is refused. The service account may see other data in the same project under its IAM scope; use the narrowest available project/account access.

No actual identity, credentials, scheduler task, or production backup has been created from GitHub. These steps require access to your Windows PC and Firebase/Google Cloud project. Keep the existing browser backup feature as an independent layer.
