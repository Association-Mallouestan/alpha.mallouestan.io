/** Authentification et requêtes Google Drive / Docs en lecture seule. */
import { createSign } from "node:crypto";

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function googleAccessToken(serviceAccountJson) {
  /** @type {ServiceAccountCredentials} */
  const credentials = JSON.parse(serviceAccountJson);
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(JSON.stringify({
    iss: credentials.client_email,
    scope: "https://www.googleapis.com/auth/drive.readonly https://www.googleapis.com/auth/documents.readonly",
    aud: credentials.token_uri,
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${signer.sign(credentials.private_key, "base64url")}`;
  const response = await fetch(credentials.token_uri, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new Error(`Google OAuth returned ${response.status}: ${await response.text()}`);
  return (await response.json()).access_token;
}

/** Ouvre une connexion ; les quatre méthodes partagent le même jeton. */
export async function connectToGoogleDrive(serviceAccountJson) {
  const accessToken = await googleAccessToken(serviceAccountJson);

  async function driveRequest(url) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Google Drive API returned ${response.status}: ${body.slice(0, 500)}`);
    }

    return response;
  }

  async function listFolder(folder) {
    const files = [];
    let pageToken;

    do {
      const parameters = new URLSearchParams({
        q: `'${folder.replace(/'/g, "\\'")}' in parents and trashed = false`,
        fields: "nextPageToken,files(id,name,mimeType,modifiedTime,md5Checksum,webViewLink)",
        orderBy: "folder,name",
        pageSize: "1000",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
      });
      if (pageToken) parameters.set("pageToken", pageToken);

      const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${parameters}`);
      const payload = await response.json();
      files.push(...(payload.files || []));
      pageToken = payload.nextPageToken;
    } while (pageToken);

    return files;
  }

  async function exportMarkdown(fileId) {
    const parameters = new URLSearchParams({ mimeType: "text/markdown" });
    const response = await driveRequest(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?${parameters}`,
    );
    return response.text();
  }

  async function downloadFile(fileId) {
    const response = await driveRequest(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    );
    return Buffer.from(await response.arrayBuffer());
  }

  return { request: driveRequest, listFolder, exportMarkdown, downloadFile };
}
