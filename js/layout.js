/**
 * Shared site chrome for The B&KERY: announcement bar, navigation, mobile menu
 * and footer. Include right after <header id="site-header"></header> so the nav
 * (and the #auth-toggle-btn that js/auth.js wires up) exists before DOMContentLoaded.
 *
 * Page options come from <body data-page="home|menu|process|about|orders|cart|signin">.
 */
(function(){
  'use strict';

  const page = document.body.getAttribute('data-page') || '';
  const ICON = 'assets/ui/';

  const LINKS = [
    { key: 'menu', href: 'menu.html', label: 'Menu' },
    { key: 'process', href: 'process.html', label: 'Our Process' },
    { key: 'about', href: 'aboutus.html', label: 'About Us' },
    { key: 'orders', href: 'orders.html', label: 'Orders (<span class="orders-count">0</span>)' }
  ];

  function navLinks(extraClass){
    return LINKS.map(l => {
      const active = l.key === page;
      return `<a class="nav-link${active ? ' is-active' : ''}${extraClass || ''}" href="${l.href}"${active ? ' aria-current="page"' : ''}><span>${l.label}</span></a>`;
    }).join('');
  }

  function renderHeader(){
    const host = document.getElementById('site-header');
    if(!host) return;
    host.classList.add('site-header');
    const announceClosed = sessionStorage.getItem('bk_announce_closed') === '1';
    const searchHref = page === 'menu' ? '#menu-search' : 'menu.html#search';

    host.innerHTML = `
      <a class="skip-link" href="#main">Skip to content</a>
      ${announceClosed ? '' : `
      <div class="announce" id="announce" role="note">
        <p>NOTICE: Every order is freshly prepared for you. Depending on availability and current orders, please allow 2 days for preparation. Currently serving customers within California only.</p>
        <button type="button" class="announce-close" aria-label="Dismiss notice">&times;</button>
      </div>`}
      <nav class="nav" aria-label="Main navigation">
        <a class="nav-logo" href="index.html" aria-label="The B&KERY home"><img src="Logo.png" width="128" height="59" alt="The B&KERY"></a>
        <div class="nav-links">${navLinks()}</div>
        <div class="nav-actions">
          <a class="icon-btn" id="nav-search" href="${searchHref}" aria-label="Search treats"><img src="${ICON}icon-search.svg" alt=""></a>
          <a class="cart-pill${page === 'cart' ? ' is-active' : ''}" href="cart.html" aria-label="Cart">
            <img src="${ICON}icon-bag.svg" alt=""><span class="cart-label">Cart</span><span class="cart-count" id="cart-count">0</span>
          </a>
          <button type="button" class="btn btn-primary btn-s nav-signin" id="auth-toggle-btn">Sign In</button>
          <button type="button" class="icon-btn menu-toggle" aria-label="Open navigation" aria-expanded="false" aria-controls="mobile-menu-panel"><span></span><span></span><span></span></button>
        </div>
      </nav>
      <div class="mobile-panel" id="mobile-menu-panel" aria-hidden="true" role="dialog" aria-label="Navigation">
        <div class="mobile-panel-head">
          <a class="nav-logo" href="index.html"><img src="Logo.png" width="104" alt="The B&KERY"></a>
          <button type="button" class="bk-modal-close mobile-menu-close" style="position:static" aria-label="Close navigation">&times;</button>
        </div>
        <a class="nav-link${page === 'home' ? ' is-active' : ''}" href="index.html"><span>Home</span></a>
        ${navLinks()}
        <a class="nav-link${page === 'cart' ? ' is-active' : ''}" href="cart.html"><span>Cart (<span class="cart-count">0</span>)</span></a>
        <button type="button" class="btn btn-primary" id="auth-toggle-btn-mobile">Sign In</button>
      </div>
      <div class="mobile-backdrop" id="mobile-menu-backdrop"></div>`;

    // The announcement scrolls away; only the nav stays pinned (sticky with a negative top).
    const pinNav = () => {
      const bar = host.querySelector('#announce');
      host.style.top = bar ? `-${bar.offsetHeight}px` : '0px';
    };
    pinNav();
    window.addEventListener('resize', pinNav);
    host.querySelector('.announce-close')?.addEventListener('click', () => {
      sessionStorage.setItem('bk_announce_closed', '1');
      host.querySelector('#announce')?.remove();
      pinNav();
    });

    // Search: on the menu page jump to (and focus) the menu search field
    host.querySelector('#nav-search')?.addEventListener('click', (e) => {
      const field = document.getElementById('menu-search');
      if(field){
        e.preventDefault();
        field.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setTimeout(() => field.focus({ preventScroll: true }), 300);
      }
    });

    // Mobile menu
    const toggle = host.querySelector('.menu-toggle');
    const panel = host.querySelector('#mobile-menu-panel');
    const backdrop = host.querySelector('#mobile-menu-backdrop');
    const setOpen = (open) => {
      panel.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      panel.setAttribute('aria-hidden', String(!open));
      document.body.style.overflow = open ? 'hidden' : '';
      if(open) host.querySelector('.mobile-menu-close')?.focus();
    };
    toggle.addEventListener('click', () => setOpen(!panel.classList.contains('open')));
    host.querySelector('.mobile-menu-close').addEventListener('click', () => setOpen(false));
    backdrop.addEventListener('click', () => setOpen(false));
    panel.querySelectorAll('a, #auth-toggle-btn-mobile').forEach(el => el.addEventListener('click', () => setOpen(false)));
    document.addEventListener('keydown', (e) => { if(e.key === 'Escape' && panel.classList.contains('open')) setOpen(false); });

    // Header shadow once the page scrolls
    const onScroll = () => host.classList.toggle('is-scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  function renderFooter(){
    const host = document.getElementById('site-footer');
    if(!host || host.dataset.rendered) return;
    host.dataset.rendered = '1';
    host.classList.add('site-footer');
    host.setAttribute('aria-label', 'Site footer');
    host.innerHTML = `
      <div class="footer-main">
        <div class="footer-brand">
          <div class="footer-plate"><img src="Logo.png" width="128" alt="The B&KERY"></div>
          <p class="t-body">Homemade Bakery in Santa Clara</p>
        </div>
        <div class="footer-col">
          <p class="eyebrow">Explore</p>
          <a href="menu.html">Menu</a>
          <a href="process.html">Our Process</a>
          <a href="aboutus.html">About Us</a>
          <a href="orders.html">Orders (<span class="orders-count">0</span>)</a>
          <a href="cart.html">Cart</a>
          <a href="signin.html" class="footer-signin">Sign In</a>
        </div>
        <div class="footer-visit">
          <p class="eyebrow">Visit us</p>
          <div class="footer-row"><img src="${ICON}icon-clock-light.svg" alt=""><div><strong>Opening hours: Tuesday - Sunday</strong>11:00 AM - 4:00 PM</div></div>
          <div class="footer-row"><img src="${ICON}icon-pin-light.svg" alt=""><div><strong>The B&amp;K Bakery</strong>Community Clubhouse<br>WOODBRIDGE MOBILE HOME PARK<br>3066 Oakbridge Drive, San Jose, CA 95121</div></div>
          <div class="footer-row"><img src="${ICON}icon-phone-light.svg" alt=""><div><strong><a href="tel:4088571968">Phone: (408) 857-1968</a></strong>Call or text for orders</div></div>
        </div>
        <div class="footer-notary">
          <div class="footer-notary-head"><img src="${ICON}icon-stamp-small.svg" alt=""><p class="t-h4">Notary Public</p></div>
          <p class="t-sm">Karen Klein is a Notary Public for the State of California. The charge is $15.00 per signature and an extra $25.00 for local travels.</p>
        </div>
      </div>
      <p class="footer-permit">The B&amp;K Bakery, Bruce Klein as the Veteran CFO, and Karen Klein are registered and operate under Cottage Permit Class B issued by the County of Santa Clara under Permit # PT0505378.</p>
      <div class="footer-bottom">
        <div class="footer-bottom-inner">
          <p>&copy;2026. The B&amp;KERY | The B and K Bakery.</p>
          <a class="footer-designer" href="https://linkedin.com/in/joelmgbikeh" target="_blank" rel="noopener">Designed by <img src="${ICON}designer-mark.svg" width="115" alt="Joel Mgbikeh"></a>
          <div class="footer-legal"><a href="privacypolicy.html">Privacy Policy</a><span aria-hidden="true">|</span><a href="termsandconditions.html">Terms &amp; Conditions</a></div>
        </div>
      </div>`;
    if(window.BK_getAuthUser && window.BK_getAuthUser()){
      const link = host.querySelector('.footer-signin');
      if(link){ link.textContent = 'My Account'; link.href = 'orders.html'; }
    }
    refreshCounts();
  }

  // ─── Cart / order counts ───────────────────────────────────────
  function cartCount(){
    try{
      const cart = JSON.parse(localStorage.getItem('bk_cart') || '[]') || [];
      return cart.reduce((s, i) => s + (parseInt(i && i.quantity, 10) || 0), 0);
    }catch(e){ return 0; }
  }
  function ordersCount(){
    try{
      const orders = JSON.parse(localStorage.getItem('bk_orders') || '[]') || [];
      return orders.filter(o => {
        const s = `${o.status || ''} ${o.paymentStatus || ''}`.toLowerCase();
        return !(s.includes('pending') || s.includes('draft') || s.includes('incomplete'));
      }).length;
    }catch(e){ return 0; }
  }
  function refreshCounts(){
    const c = cartCount();
    const o = ordersCount();
    document.querySelectorAll('.cart-count').forEach(el => { el.textContent = c; });
    document.querySelectorAll('.orders-count').forEach(el => { el.textContent = o; });
  }
  window.BK_refreshCounts = refreshCounts;

  renderHeader();
  refreshCounts();
  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', () => { renderFooter(); refreshCounts(); });
  } else {
    renderFooter();
  }
  window.addEventListener('storage', (e) => {
    if(!e.key || e.key === 'bk_cart' || e.key === 'bk_orders' || e.key === 'bk_pending_orders') refreshCounts();
  });
  try{
    if(typeof BroadcastChannel !== 'undefined'){
      new BroadcastChannel('bk_cart_channel').addEventListener('message', refreshCounts);
    }
  }catch(e){}
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'visible') refreshCounts(); });
  window.addEventListener('pageshow', refreshCounts);
  window.addEventListener('bk:cart-updated', refreshCounts);
})();
