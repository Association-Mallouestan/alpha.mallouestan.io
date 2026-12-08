/**
 * Domain: Google Drive.
 * Declares optional Google Workspace content modules and their MIME contracts.
 */
export const googleDriveModules = Object.freeze({
  "google-docs": Object.freeze({
    configKey: "documents",
    defaultEnabled: true,
    mimeType: "application/vnd.google-apps.document",
    apiScope: "https://www.googleapis.com/auth/documents.readonly",
  }),
});
