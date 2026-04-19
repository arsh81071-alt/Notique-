// firebase-api.js - Compat API
// Utilizing Firebase Compat Libraries injected via CDN bypasses the local file:// CORS execution block.

const firebaseConfig = {
    apiKey: "AIzaSyBUjDHqaLLY8qgFuqEu0aiixsR_DKG7aqA",
    authDomain: "notique-7025b.firebaseapp.com",
    projectId: "notique-7025b",
    storageBucket: "notique-7025b.firebasestorage.app",
    messagingSenderId: "222487875353",
    appId: "1:222487875353:web:a98e42b1db85beae5cbf88",
    measurementId: "G-43ZN4HJTXK"
};

// Initialize Firebase via global compats
firebase.initializeApp(firebaseConfig);
firebase.analytics();
const auth = firebase.auth();
const db = firebase.firestore();

// Enable Offline Persistence
db.enablePersistence().catch((err) => {
    if (err.code == 'failed-precondition') {
        console.warn("Multiple tabs open, persistence can only be enabled in one tab at a time.");
    } else if (err.code == 'unimplemented') {
        console.warn("The current browser doesn't support all of the features required to enable persistence");
    }
});

window.FirebaseAPI = {
    auth,
    db,
    providers: {
        google: new firebase.auth.GoogleAuthProvider()
    },
    signInWithGoogle: () => auth.signInWithPopup(window.FirebaseAPI.providers.google),
    signInWithEmail: (email, password) => auth.signInWithEmailAndPassword(email, password),
    registerWithEmail: (email, password, name) => {
        return auth.createUserWithEmailAndPassword(email, password).then((userCredential) => {
            return userCredential.user.updateProfile({ displayName: name }).then(() => userCredential);
        });
    },
    logout: () => auth.signOut(),
    onAuthStateChanged: (callback) => auth.onAuthStateChanged(callback),
    sendVerificationEmail: (user) => user.sendEmailVerification(),

    // Realtime listeners
    subscribeToNotes: (uid, callback) => {
        return db.collection("users").doc(uid).collection("notes")
            .orderBy("updatedAt", "desc")
            .onSnapshot((snapshot) => {
                const notes = snapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        ...data,
                        id: doc.id,
                        createdAt: data.createdAt ? data.createdAt.toDate() : new Date(),
                        updatedAt: data.updatedAt ? data.updatedAt.toDate() : new Date()
                    };
                });
                callback(notes);
            });
    },

    subscribeToFolders: (uid, callback) => {
        return db.collection("users").doc(uid).collection("folders")
            .orderBy("createdAt", "asc")
            .onSnapshot((snapshot) => {
                const folders = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
                callback(folders);
            });
    },

    subscribeToProfile: (uid, callback) => {
        return db.collection("users").doc(uid).collection("profile").doc("data")
            .onSnapshot((docSnap) => {
                if (docSnap.exists) {
                    callback(docSnap.data());
                } else {
                    callback(null);
                }
            });
    },

    // CRUD Notes
    createNote: async (uid, noteData) => {
        const docRef = db.collection("users").doc(uid).collection("notes").doc();
        await docRef.set({
            ...noteData,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        return docRef.id;
    },
    
    updateNote: async (uid, noteId, noteData) => {
        const docRef = db.collection("users").doc(uid).collection("notes").doc(noteId);
        await docRef.update({
            ...noteData,
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
    },

    deleteNote: async (uid, noteId) => {
        await db.collection("users").doc(uid).collection("notes").doc(noteId).delete();
    },

    // CRUD Folders
    createFolder: async (uid, folderName) => {
        const docRef = db.collection("users").doc(uid).collection("folders").doc();
        await docRef.set({
            name: folderName,
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        return docRef.id;
    },

    deleteFolder: async (uid, folderId) => {
        await db.collection("users").doc(uid).collection("folders").doc(folderId).delete();
    },

    // Save Profile
    saveProfile: async (uid, profileData) => {
        await db.collection("users").doc(uid).collection("profile").doc("data").set(profileData, { merge: true });
    },

    // Diary CRUD
    saveDiaryMetadata: async (uid, metadata) => {
        await db.collection("users").doc(uid).collection("diary").doc("metadata").set(metadata);
    },

    loadDiaryMetadata: async (uid) => {
        const snap = await db.collection("users").doc(uid).collection("diary").doc("metadata").get();
        return snap.exists ? snap.data() : null;
    },

    subscribeToDiary: (uid, callback) => {
        return db.collection("users").doc(uid).collection("diaryEntries")
            .orderBy("date", "desc")
            .onSnapshot((snapshot) => {
                const entries = snapshot.docs.map(doc => ({
                    id: doc.id,
                    ...doc.data()
                }));
                callback(entries);
            });
    },

    createDiaryEntry: async (uid, entryData) => {
        const docRef = db.collection("users").doc(uid).collection("diaryEntries").doc();
        await docRef.set(entryData);
        return docRef.id;
    },

    updateDiaryEntry: async (uid, entryId, entryData) => {
        await db.collection("users").doc(uid).collection("diaryEntries").doc(entryId).update(entryData);
    },

    deleteDiaryEntry: async (uid, entryId) => {
        await db.collection("users").doc(uid).collection("diaryEntries").doc(entryId).delete();
    },

    // Recall & Refine API
    saveRecallSession: async (uid, sessionData) => {
        const docRef = db.collection("users").doc(uid).collection("recallSessions").doc();
        await docRef.set({
            ...sessionData,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        });
        return docRef.id;
    },

    subscribeToRecallSessions: (uid, callback) => {
        return db.collection("users").doc(uid).collection("recallSessions")
            .orderBy("timestamp", "desc")
            .onSnapshot((snapshot) => {
                const sessions = snapshot.docs.map(doc => {
                    const data = doc.data();
                    return {
                        id: doc.id,
                        ...data,
                        timestamp: data.timestamp ? data.timestamp.toDate() : new Date()
                    };
                });
                callback(sessions);
            });
    },

    deleteRecallSession: async (uid, sessionId) => {
        await db.collection("users").doc(uid).collection("recallSessions").doc(sessionId).delete();
    }
};

window.dispatchEvent(new Event('firebase-ready'));
