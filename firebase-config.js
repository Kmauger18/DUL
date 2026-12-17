// Configuration Firebase du projet DUL.
// Console Firebase › Paramètres du projet › Général › Vos applications › application Web (</>) › « Config ».
// Copiez les valeurs ici. Ces clés ne sont pas secrètes : la sécurité vient des règles (firestore.rules).
export const firebaseConfig = {
  apiKey: "",
  authDomain: "",
  projectId: "",
  storageBucket: "",
  messagingSenderId: "",
  appId: ""
};

// Envoi de fichiers dans Cloud Storage : demande la formule Blaze.
// En formule Spark (gratuite), laissez false : les documents sont ajoutés par lien (Drive, Nextcloud…).
export const useStorage = false;
