/**
 * Configuration Firebase (Auth + Firestore) pour StrumTab sur GitHub Pages.
 */

export const firebaseConfig = {
  apiKey: 'AIzaSyDhakoH117edqkWeUh3vPmsV3qVJTrPhc0',
  authDomain: 'strumtab-995a9.firebaseapp.com',
  projectId: 'strumtab-995a9',
  storageBucket: 'strumtab-995a9.firebasestorage.app',
  messagingSenderId: '226773489840',
  appId: '1:226773489840:web:4d4d2904432da505150375',
  measurementId: 'G-MFZYQCRMTG',
};

export function isFirebaseConfigured() {
  return (
    Boolean(firebaseConfig.apiKey) &&
    !firebaseConfig.apiKey.startsWith('REMPLACER_') &&
    Boolean(firebaseConfig.projectId) &&
    !firebaseConfig.projectId.startsWith('REMPLACER_')
  );
}
