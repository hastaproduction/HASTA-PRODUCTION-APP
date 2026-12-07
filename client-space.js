import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithEmailAndPassword, signOut, updateProfile
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  getFirestore, doc, setDoc, getDoc, collection, query, where, getDocs
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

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
        const li = document.createElement("li");
        li.textContent = [data.service || "Commande", data.status || "En attente", data.createdAt || ""].filter(Boolean).join(" · ");
        $("clientOrdersList").appendChild(li);
      });
    }
  } catch (error) {
    $("clientOrderCount").textContent = "—";
    $("clientOrdersMessage").textContent = "Historique indisponible pour le moment. Vérifiez les règles de sécurité Firestore.";
    console.error("Chargement espace client :", error);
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
