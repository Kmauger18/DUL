// Configuration Firebase du projet DUL.
// Console Firebase › Paramètres du projet › Général › Vos applications › application Web (</>) › « Config ».
// Copiez les valeurs ici. Ces clés ne sont pas secrètes : la sécurité vient des règles (firestore.rules).
export const firebaseConfig = {
  apiKey: "AIzaSyC6fHps182wY5bN6qFJS5VmqRCzZj22DMc",
  authDomain: "dul-espace-projet.firebaseapp.com",
  projectId: "dul-espace-projet",
  storageBucket: "dul-espace-projet.firebasestorage.app",
  messagingSenderId: "173819768561",
  appId: "1:173819768561:web:c5b6c02d2c1fc38c708350"
};

// Envoi de fichiers dans Cloud Storage : demande la formule Blaze.
// En formule Spark (gratuite), laissez false : les documents sont ajoutés par lien (Drive, Nextcloud…).
export const useStorage = false;
