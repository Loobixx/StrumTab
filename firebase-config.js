/**
 * Configuration Firebase (Auth + Firestore) pour StrumTab sur GitHub Pages.
 *
 * 1. Créez un projet gratuit sur https://console.firebase.google.com/
 * 2. Ajoutez une application Web (</>) et copiez votre objet `firebaseConfig` ci-dessous.
 * 3. Activez "Authentication > Sign-in method > E-mail/Mot de passe".
 * 4. Créez une base "Firestore Database" (en mode production ou test).
 *
 * Tant que les valeurs restent à "REMPLACER_...", StrumTab utilise automatiquement
 * le coffre local Web Crypto (localStorage) en secours.
 */

export const firebaseConfig = {
  apiKey: 'REMPLACER_PAR_VOTRE_API_KEY',
  authDomain: 'REMPLACER_PAR_VOTRE_PROJET.firebaseapp.com',
  projectId: 'REMPLACER_PAR_VOTRE_PROJECT_ID',
  storageBucket: 'REMPLACER_PAR_VOTRE_PROJET.appspot.com',
  messagingSenderId: 'REMPLACER_PAR_VOTRE_SENDER_ID',
  appId: 'REMPLACER_PAR_VOTRE_APP_ID',
};

export function isFirebaseConfigured() {
  return (
    Boolean(firebaseConfig.apiKey) &&
    !firebaseConfig.apiKey.startsWith('REMPLACER_') &&
    Boolean(firebaseConfig.projectId) &&
    !firebaseConfig.projectId.startsWith('REMPLACER_')
  );
}
