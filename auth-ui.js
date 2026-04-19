// auth-ui.js - Handles Authentication UI and State

function attemptInitAuthUI() {
    if (window.FirebaseAPI) {
        initAuthUI();
    } else {
        window.addEventListener('firebase-ready', initAuthUI);
        
        // Diagnostic check: If Firebase doesn't load within 2 seconds, it's likely a CORS/file:// protocol issue
        setTimeout(() => {
            if (!window.FirebaseAPI) {
                alert("Auth Error: Firebase failed to load! If you opened index.html directly (URL starts with file:///), your browser's security blocks module scripts. Please open this folder using a local server like 'Live Server' in VS Code.");
            }
        }, 2000);
    }
}
document.addEventListener('DOMContentLoaded', attemptInitAuthUI);

window.currentUser = null;

function initAuthUI() {
    const api = window.FirebaseAPI;
    const authOverlay = document.getElementById('auth-overlay');
    const appContainer = document.querySelector('.app-container');
    const googleLoginBtn = document.getElementById('google-login-btn');
    const emailLoginBtn = document.getElementById('email-login-btn');
    const emailRegisterBtn = document.getElementById('email-register-btn');
    
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const nameInput = document.getElementById('auth-name');
    
    const authToggleText = document.getElementById('auth-toggle-text');
    const authMainForm = document.getElementById('auth-main-form');
    const verificationScreen = document.getElementById('verification-screen');
    const resendVerificationBtn = document.getElementById('resend-verification-btn');
    const backToLoginBtn = document.getElementById('back-to-login-btn');

    let isRegisterMode = false;
    
    // Auth State Observer
    api.onAuthStateChanged((user) => {
        if (user) {
            window.currentUser = user;
            
            // Bypass verification check as requested
            authOverlay.classList.add('hidden');
            appContainer.classList.remove('hidden');
            verificationScreen.classList.add('hidden');
            authMainForm.classList.remove('hidden');
            authToggleText.classList.remove('hidden');

            // Sync user profile to AppState
            if (!AppState.userProfile.name || AppState.userProfile.name === 'User') {
                AppState.userProfile.name = user.displayName || 'User';
            }
            if (user.photoURL) {
                AppState.userProfile.avatar = user.photoURL;
            }
            
            // Now load user's specific data
            if(window.loadUserNotes) {
                window.loadUserNotes(user.uid);
            }
            if(typeof syncProfileUI === 'function') syncProfileUI();

        } else {
            // User is signed out
            window.currentUser = null;
            authOverlay.classList.remove('hidden');
            appContainer.classList.add('hidden');
            authMainForm.classList.remove('hidden');
            authToggleText.classList.remove('hidden');
            verificationScreen.classList.add('hidden');
            
            // Clear current data
            if (window.clearUserData) {
                window.clearUserData();
            }
        }
    });

    function showAuthError(message) {
        const errorDiv = document.getElementById('auth-error-message');
        if (errorDiv) {
            // Check for common firebase errors and map to user friendly messages
            let userMessage = message || "An unknown error occurred.";
            
            if (message.includes('auth/invalid-credential') || message.includes('auth/user-not-found') || message.includes('auth/wrong-password')) {
                userMessage = "Invalid email or password.";
            } else if (message.includes('auth/email-already-in-use')) {
                userMessage = "This email is already registered. Try logging in.";
            } else if (message.includes('auth/popup-closed-by-user')) {
                userMessage = "Sign in popup was closed.";
            } else if (message.includes('auth/invalid-email')) {
                userMessage = "Please enter a valid email address.";
            } else if (message.includes('auth/weak-password')) {
                userMessage = "Password should be at least 6 characters.";
            } else if (message.includes('auth/operation-not-allowed')) {
                userMessage = "Sign-in method not enabled. Please enable Email/Password in Firebase Console.";
            } else {
                // For other errors, clean up the Firebase prefix but keep the message context
                userMessage = message.replace('Firebase:', '').replace(/\(auth\/.*\)\.?/, '').trim();
                if (userMessage === "Error") {
                    // If all that's left is "Error", append the original full string to help debugging
                    userMessage = "Authentication Error: " + message;
                }
            }
            
            errorDiv.textContent = userMessage;
            errorDiv.classList.remove('hidden');
        } else {
            alert(message);
        }
    }

    function hideAuthError() {
        const errorDiv = document.getElementById('auth-error-message');
        if (errorDiv) {
            errorDiv.classList.add('hidden');
            errorDiv.textContent = '';
        }
    }

    function setButtonLoading(btn, isLoading) {
        if (!btn) return;
        if (isLoading) {
            btn.dataset.originalText = btn.innerHTML;
            btn.innerHTML = 'Loading...';
            btn.disabled = true;
        } else {
            if (btn.dataset.originalText) {
                btn.innerHTML = btn.dataset.originalText;
            }
            btn.disabled = false;
        }
    }

    // Google Sign In
    if (googleLoginBtn) {
        googleLoginBtn.addEventListener('click', async () => {
            hideAuthError();
            setButtonLoading(googleLoginBtn, true);
            const statusDiv = document.getElementById('auth-error-message');
            if (statusDiv) {
                statusDiv.textContent = "Connecting to Notique Cloud...";
                statusDiv.style.color = "var(--primary)";
                statusDiv.classList.remove('hidden');
            }
            try {
                await api.signInWithGoogle();
                setButtonLoading(googleLoginBtn, false);
            } catch (error) {
                showAuthError(error.message);
                setButtonLoading(googleLoginBtn, false);
            }
        });
    }

    // Toggle Mode
    if (authToggleText) {
        authToggleText.addEventListener('click', () => {
            isRegisterMode = !isRegisterMode;
            hideAuthError();
            if (isRegisterMode) {
                nameInput.classList.remove('hidden');
                emailLoginBtn.classList.add('hidden');
                emailRegisterBtn.classList.remove('hidden');
                authToggleText.innerHTML = "Already have an account? <b>Log in</b>";
            } else {
                nameInput.classList.add('hidden');
                emailLoginBtn.classList.remove('hidden');
                emailRegisterBtn.classList.add('hidden');
                authToggleText.innerHTML = "Don't have an account? <b>Sign up</b>";
            }
        });
    }

    // Email Login
    if (emailLoginBtn) {
        emailLoginBtn.addEventListener('click', async () => {
            hideAuthError();
            if (!emailInput.value || !passwordInput.value) {
                showAuthError("Please enter both email and password.");
                return;
            }
            setButtonLoading(emailLoginBtn, true);
            try {
                await api.signInWithEmail(emailInput.value, passwordInput.value);
                setButtonLoading(emailLoginBtn, false);
            } catch (error) {
                showAuthError(error.message);
                setButtonLoading(emailLoginBtn, false);
            }
        });
    }

    // Email Register
    if (emailRegisterBtn) {
        emailRegisterBtn.addEventListener('click', async () => {
            hideAuthError();
            if (!emailInput.value || !passwordInput.value || !nameInput.value) {
                showAuthError("Please fill in all fields.");
                return;
            }
            setButtonLoading(emailRegisterBtn, true);
            try {
                await api.registerWithEmail(emailInput.value, passwordInput.value, nameInput.value);
                // Verification bypassed as requested
                
                setButtonLoading(emailRegisterBtn, false);
            } catch (error) {
                showAuthError(error.message);
                setButtonLoading(emailRegisterBtn, false);
            }
        });
    }

    // Verification Screen Actions
    if (resendVerificationBtn) {
        resendVerificationBtn.addEventListener('click', async () => {
            if (window.currentUser) {
                try {
                    await api.sendVerificationEmail(window.currentUser);
                    showToast("Email resent!");
                } catch (error) {
                    alert("Error: " + error.message);
                }
            }
        });
    }

    if (backToLoginBtn) {
        backToLoginBtn.addEventListener('click', () => {
            window.signOutUser();
        });
    }
}

// Expose signout
window.signOutUser = () => {
    if(window.FirebaseAPI) {
        window.FirebaseAPI.logout();
    }
};
