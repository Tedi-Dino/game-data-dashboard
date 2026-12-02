import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';
import { getFunctions } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-functions.js';
import { initializeAppCheck, ReCaptchaEnterpriseProvider, getToken } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app-check.js';
import { getAI, GoogleAIBackend } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-ai.js';
import { FEATURES } from './constants.js';

const firebaseConfig = {
    apiKey: 'AIzaSyC57KPIwin06LKK3YMYQFtPhLp_mHkynvg',
    authDomain: 'game-data-dashboard.firebaseapp.com',
    projectId: 'game-data-dashboard',
    storageBucket: 'game-data-dashboard.firebasestorage.app',
    messagingSenderId: '84289557335',
    appId: '1:84289557335:web:f31479532875af0558a412',
    measurementId: 'G-P9L1V42JK6'
};

let auth, db, functions, appCheck = null, ai = null;

const showInitFailure = () => {
    // Insert error overlay instead of destroying the entire body
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 z-[9999] flex items-center justify-center bg-neutral-100';
    overlay.innerHTML = '<div class="text-neutral-900 text-center p-8 bg-white rounded-lg shadow-lg max-w-md"><h2 class="text-xl font-semibold mb-2">初始化失败</h2><p class="text-neutral-600">Firebase 初始化失败，请检查网络连接和配置后刷新页面。</p></div>';
    document.body.appendChild(overlay);
};

let app = null;
try {
    app = initializeApp(firebaseConfig);
} catch (e) {
    console.error('Error initializing Firebase app:', e);
    showInitFailure();
}

if (app) {
    // App Check is gated by FEATURES.APP_CHECK and isolated in its own try-block
    // so a failure never leaves `auth`/`db` undefined behind the init overlay.
    if (FEATURES.APP_CHECK) {
        try {
            try {
                if (typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
                    const debugToken = localStorage.getItem('firebase_appcheck_debug_token');
                    if (debugToken) {
                        self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken === 'true' ? true : debugToken;
                    }
                }
            } catch {}
            appCheck = initializeAppCheck(app, {
                provider: new ReCaptchaEnterpriseProvider('6LfMY1YtAAAAABgEaJfHAA5dnQAX-5lThSZT-Bf3'),
                isTokenAutoRefreshEnabled: true
            });
        } catch (e) {
            console.warn('App Check unavailable — continuing without it:', e);
        }
    }

    try {
        auth = getAuth(app);
        db = getFirestore(app);
        functions = getFunctions(app);
        try {
            ai = getAI(app, {
                backend: new GoogleAIBackend(),
                useLimitedUseAppCheckTokens: FEATURES.APP_CHECK,
            });
        } catch (e) {
            console.warn('Firebase AI Logic unavailable:', e);
        }
    } catch (e) {
        console.error('Error initializing Firebase services:', e);
        showInitFailure();
    }
}

/**
 * Verify that an App Check token can be obtained within `timeoutMs`.
 * Non-blocking diagnostic used to surface actionable warnings when reCAPTCHA is unreachable.
 */
export const verifyAppCheckToken = async (timeoutMs = 15000) => {
    if (!FEATURES.APP_CHECK) return { ok: true, skipped: true };
    if (!appCheck) return { ok: false, reason: 'not-initialized' };

    let timerId = null;
    try {
        await Promise.race([
            getToken(appCheck, false),
            new Promise((_, reject) => {
                timerId = setTimeout(() => {
                    reject(Object.assign(new Error('App Check token timeout'), { code: 'appCheck/timeout' }));
                }, timeoutMs);
            }),
        ]);
        return { ok: true };
    } catch (error) {
        const reason = error?.code === 'appCheck/timeout' ? 'timeout' : 'token-error';
        return { ok: false, reason, error };
    } finally {
        if (timerId !== null) clearTimeout(timerId);
    }
};

export { auth, db, functions, appCheck, ai };
