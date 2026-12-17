import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getFirestore, initializeFirestore, memoryLocalCache } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

const firebaseConfig = {
    apiKey: "AIzaSyB84uWdhZK08M6PNpL0PtB9sfa26EfmjCQ",
    authDomain: "quasar-erp-b26d5.firebaseapp.com",
    projectId: "quasar-erp-b26d5",
    storageBucket: "quasar-erp-b26d5.firebasestorage.app",
    messagingSenderId: "317018641428",
    appId: "1:317018641428:web:abcc068eec07827c140301"
};

const app = initializeApp(firebaseConfig);
let firestoreDb;
try {
    firestoreDb = initializeFirestore(app, {
        // Memory cache: the multi-tab IndexedDB cache of SDK 10.7.1 can crash for good after a network drop
        // ("INTERNAL ASSERTION FAILED: Unexpected state"), which then breaks every read until a full reload.
        localCache: memoryLocalCache(),
        experimentalForceLongPolling: true,
        useFetchStreams: false
    });
} catch (_) {
    firestoreDb = getFirestore(app);
}
export const db = firestoreDb;
export const auth = getAuth(app);
export const storage = getStorage(app);
