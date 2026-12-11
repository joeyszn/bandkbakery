/**
 * Shared authentication module for B&KERY.
 * Used by all pages to maintain consistent login state.
 */

(function(){
  'use strict';

  const AUTH_TOKEN_KEY = 'bk_auth_token';
  const AUTH_USER_KEY = 'bk_auth_user';
  const AUTH_REFRESH_KEY = 'bk_auth_refresh';

  // ─── Token / User Helpers ───────────────────────────────────────
  window.BK_getAuthToken = function(){
    return localStorage.getItem(AUTH_TOKEN_KEY) || null;
  };

  function storeSession(session){
    localStorage.setItem(AUTH_TOKEN_KEY, session.access_token);
    if(session.refresh_token) localStorage.setItem(AUTH_REFRESH_KEY, session.refresh_token);
  }

  window.BK_getAuthUser = function(){
    try { return JSON.parse(localStorage.getItem(AUTH_USER_KEY) || 'null'); } catch(e){ return null; }
  };

  window.BK_setAuthUser = function(user){
    localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
  };

  window.BK_clearAuth = function(){
    localStorage.removeItem(AUTH_TOKEN_KEY);
    localStorage.removeItem(AUTH_USER_KEY);
    localStorage.removeItem(AUTH_REFRESH_KEY);
  };

  // ─── API Calls ──────────────────────────────────────────────────
  window.BK_apiAuth = async function(action, body = {}){
    const token = window.BK_getAuthToken();
    const resp = await fetch('/api/auth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Logout needs to say which session to end.
        ...(action === 'logout' && token ? { 'Authorization': `Bearer ${token}` } : {})
      },
      body: JSON.stringify({ action, ...body })
    });
    const json = await resp.json().catch(() => ({}));
    if(!resp.ok) throw new Error(json.error || 'Auth request failed');
    return json;
  };

  // Swaps the stored refresh token for a fresh access token.
  // Returns 'ok', 'invalid' (must sign in again) or 'error' (network/server problem; try later).
  window.BK_refreshSession = async function(){
    const refreshToken = localStorage.getItem(AUTH_REFRESH_KEY);
    if(!refreshToken) return 'invalid';
    try {
      const resp = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'refresh', refresh_token: refreshToken })
      });
      if(resp.status === 400 || resp.status === 401) return 'invalid';
      if(!resp.ok) return 'error';
      const json = await resp.json();
      if(!json.session?.access_token) return 'invalid';
      storeSession(json.session);
      if(json.user) window.BK_setAuthUser(json.user);
      return 'ok';
    } catch(e){
      return 'error';
    }
  };

  async function fetchMe(token){
    const resp = await fetch('/api/auth', { headers: { 'Authorization': `Bearer ${token}` } });
    if(resp.status === 401) return 'expired';
    if(!resp.ok) return null;
    const json = await resp.json();
    return json.user || null;
  }

  // Returns the signed-in user, refreshing an expired token if possible.
  // Clears the stored sign-in when the session can no longer be used.
  window.BK_apiGetMe = async function(){
    const token = window.BK_getAuthToken();
    if(!token) return null;
    try {
      let me = await fetchMe(token);
      if(me === 'expired'){
        const refreshed = await window.BK_refreshSession();
        if(refreshed === 'invalid'){ window.BK_clearAuth(); return null; }
        if(refreshed !== 'ok') return null;
        me = await fetchMe(window.BK_getAuthToken());
        if(me === 'expired'){ window.BK_clearAuth(); return null; }
      }
      return me;
    } catch(e){
      return null;
    }
  };

  // True when the stored sign-in is still usable (refreshing it if needed).
  // On a network error it gives the benefit of the doubt and lets the server decide.
  window.BK_ensureSession = async function(){
    if(!window.BK_getAuthToken()) return false;
    const user = await window.BK_apiGetMe();
    if(user){ window.BK_setAuthUser(user); return true; }
    if(!window.BK_getAuthToken()){ window.BK_updateAllAuthUI(); return false; }
    return true;
  };

  // ─── Sign In / Sign Up / Sign Out ───────────────────────────────
  window.BK_signIn = async function(email, password){
    const result = await window.BK_apiAuth('login', { email, password });
    if(result.session?.access_token){
      storeSession(result.session);
      window.BK_setAuthUser(result.user);
      window.BK_updateAllAuthUI();
      window.BK_closeAuthModal();
      if(typeof window.BK_loadCartFromApi === 'function') window.BK_loadCartFromApi();
      window.BK_showMiniToast(`Welcome back, ${result.user?.name || result.user?.email || 'friend'}!`);
      return true;
    }
    return false;
  };

  window.BK_signUp = async function(name, email, password, newsletter){
    const result = await window.BK_apiAuth('signup', { email, password, name, newsletter: newsletter === true });
    if(result.session?.access_token){
      storeSession(result.session);
      window.BK_setAuthUser(result.user);
      window.BK_updateAllAuthUI();
      window.BK_closeAuthModal();
      if(typeof window.BK_loadCartFromApi === 'function') window.BK_loadCartFromApi();
      window.BK_showMiniToast('Account created! Welcome to B&KERY.');
      return true;
    }
    return false;
  };

  window.BK_signOut = async function(){
    const token = window.BK_getAuthToken();
    if(token){
      try { await window.BK_apiAuth('logout'); } catch(e){}
    }
    window.BK_clearAuth();
    if(typeof window.BK_clearCartData === 'function') window.BK_clearCartData();
    window.BK_updateAllAuthUI();
    window.BK_showMiniToast('You have been signed out.');
  };

  // ─── Auth UI Update ─────────────────────────────────────────────
  window.BK_goToSignIn = function(){
    if(/signin(.html)?$/.test(window.location.pathname)) return;
    const next = window.location.pathname + window.location.search + window.location.hash;
    window.location.href = 'signin.html?next=' + encodeURIComponent(next);
  };

  function firstName(user){
    return String((user && (user.name || user.email)) || 'User').split(' ')[0].split('@')[0];
  }

  function paintAuthButton(btn, user){
    if(!btn) return;
    btn.classList.add('btn');
    btn.classList.toggle('btn-primary', !user);
    btn.classList.toggle('btn-secondary', !!user);
    btn.classList.toggle('btn-auth-user', !!user);
    if(user){
      btn.textContent = 'Hi, ' + firstName(user);
      btn.setAttribute('aria-label', 'My account');
      btn.onclick = () => window.BK_openProfileModal();
    } else {
      btn.textContent = 'Sign In';
      btn.removeAttribute('aria-label');
      btn.onclick = () => window.BK_goToSignIn();
    }
  }

  window.BK_updateAllAuthUI = function(){
    const user = window.BK_getAuthUser();
    paintAuthButton(document.getElementById('auth-toggle-btn'), user);
    paintAuthButton(document.getElementById('auth-toggle-btn-mobile'), user);

    const profName = document.getElementById('profile-user-name');
    const profEmail = document.getElementById('profile-user-email');
    if(profName && user) profName.textContent = user.name || 'B&KERY Member';
    if(profEmail && user) profEmail.textContent = user.email || '';
    const footerLink = document.querySelector('.footer-signin');
    if(footerLink){
      footerLink.textContent = user ? 'My Account' : 'Sign In';
      footerLink.href = user ? 'orders.html' : 'signin.html';
    }
    // Lets a page react to signing in or out (the basket uses it to show or hide payment).
    if(typeof window.BK_onAuthChange === 'function'){
      try { window.BK_onAuthChange(user); } catch(e){ console.error('Auth change handler failed:', e); }
    }
  };

  // ─── Profile Modal ──────────────────────────────────────────────
  window.BK_openProfileModal = function(){
    const user = window.BK_getAuthUser();
    if(!user) return;

    if(!document.getElementById('profile-modal-overlay')){
      injectAuthModals();
    }

    const profName = document.getElementById('profile-user-name');
    const profEmail = document.getElementById('profile-user-email');
    if(profName) profName.textContent = user.name || 'B&KERY Member';
    if(profEmail) profEmail.textContent = user.email || '';
    const overlay = document.getElementById('profile-modal-overlay');
    if(overlay){
      overlay.classList.add('open');
      overlay.setAttribute('aria-hidden', 'false');
    }
  };

  window.BK_closeProfileModal = function(){
    const overlay = document.getElementById('profile-modal-overlay');
    if(overlay){
      overlay.classList.remove('open');
      overlay.setAttribute('aria-hidden', 'true');
    }
  };

  // ─── Auth Modal ─────────────────────────────────────────────────
  window.BK_openAuthModal = function(){
    // Show auth error containers
    const signinError = document.getElementById('auth-signin-error');
    const signupError = document.getElementById('auth-signup-error');
    if(signinError) { signinError.textContent = ''; signinError.classList.remove('visible'); }
    if(signupError) { signupError.textContent = ''; signupError.classList.remove('visible'); }

    const overlay = document.getElementById('auth-modal-overlay');
    if(!overlay){
      // Inject auth modal if it doesn't exist on this page
      injectAuthModals();
    }
    const modalOverlay = document.getElementById('auth-modal-overlay');
    if(modalOverlay){
      modalOverlay.classList.add('open');
      modalOverlay.setAttribute('aria-hidden', 'false');
      const title = document.getElementById('auth-modal-title');
      const subtitle = document.getElementById('auth-modal-subtitle');
      const signinForm = document.getElementById('auth-signin-form');
      const signupForm = document.getElementById('auth-signup-form');
      if(title) title.textContent = 'Sign In';
      if(subtitle) subtitle.textContent = 'Welcome back! Sign in to your B&KERY account.';
      if(signinForm) signinForm.style.display = 'block';
      if(signupForm) signupForm.style.display = 'none';
    }
  };

  window.BK_closeAuthModal = function(){
    const overlay = document.getElementById('auth-modal-overlay');
    if(overlay){
      overlay.classList.remove('open');
      overlay.setAttribute('aria-hidden', 'true');
    }
  };

  // ─── Inject Auth Modals into page if missing ────────────────────
  function injectAuthModals(){
    if(document.getElementById('auth-modal-overlay')) return;

    const modalHTML = `
  <div class="bk-modal-overlay" id="auth-modal-overlay" aria-hidden="true">
    <div class="bk-modal" role="dialog" aria-modal="true" aria-labelledby="auth-modal-title" tabindex="-1" style="max-width:420px">
      <button type="button" class="bk-modal-close" id="auth-modal-close" aria-label="Close dialog">×</button>
      <div class="auth-modal-inner">
        <div class="auth-header">
          <div class="auth-header-icon" aria-hidden="true">B</div>
          <h2 id="auth-modal-title">Sign In</h2>
          <p id="auth-modal-subtitle">Welcome back! Sign in to your B&KERY account.</p>
        </div>
        <div id="auth-forms">
          <div id="auth-signin-form">
            <div class="auth-field">
              <label for="auth-email">Email</label>
              <input id="auth-email" type="email" autocomplete="email" placeholder="you@example.com" />
            </div>
            <div class="auth-field">
              <label for="auth-password">Password</label>
              <input id="auth-password" type="password" autocomplete="current-password" placeholder="••••••••" />
              <a class="forgot-link" href="reset-password.html">Forgot password?</a>
            </div>
            <button type="button" class="auth-submit" id="auth-signin-btn">Sign In</button>
            <div class="auth-error" id="auth-signin-error"></div>
            <div class="auth-footer">
              Don't have an account? <a id="auth-show-signup">Sign Up</a>
            </div>
          </div>
          <div id="auth-signup-form" style="display:none">
            <div class="auth-field">
              <label for="auth-name">Full Name</label>
              <input id="auth-name" type="text" autocomplete="name" placeholder="Karen Smith" />
            </div>
            <div class="auth-field">
              <label for="auth-signup-email">Email</label>
              <input id="auth-signup-email" type="email" autocomplete="email" placeholder="you@example.com" />
            </div>
            <div class="auth-field">
              <label for="auth-signup-password">Password</label>
              <input id="auth-signup-password" type="password" autocomplete="new-password" placeholder="••••••••" />
            </div>
            <button type="button" class="auth-submit" id="auth-signup-btn">Create Account</button>
            <div class="auth-error" id="auth-signup-error"></div>
            <div class="auth-footer">
              Already have an account? <a id="auth-show-signin">Sign In</a>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div class="bk-modal-overlay" id="profile-modal-overlay" aria-hidden="true">
    <div class="bk-modal" role="dialog" aria-modal="true" aria-labelledby="profile-modal-title" tabindex="-1" style="max-width:360px">
      <button type="button" class="bk-modal-close" id="profile-modal-close" aria-label="Close dialog">×</button>
      <div class="auth-modal-inner">
        <div class="auth-header">
          <div class="auth-header-icon" aria-hidden="true">B</div>
          <h2 id="profile-modal-title">My Account</h2>
          <p id="profile-modal-subtitle">Signed in to your B&KERY account.</p>
        </div>
        <div>
          <p id="profile-user-name" class="profile-name"></p>
          <p id="profile-user-email" class="profile-email"></p>
        </div>
        <a class="btn btn-secondary btn-block" href="orders.html">My Orders</a>
        <button type="button" class="auth-submit" id="profile-logout-btn">Sign Out</button>
      </div>
    </div>
  </div>`;

    const div = document.createElement('div');
    div.innerHTML = modalHTML;
    // Insert modals before the footer or at the end of body
    const footer = document.getElementById('footer');
    if(footer) {
      footer.parentNode.insertBefore(div, footer);
    } else {
      document.body.appendChild(div);
    }

    // Bind modal events
    setTimeout(bindAuthModalEvents, 0);
  }

  // ─── Bind Auth Modal Events ─────────────────────────────────────
  function bindAuthModalEvents(){
    document.getElementById('auth-modal-close')?.addEventListener('click', window.BK_closeAuthModal);
    document.getElementById('auth-modal-overlay')?.addEventListener('click', (e) => {
      if(e.target === e.currentTarget) window.BK_closeAuthModal();
    });

    document.getElementById('profile-modal-close')?.addEventListener('click', window.BK_closeProfileModal);
    document.getElementById('profile-modal-overlay')?.addEventListener('click', (e) => {
      if(e.target === e.currentTarget) window.BK_closeProfileModal();
    });

    document.getElementById('profile-logout-btn')?.addEventListener('click', async () => {
      window.BK_closeProfileModal();
      await window.BK_signOut();
      // Reload page to refresh orders, cart, etc.
      window.location.reload();
    });

    document.getElementById('auth-signin-btn')?.addEventListener('click', async () => {
      const email = document.getElementById('auth-email')?.value.trim();
      const password = document.getElementById('auth-password')?.value;
      if(!email || !password){
        const errEl = document.getElementById('auth-signin-error');
        if(errEl) { errEl.textContent = 'Email and password are required'; errEl.classList.add('visible'); }
        return;
      }
      try {
        await window.BK_signIn(email, password);
      } catch(e){
        const errEl = document.getElementById('auth-signin-error');
        if(errEl) { errEl.textContent = e.message || 'Login failed'; errEl.classList.add('visible'); }
      }
    });

    document.getElementById('auth-signup-btn')?.addEventListener('click', async () => {
      const name = document.getElementById('auth-name')?.value.trim();
      const email = document.getElementById('auth-signup-email')?.value.trim();
      const password = document.getElementById('auth-signup-password')?.value;
      if(!email || !password){
        const errEl = document.getElementById('auth-signup-error');
        if(errEl) { errEl.textContent = 'Email and password are required'; errEl.classList.add('visible'); }
        return;
      }
      try {
        await window.BK_signUp(name, email, password);
      } catch(e){
        const errEl = document.getElementById('auth-signup-error');
        if(errEl) { errEl.textContent = e.message || 'Sign up failed'; errEl.classList.add('visible'); }
      }
    });

    document.getElementById('auth-show-signup')?.addEventListener('click', (e) => {
      e.preventDefault();
      const err1 = document.getElementById('auth-signin-error');
      const err2 = document.getElementById('auth-signup-error');
      if(err1) { err1.textContent = ''; err1.classList.remove('visible'); }
      if(err2) { err2.textContent = ''; err2.classList.remove('visible'); }
      const title = document.getElementById('auth-modal-title');
      const subtitle = document.getElementById('auth-modal-subtitle');
      const signinForm = document.getElementById('auth-signin-form');
      const signupForm = document.getElementById('auth-signup-form');
      if(title) title.textContent = 'Sign Up';
      if(subtitle) subtitle.textContent = 'Create your B&KERY account to save orders and track them across devices.';
      if(signinForm) signinForm.style.display = 'none';
      if(signupForm) signupForm.style.display = 'block';
    });

    document.getElementById('auth-show-signin')?.addEventListener('click', (e) => {
      e.preventDefault();
      const err1 = document.getElementById('auth-signin-error');
      const err2 = document.getElementById('auth-signup-error');
      if(err1) { err1.textContent = ''; err1.classList.remove('visible'); }
      if(err2) { err2.textContent = ''; err2.classList.remove('visible'); }
      const title = document.getElementById('auth-modal-title');
      const subtitle = document.getElementById('auth-modal-subtitle');
      const signinForm = document.getElementById('auth-signin-form');
      const signupForm = document.getElementById('auth-signup-form');
      if(title) title.textContent = 'Sign In';
      if(subtitle) subtitle.textContent = 'Welcome back! Sign in to your B&KERY account.';
      if(signinForm) signinForm.style.display = 'block';
      if(signupForm) signupForm.style.display = 'none';
    });
  }

  // ─── Mini Toast Notification ────────────────────────────────────
  window.BK_showMiniToast = function(message){
    const existing = document.querySelector('.bk-mini-toast');
    if(existing) existing.remove();

    const t = document.createElement('div');
    t.className = 'bk-mini-toast';
    t.textContent = message;
    Object.assign(t.style,{
      position:'fixed',
      right:'18px',
      top:'80px',
      background:'#522f1c',
      color:'#fffbf0',
      padding:'12px 18px',
      borderRadius:'999px',
      boxShadow:'0 8px 24px rgba(82,47,28,.16)',
      zIndex:9999,
      fontWeight:600,
      fontFamily:"'Alan Sans', system-ui, sans-serif",
      maxWidth:'min(400px, calc(100vw - 36px))',
      top:'104px'
    });
    document.body.appendChild(t);
    t.animate([{opacity:0,transform:'translateY(-12px)'},{opacity:1,transform:'translateY(0)'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
    setTimeout(()=>{
      t.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-12px)'}],{duration:240,easing:'cubic-bezier(.4,.0,.6,1)'}).onfinish=()=>t.remove();
    },3000);
  };

  // ─── Login Protection ───────────────────────────────────────────
  window.BK_requireAuth = function(redirectUrl){
    const user = window.BK_getAuthUser();
    if(!user){
      window.BK_openAuthModal();
      return false;
    }
    return true;
  };

  // ─── Clear Cart Data Helper ─────────────────────────────────────
  window.BK_clearCartData = function(){
    localStorage.removeItem('bk_cart');
    localStorage.removeItem('bk_pending_orders');
  };

  // ─── Init on page load ──────────────────────────────────────────
  // Resolves once the stored sign-in has been checked with the server (pages can await it).
  let markAuthReady;
  window.BK_authReady = new Promise(resolve => { markAuthReady = resolve; });

  window.BK_initAuth = async function(){
    // Refresh session from server (clears a sign-in that has expired for good)
    try {
      const user = await window.BK_apiGetMe();
      if(user){
        window.BK_setAuthUser(user);
      }
    } catch(e){
      console.error('Auth session refresh failed:', e);
    } finally {
      markAuthReady();
    }

    // Update UI
    window.BK_updateAllAuthUI();

    // Buttons are wired by BK_updateAllAuthUI (sign-in page when signed out, account dialog when signed in)

    // Handle #auth hash
    if(window.location.hash === '#auth' && !window.BK_getAuthUser()){
      window.BK_goToSignIn();
    }
  };

  // Auto-initialize on DOM ready
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', window.BK_initAuth);
  } else {
    window.BK_initAuth();
  }

})();