// security.js - Note Encryption & Decryption

window.Security = (function() {
    // In a real app, you'd manage a proper keychain or session-based master password.
    // Here we use a session variable that prompts upon first lock/unlock attempt.
    let sessionPassword = null;

    function getPassword() {
        if (sessionPassword) return sessionPassword;
        const input = prompt("Please enter your Notique master password to lock/unlock notes:");
        if (input) {
            sessionPassword = input;
            return input;
        }
        return null; // Cancelled
    }

    function encrypt(text) {
        if (!text) return "";
        const pwd = getPassword();
        if (!pwd) return null; // Aborted
        
        try {
            return CryptoJS.AES.encrypt(text, pwd).toString();
        } catch (e) {
            console.error("Encryption failed", e);
            return null;
        }
    }

    function decrypt(cipherText) {
        if (!cipherText) return "";
        const pwd = getPassword();
        if (!pwd) return null; // Aborted

        try {
            const bytes = CryptoJS.AES.decrypt(cipherText, pwd);
            const originalText = bytes.toString(CryptoJS.enc.Utf8);
            
            if (!originalText) {
                alert("Incorrect password.");
                sessionPassword = null; // Clear bad try
                return null;
            }
            return originalText;
        } catch (e) {
            alert("Decryption failed. Incorrect password or corrupted data.");
            sessionPassword = null;
            return null;
        }
    }

    function isEncrypted(text) {
        // Simple heuristic for CryptoJS AES strings which usually start with 'U2FsdGVkX1'
        return text && text.startsWith('U2FsdGVkX1');
    }

    return { encrypt, decrypt, isEncrypted };
})();
