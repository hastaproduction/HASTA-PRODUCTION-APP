import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, updateProfile
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, query, where, getDocs, addDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getMessaging, getToken, isSupported, onMessage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging.js";

const firebaseConfig = {
  apiKey: "AIzaSyAuciV82FMNcS8eaTmKoRhW6MaZhbuSeCQ",
  authDomain: "hasta-production-fe12d.firebaseapp.com",
  projectId: "hasta-production-fe12d",
  storageBucket: "hasta-production-fe12d.firebasestorage.app",
  messagingSenderId: "157338257092",
  appId: "1:157338257092:web:ea5f605428fa74a5b1ab91"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const VAPID_PUBLIC_KEY = "BL9_AxYNXGpriIeghhTJdDlq5g0oEKSTIriiyZ-Kq6PpW5m9JrBIMvjtc4so8hKFaPRPXyKby49GnraKBdroSp8";
let messaging = null;
let foregroundMessageHandlerReady = false;

const $ = (id) => document.getElementById(id);
const authView = $("clientAuthView");
const accountView = $("clientAccountView");
const form = $("clientAuthForm");
const feedback = $("clientFeedback");
let registerMode = false;

function message(text, type = "") {
  if (!feedback) return;
  feedback.textContent = text;
  feedback.className = "client-feedback" + (type ? " " + type : "");
}

function setMode(register) {
  registerMode = register;
  $("clientLoginTab").classList.toggle("active", !register);
  $("clientRegisterTab").classList.toggle("active", register);
  $("clientNameField").hidden = !register;
  $("clientPassword").autocomplete = register ? "new-password" : "current-password";
  $("clientSubmit").textContent = register ? "Créer mon compte" : "Se connecter";
  message(register ? "Renseignez votre nom, votre e-mail et un mot de passe d'au moins 6 caractères." : "Connectez-vous pour accéder à votre espace personnel.");
}

$("clientLoginTab").addEventListener("click", () => setMode(false));
$("clientRegisterTab").addEventListener("click", () => setMode(true));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const email = $("clientEmail").value.trim();
  const password = $("clientPassword").value;
  const name = $("clientName").value.trim();
  const submit = $("clientSubmit");
  submit.disabled = true;
  message("Connexion en cours…");
  try {
    if (registerMode) {
      if (!name) throw new Error("Veuillez saisir votre nom complet.");
      const credential = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(credential.user, { displayName: name });
      await setDoc(doc(db, "users", credential.user.uid), {
        uid: credential.user.uid,
        name,
        email,
        createdAt: new Date().toISOString()
      });
      message("Votre compte a été créé avec succès.", "success");
    } else {
      await signInWithEmailAndPassword(auth, email, password);
      message("Connexion réussie.", "success");
    }
    form.reset();
  } catch (error) {
    const errors = {
      "auth/email-already-in-use": "Cette adresse e-mail possède déjà un compte. Connectez-vous.",
      "auth/invalid-email": "L'adresse e-mail n'est pas valide.",
      "auth/weak-password": "Le mot de passe doit contenir au moins 6 caractères.",
      "auth/invalid-credential": "E-mail ou mot de passe incorrect.",
      "auth/network-request-failed": "Connexion Internet impossible. Réessayez."
    };
    message(errors[error.code] || error.message || "Une erreur est survenue.", "error");
  } finally {
    submit.disabled = false;
  }
});

async function showAccount(user) {
  authView.hidden = true;
  accountView.hidden = false;
  const name = user.displayName || user.email?.split("@")[0] || "Client";
  $("clientWelcome").textContent = "Bonjour, " + name;
  $("clientAccountEmail").textContent = user.email || "";
  $("clientProfileName").textContent = name;
  $("clientOrderCount").textContent = "…";
  $("clientOrdersMessage").textContent = "Chargement de vos commandes…";
  $("clientOrdersList").replaceChildren();
  try {
    const profile = await getDoc(doc(db, "users", user.uid));
    if (profile.exists() && profile.data().name) {
      $("clientProfileName").textContent = profile.data().name;
      $("clientWelcome").textContent = "Bonjour, " + profile.data().name;
    }
    const ordersQuery = query(collection(db, "orders"), where("userId", "==", user.uid));
    const snapshot = await getDocs(ordersQuery);
    $("clientOrderCount").textContent = String(snapshot.size);
    if (snapshot.empty) {
      $("clientOrdersMessage").textContent = "Aucune commande enregistrée pour le moment.";
    } else {
      $("clientOrdersMessage").textContent = "Voici vos commandes enregistrées :";
      snapshot.forEach((item) => {
        const data = item.data();
        const status = ["Reçue", "En cours", "Terminée", "Annulée"].includes(data.status) ? data.status : "Reçue";
        const li = document.createElement("li");
        li.className = "client-order-card";

        const heading = document.createElement("div");
        heading.className = "client-order-heading";
        const service = document.createElement("strong");
        service.className = "client-order-service";
        service.textContent = data.service || "Commande";
        const badge = document.createElement("span");
        badge.className = "order-status-badge status-" + status.toLowerCase().replaceAll(" ", "-");
        badge.textContent = status;
        heading.append(service, badge);

        const date = document.createElement("p");
        date.className = "client-order-date";
        const parsedDate = data.createdAt ? new Date(data.createdAt) : null;
        date.textContent = parsedDate && !Number.isNaN(parsedDate.getTime())
          ? "Passée le " + parsedDate.toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" })
          : "Date non renseignée";

        const description = document.createElement("p");
        description.className = "client-order-description";
        description.textContent = data.description || "Aucune description fournie.";

        li.append(heading, date, description);

        if (status === "Annulée") {
          const cancelled = document.createElement("p");
          cancelled.className = "client-order-cancelled";
          cancelled.textContent = "Cette commande a été annulée.";
          li.appendChild(cancelled);
        } else {
          const stages = ["Reçue", "En cours", "Terminée"];
          const currentStage = stages.indexOf(status);
          const progress = document.createElement("div");
          progress.className = "order-progress";
          progress.setAttribute("role", "group");
          progress.setAttribute("aria-label", "Progression : " + status);
          const track = document.createElement("div");
          track.className = "order-progress-track";
          const fill = document.createElement("span");
          fill.className = "order-progress-fill";
          fill.style.width = ((currentStage + 1) / stages.length * 100) + "%";
          track.appendChild(fill);
          const steps = document.createElement("div");
          steps.className = "order-progress-steps";
          stages.forEach((stage, index) => {
            const step = document.createElement("span");
            step.className = "order-progress-step" + (index <= currentStage ? " is-complete" : "");
            step.textContent = stage;
            steps.appendChild(step);
          });
          progress.append(track, steps);
          li.appendChild(progress);
        }
        if (data.amount !== undefined && Number.isFinite(Number(data.amount))) {
          const amount = document.createElement("p");
          amount.className = "client-order-amount";
          amount.textContent = "Montant à payer : " + Number(data.amount).toLocaleString("fr-FR") + " FCFA";
          const invoiceButton = document.createElement("button");
          invoiceButton.type = "button";
          invoiceButton.className = "invoice-download";
          invoiceButton.textContent = "Télécharger ma facture PDF";
          invoiceButton.addEventListener("click", () => downloadOrderInvoice({
            id: item.id, data, clientName: $("clientProfileName").textContent
          }));
          li.append(amount, invoiceButton);
        } else {
          const amountPending = document.createElement("p");
          amountPending.className = "client-order-amount-pending";
          amountPending.textContent = "Montant : en attente de confirmation";
          li.appendChild(amountPending);
        }
        $("clientOrdersList").appendChild(li);
      });
    }
    await loadClientNotifications(user);
    if ((user.email || "").toLowerCase() === ADMIN_EMAIL) await showAdminDashboard(user);
  } catch (error) {
    $("clientOrderCount").textContent = "—";
    $("clientOrdersMessage").textContent = "Historique indisponible pour le moment. Vérifiez les règles de sécurité Firestore.";
    console.error("Chargement espace client :", error);
  }
}



/* FACTURE PDF CLIENT */
async function downloadOrderInvoice({ id, data, clientName }) {
  try {
    const { jsPDF } = await import("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.2/jspdf.es.min.js");
    const pdf = new jsPDF();
    const date = data.createdAt ? new Date(data.createdAt) : new Date();
    const invoiceNumber = "HP-" + id.slice(-8).toUpperCase();
    const money = Number(data.amount).toLocaleString("fr-FR") + " FCFA";
    pdf.setFillColor(9, 20, 13);
    pdf.rect(0, 0, 210, 42, "F");
    pdf.setTextColor(90, 245, 145);
    pdf.setFontSize(20);
    pdf.text("HASTA PRODUCTION", 15, 19);
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(10);
    pdf.text("La passion de la créativité", 15, 28);
    pdf.setTextColor(25, 35, 28);
    pdf.setFontSize(18);
    pdf.text("FACTURE", 15, 60);
    pdf.setFontSize(10);
    pdf.text("N° : " + invoiceNumber, 15, 70);
    pdf.text("Date : " + date.toLocaleDateString("fr-FR"), 15, 77);
    pdf.setFontSize(12);
    pdf.text("Client", 15, 96);
    pdf.setFontSize(10);
    pdf.text(String(clientName || data.customerName || "Client"), 15, 104);
    pdf.text(String(data.customerEmail || ""), 15, 111);
    pdf.setFontSize(12);
    pdf.text("Détail de la commande", 15, 132);
    pdf.setFontSize(10);
    const serviceLines = pdf.splitTextToSize(String(data.service || "Service HASTA PRODUCTION"), 175);
    pdf.text(serviceLines, 15, 142);
    const descriptionLines = pdf.splitTextToSize(String(data.description || "—"), 175);
    pdf.text(descriptionLines, 15, 154);
    const totalY = Math.max(178, 160 + descriptionLines.length * 6);
    pdf.setDrawColor(53, 232, 117);
    pdf.line(15, totalY, 195, totalY);
    pdf.setFontSize(13);
    pdf.text("TOTAL À PAYER", 15, totalY + 12);
    pdf.setTextColor(15, 135, 65);
    pdf.setFontSize(16);
    pdf.text(money, 195, totalY + 12, { align: "right" });
    pdf.setTextColor(90, 100, 93);
    pdf.setFontSize(9);
    pdf.text("Merci pour votre confiance.", 15, 280);
    pdf.text("HASTA PRODUCTION — Mali", 15, 286);
    pdf.save("Facture-" + invoiceNumber + ".pdf");
  } catch (error) {
    console.error("Création facture PDF :", error);
    alert("Impossible de créer la facture. Vérifiez votre connexion Internet puis réessayez.");
  }
}

/* NOTIFICATIONS PUSH ANDROID / WEB */
async function enablePushNotifications(user, button, statusBox) {
  if (window.HastaNativePush?.isNative) {
    button.disabled = true;
    button.textContent = "Activation…";
    try {
      const token = await window.HastaNativePush.register();
      await setDoc(doc(db, "users", user.uid), {
        fcmToken: token,
        fcmTokenUpdatedAt: new Date().toISOString(),
        fcmPlatform: "android"
      }, { merge: true });
      statusBox.textContent = "Notifications Android activées sur cet appareil.";
      button.textContent = "Notifications activées";
      await window.HastaNativePush.onReceived(notification => {
        const title = notification.title || "HASTA PRODUCTION";
        const body = notification.body || "Une mise à jour est disponible.";
        statusBox.textContent = title + " — " + body;
      });
    } catch (error) {
      console.error("Activation des notifications Android natives :", error);
      statusBox.textContent = error.message || "Impossible d'activer les notifications natives.";
      button.disabled = false;
      button.textContent = "Réessayer l'activation";
    }
    return;
  }
  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    statusBox.textContent = "Ce navigateur ne prend pas en charge les notifications push.";
    return;
  }
  button.disabled = true;
  button.textContent = "Activation…";
  try {
    if (!(await isSupported())) throw new Error("Ce navigateur ne prend pas en charge Firebase Cloud Messaging.");
    if (Notification.permission === "denied") {
      throw new Error("Les notifications sont bloquées dans les paramètres du navigateur. Autorisez-les pour ce site.");
    }
    const permission = Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Autorisation refusée. Vous pourrez réessayer depuis les paramètres du site.");
    messaging = messaging || getMessaging(app);
    const registration = await navigator.serviceWorker.ready;
    const token = await getToken(messaging, {
      vapidKey: VAPID_PUBLIC_KEY,
      serviceWorkerRegistration: registration
    });
    if (!token) throw new Error("Firebase n'a pas pu créer le jeton de notification. Réessayez.");
    await setDoc(doc(db, "users", user.uid), {
      fcmToken: token,
      fcmTokenUpdatedAt: new Date().toISOString()
    }, { merge: true });
    statusBox.textContent = "Notifications activées sur cet appareil.";
    button.textContent = "Notifications activées";
    button.disabled = true;
    if (!foregroundMessageHandlerReady) {
      onMessage(messaging, payload => {
        const title = payload.notification?.title || "HASTA PRODUCTION";
        const body = payload.notification?.body || "Une mise à jour est disponible.";
        statusBox.textContent = title + " — " + body;
      });
      foregroundMessageHandlerReady = true;
    }
  } catch (error) {
    console.error("Activation des notifications push :", error);
    statusBox.textContent = error.message || "Impossible d'activer les notifications.";
    button.disabled = false;
    button.textContent = "Réessayer l'activation";
  }
}

/* CENTRE DE NOTIFICATIONS CLIENT */
async function loadClientNotifications(user) {
  let panel = $("clientNotifications");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "clientNotifications";
    panel.className = "client-notifications";
    panel.innerHTML = '<div class="notification-heading"><div><span class="client-kicker">Restez informé</span><h3>Mes notifications</h3></div><span id="notificationUnread" class="notification-count">0 nouvelle</span></div><p id="notificationMessage" class="notification-message">Chargement des notifications…</p><button type="button" id="enablePushNotifications" class="notification-read">Activer les notifications sur mon téléphone</button><p id="pushNotificationStatus" class="notification-message">Recevez les alertes même lorsque l’application est fermée.</p><ul id="notificationList" class="notification-list"></ul>';
    const ordersPanel = document.querySelector(".client-orders");
    if (ordersPanel) ordersPanel.after(panel);
  }
  const list = $("notificationList");
  const messageBox = $("notificationMessage");
  const unreadBadge = $("notificationUnread");
  const pushButton = $("enablePushNotifications");
  const pushStatus = $("pushNotificationStatus");
  if (!list || !messageBox || !unreadBadge) return;
  if (pushButton && !pushButton.dataset.bound) {
    pushButton.dataset.bound = "true";
    pushButton.addEventListener("click", () => enablePushNotifications(user, pushButton, pushStatus));
  }
  if (pushButton && window.HastaNativePush?.isNative) {
    pushButton.textContent = "Activer les notifications sur mon téléphone";
    pushButton.disabled = false;
    if (pushStatus) pushStatus.textContent = "Recevez les alertes de vos commandes sur cet appareil Android.";
  } else if (pushButton && "Notification" in window && Notification.permission === "granted") {
    pushButton.textContent = "Terminer l'activation des notifications";
    pushButton.disabled = false;
    if (pushStatus) pushStatus.textContent = "Autorisation accordée. Appuyez sur le bouton pour enregistrer ce téléphone auprès de Firebase.";
  }
  list.replaceChildren();
  messageBox.textContent = "Chargement des notifications…";
  try {
    const notificationsQuery = query(collection(db, "notifications"), where("userId", "==", user.uid));
    const snapshot = await getDocs(notificationsQuery);
    const notifications = snapshot.docs.map(item => ({ id: item.id, data: item.data() }));
    notifications.sort((a, b) => String(b.data.createdAt || "").localeCompare(String(a.data.createdAt || "")));
    const unread = notifications.filter(item => item.data.read !== true).length;
    unreadBadge.textContent = unread + (unread > 1 ? " nouvelles" : " nouvelle");
    if (!notifications.length) {
      messageBox.textContent = "Vous n'avez pas encore de notification.";
      return;
    }
    messageBox.textContent = "Les mises à jour de vos commandes apparaîtront ici.";
    notifications.forEach(({ id, data }) => {
      const item = document.createElement("li");
      item.className = "notification-item" + (data.read === true ? " is-read" : " is-unread");
      const heading = document.createElement("strong");
      heading.textContent = (data.read === true ? "Mise à jour" : "Nouvelle mise à jour") + " — " + (data.service || "Votre commande");
      const body = document.createElement("p");
      body.textContent = data.message || ("Le statut de votre commande est maintenant : " + (data.status || "mis à jour") + ".");
      const date = document.createElement("small");
      date.textContent = data.createdAt ? new Date(data.createdAt).toLocaleString("fr-FR") : "";
      item.append(heading, body, date);
      if (data.read !== true) {
        const readButton = document.createElement("button");
        readButton.type = "button";
        readButton.className = "notification-read";
        readButton.textContent = "Marquer comme lue";
        readButton.addEventListener("click", async () => {
          readButton.disabled = true;
          try {
            await updateDoc(doc(db, "notifications", id), { read: true });
            await loadClientNotifications(user);
          } catch (error) {
            console.error("Lecture notification :", error);
            readButton.disabled = false;
            readButton.textContent = "Réessayer";
          }
        });
        item.appendChild(readButton);
      }
      list.appendChild(item);
    });
  } catch (error) {
    console.error("Chargement des notifications :", error);
    messageBox.textContent = "Notifications indisponibles. Vérifiez les règles de sécurité Firestore.";
    unreadBadge.textContent = "—";
  }
}

onAuthStateChanged(auth, (user) => {
  if (user) showAccount(user);
  else {
    authView.hidden = false;
    accountView.hidden = true;
  }
});

$("clientLogout").addEventListener("click", async () => {
  try {
    await signOut(auth);
    setMode(false);
    message("Vous êtes déconnecté.", "success");
  } catch {
    message("Impossible de vous déconnecter. Réessayez.", "error");
  }
});



/* TABLEAU DE BORD ADMINISTRATEUR — accès réservé par e-mail et règles Firestore */
const ADMIN_EMAIL = "abdoualioumaiga32@gmail.com".toLowerCase();
const ADMIN_STATUSES = ["Reçue", "En cours", "Terminée", "Annulée"];

async function showAdminDashboard(user) {
  if ((user.email || "").toLowerCase() !== ADMIN_EMAIL) return;

  let panel = $("adminDashboard");
  if (!panel) {
    panel = document.createElement("section");
    panel.id = "adminDashboard";
    panel.className = "admin-dashboard";
    panel.innerHTML = '<div class="admin-heading"><div><span class="client-kicker">Administration sécurisée</span><h3>Gestion des commandes</h3></div><span class="admin-mark">HP ADMIN</span></div><p class="admin-intro">Toutes les commandes reçues par HASTA PRODUCTION.</p><div class="admin-summary"><span>Commandes enregistrées</span><strong id="adminTotal">0</strong></div><p id="adminFeedback" class="admin-feedback" aria-live="polite">Chargement des commandes…</p><div id="adminOrders" class="admin-orders"></div>';
    $("clientLogout").before(panel);
  }

  const list = $("adminOrders");
  const feedbackBox = $("adminFeedback");
  const total = $("adminTotal");
  list.replaceChildren();
  feedbackBox.textContent = "Chargement des commandes…";

  try {
    const snapshot = await getDocs(collection(db, "orders"));
    total.textContent = String(snapshot.size);
    if (snapshot.empty) {
      feedbackBox.textContent = "Aucune commande enregistrée pour le moment.";
      return;
    }
    feedbackBox.textContent = "Vous pouvez consulter chaque demande et mettre son statut à jour.";

    const orders = snapshot.docs.map((item) => ({ id: item.id, data: item.data() }));
    orders.sort((a, b) => String(b.data.createdAt || "").localeCompare(String(a.data.createdAt || "")));

    orders.forEach(({ id, data }) => {
      const card = document.createElement("article");
      card.className = "admin-order-card";

      const title = document.createElement("h4");
      title.textContent = data.service || "Commande sans titre";

      const details = document.createElement("p");
      details.className = "admin-order-details";
      details.textContent = "Client : " + (data.customerName || "Non renseigné") +
        " · E-mail : " + (data.customerEmail || "Non renseigné");

      const description = document.createElement("p");
      description.className = "admin-order-description";
      description.textContent = data.description || "Aucune description.";

      const date = document.createElement("small");
      date.textContent = "Date : " + (data.createdAt || "Non renseignée");

      const controls = document.createElement("div");
      controls.className = "admin-order-controls";
      const select = document.createElement("select");
      select.setAttribute("aria-label", "Statut de la commande");
      ADMIN_STATUSES.forEach((status) => {
        const option = document.createElement("option");
        option.value = status;
        option.textContent = status;
        select.appendChild(option);
      });
      select.value = ADMIN_STATUSES.includes(data.status) ? data.status : "Reçue";

      const save = document.createElement("button");
      save.type = "button";
      save.className = "admin-save-status";
      save.textContent = "Enregistrer le statut";
      save.addEventListener("click", async () => {
        save.disabled = true;
        save.textContent = "Mise à jour…";
        try {
          const previousStatus = data.status || "Reçue";
          const newStatus = select.value;
          await updateDoc(doc(db, "orders", id), { status: newStatus });
          if (newStatus !== previousStatus && data.userId) {
            const statusMessages = {
              "Reçue": "Votre commande a bien été reçue par HASTA PRODUCTION.",
              "En cours": "Bonne nouvelle ! Le travail sur votre commande a commencé.",
              "Terminée": "Votre commande est terminée. Merci d'avoir choisi HASTA PRODUCTION !",
              "Annulée": "Le statut de votre commande a été changé en annulée. Contactez-nous si besoin."
            };
            await addDoc(collection(db, "notifications"), {
              userId: data.userId,
              orderId: id,
              service: data.service || "Votre commande",
              status: newStatus,
              message: statusMessages[newStatus] || ("Le statut de votre commande est : " + newStatus + "."),
              read: false,
              pushStatus: "pending",
              createdAt: new Date().toISOString()
            });
            data.status = newStatus;
            feedbackBox.textContent = "Statut mis à jour et notification envoyée au client.";
          } else {
            data.status = newStatus;
            feedbackBox.textContent = "Statut mis à jour avec succès.";
          }
          feedbackBox.className = "admin-feedback success";
          save.textContent = "Enregistré ✓";
        } catch (error) {
          console.error("Mise à jour du statut :", error);
          feedbackBox.textContent = "Mise à jour refusée. Vérifiez les règles Firestore publiées.";
          feedbackBox.className = "admin-feedback error";
          save.textContent = "Réessayer";
        } finally {
          save.disabled = false;
        }
      });

      controls.append(select, save);

      const amountControls = document.createElement("div");
      amountControls.className = "admin-amount-controls";
      const amountInput = document.createElement("input");
      amountInput.type = "number";
      amountInput.min = "1";
      amountInput.step = "1";
      amountInput.inputMode = "numeric";
      amountInput.placeholder = "Montant en FCFA";
      amountInput.setAttribute("aria-label", "Montant de la commande en FCFA");
      amountInput.value = Number.isFinite(Number(data.amount)) && data.amount !== undefined ? String(data.amount) : "";
      const saveAmount = document.createElement("button");
      saveAmount.type = "button";
      saveAmount.className = "admin-save-amount";
      saveAmount.textContent = "Enregistrer le montant";
      saveAmount.addEventListener("click", async () => {
        const amount = Number(amountInput.value);
        if (!Number.isSafeInteger(amount) || amount <= 0) {
          feedbackBox.textContent = "Saisissez un montant entier supérieur à zéro.";
          feedbackBox.className = "admin-feedback error";
          return;
        }
        saveAmount.disabled = true;
        saveAmount.textContent = "Enregistrement…";
        try {
          await updateDoc(doc(db, "orders", id), { amount });
          data.amount = amount;
          feedbackBox.textContent = "Montant enregistré. Le client peut télécharger sa facture.";
          feedbackBox.className = "admin-feedback success";
          saveAmount.textContent = "Montant enregistré ✓";
        } catch (error) {
          console.error("Enregistrement du montant :", error);
          feedbackBox.textContent = "Montant non enregistré. Vérifiez les règles Firestore publiées.";
          feedbackBox.className = "admin-feedback error";
          saveAmount.textContent = "Réessayer";
        } finally {
          saveAmount.disabled = false;
        }
      });
      amountControls.append(amountInput, saveAmount);
      card.append(title, details, description, date, controls, amountControls);
      list.appendChild(card);
    });
  } catch (error) {
    console.error("Chargement du tableau administrateur :", error);
    total.textContent = "—";
    feedbackBox.textContent = "Accès refusé ou impossible de charger les commandes. Vérifiez les règles Firestore.";
    feedbackBox.className = "admin-feedback error";
  }
}

/* ENREGISTREMENT DES COMMANDES CLIENT */
const orderForm = $("orderForm");
if (orderForm) {
  orderForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const user = auth.currentUser;
    if (!user) {
      alert("Connectez-vous à votre espace client avant d'enregistrer une commande.");
      $("espace-client")?.scrollIntoView({ behavior: "smooth" });
      setMode(false);
      return;
    }

    const name = $("nom").value.trim();
    const service = $("service").value;
    const description = $("description").value.trim();
    const submit = orderForm.querySelector('button[type="submit"]');
    const originalText = submit.textContent;
    submit.disabled = true;
    submit.textContent = "Enregistrement…";

    const whatsappText =
      "Bonjour HASTA PRODUCTION !\\n\\n" +
      "Je souhaite passer une commande.\\n\\n" +
      "Nom : " + name + "\\n" +
      "Service : " + service + "\\n" +
      "Projet : " + description;
    const whatsappUrl = "https://wa.me/22375962865?text=" + encodeURIComponent(whatsappText);

    try {
      await addDoc(collection(db, "orders"), {
        userId: user.uid,
        customerName: name,
        customerEmail: user.email || "",
        service,
        description,
        status: "Reçue",
        createdAt: new Date().toISOString()
      });
      await showAccount(user);
      alert("Votre commande a été enregistrée dans votre espace client. WhatsApp va s'ouvrir pour nous transmettre votre demande.");
      window.location.href = whatsappUrl;
    } catch (error) {
      console.error("Enregistrement de commande :", error);
      alert("La commande n'a pas pu être enregistrée. Vérifiez votre connexion et réessayez. Votre demande n'a pas été envoyée.");
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
}
