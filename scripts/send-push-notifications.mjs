import { GoogleAuth } from "google-auth-library";

const projectId = process.env.FIREBASE_PROJECT_ID || "hasta-production-fe12d";
const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

if (!serviceAccountJson) {
  throw new Error("Le secret FIREBASE_SERVICE_ACCOUNT_JSON est absent.");
}

const credentials = JSON.parse(serviceAccountJson);
const auth = new GoogleAuth({
  credentials,
  scopes: [
    "https://www.googleapis.com/auth/datastore",
    "https://www.googleapis.com/auth/firebase.messaging"
  ]
});

const client = await auth.getClient();
const tokenResult = await client.getAccessToken();
const accessToken = typeof tokenResult === "string" ? tokenResult : tokenResult.token;

if (!accessToken) throw new Error("Impossible d'obtenir un jeton Google OAuth.");

const apiRoot = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents`;

function field(fields, name) {
  const value = fields?.[name];
  if (!value) return undefined;
  return value.stringValue ?? value.booleanValue ?? value.integerValue ?? value.timestampValue;
}

async function firestoreRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error?.message || `Firestore HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body;
}

async function updateNotification(documentName, status, extraFields = {}) {
  const params = new URLSearchParams();
  params.append("updateMask.fieldPaths", "pushStatus");
  for (const key of Object.keys(extraFields)) params.append("updateMask.fieldPaths", key);

  const fields = { pushStatus: { stringValue: status } };
  for (const [key, value] of Object.entries(extraFields)) {
    if (typeof value === "string") fields[key] = { stringValue: value };
    else if (typeof value === "boolean") fields[key] = { booleanValue: value };
  }

  await firestoreRequest(`${documentName}?${params.toString()}`, {
    method: "PATCH",
    body: JSON.stringify({ fields })
  });
}

const queryResult = await firestoreRequest(`${apiRoot}:runQuery`, {
  method: "POST",
  body: JSON.stringify({
    structuredQuery: {
      from: [{ collectionId: "notifications" }],
      where: {
        fieldFilter: {
          field: { fieldPath: "pushStatus" },
          op: "EQUAL",
          value: { stringValue: "pending" }
        }
      },
      limit: 100
    }
  })
});

const pending = queryResult.filter(item => item.document);
console.log(`Notifications en attente : ${pending.length}`);

for (const item of pending) {
  const document = item.document;
  const fields = document.fields || {};
  const userId = field(fields, "userId");
  const title = "HASTA PRODUCTION";
  const body = field(fields, "message") || `Le statut de votre commande est : ${field(fields, "status") || "mis à jour"}.`;
  const service = field(fields, "service") || "Votre commande";

  try {
    if (!userId) {
      await updateNotification(document.name, "failed", { pushError: "Identifiant client manquant" });
      continue;
    }

    const userDocument = await firestoreRequest(`${apiRoot}/users/${encodeURIComponent(userId)}`);
    const fcmToken = field(userDocument.fields, "fcmToken");

    if (!fcmToken) {
      await updateNotification(document.name, "skipped", { pushError: "Aucun appareil inscrit aux notifications" });
      console.log(`Notification ignorée (aucun jeton) : ${document.name.split("/").pop()}`);
      continue;
    }

    const fcmResponse = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        message: {
          token: fcmToken,
          notification: { title, body: `${service} : ${body}` },
          data: {
            title,
            body: `${service} : ${body}`,
            url: "https://hastaproduction.github.io/HASTA-PRODUCTION-APP/"
          },
          webpush: {
            fcmOptions: { link: "https://hastaproduction.github.io/HASTA-PRODUCTION-APP/" },
            notification: { icon: "https://hastaproduction.github.io/Hasta-pro/images/logo.png" }
          },
          android: { priority: "HIGH" }
        }
      })
    });

    const fcmBody = await fcmResponse.json().catch(() => ({}));
    if (!fcmResponse.ok) {
      const fcmError = fcmBody.error?.message || `FCM HTTP ${fcmResponse.status}`;
      const invalidToken = fcmResponse.status === 404 ||
        fcmBody.error?.details?.some(detail => detail.errorCode === "UNREGISTERED");
      if (invalidToken) {
        await updateNotification(document.name, "failed", { pushError: "Jeton FCM invalide ou expiré" });
      }
      const sendError = new Error(fcmError);
      sendError.status = fcmResponse.status;
      throw sendError;
    }

    await updateNotification(document.name, "sent", { pushSentAt: new Date().toISOString() });
    console.log(`Notification envoyée : ${document.name.split("/").pop()}`);
  } catch (error) {
    console.error(`Échec notification ${document.name.split("/").pop()} : ${error.message}`);
    if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) {
      await updateNotification(document.name, "failed", { pushError: error.message.slice(0, 400) });
    }
    // Les erreurs temporaires restent "pending" et seront retentées au prochain passage.
  }
}
