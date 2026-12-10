/**
 * Menu + "Add to cart" behaviour shared by menu.html and the homepage favourites.
 * A product is any element with data-product-id, data-name and data-price.
 * Cart format (localStorage "bk_cart") is unchanged: [{id, name, price, image, quantity}].
 * Prices here are display-only; the server re-prices every order from api/_lib/catalog.js.
 */
(function(){
  'use strict';

  const STORAGE_KEY = 'bk_cart';
  const bc = (typeof BroadcastChannel !== 'undefined') ? new BroadcastChannel('bk_cart_channel') : null;
  const DOZEN_IDS = ['bagels', 'bialys', 'salt-sticks'];

  const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  // Typed bagels are stored as e.g. "bagels-half-onion-half-plain", so match the prefix too.
  const isDozen = (id) => DOZEN_IDS.some(d => id === d || String(id).startsWith(d + '-'));

  function loadCart(){
    try{
      const cart = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]') || [];
      return cart.map(item => {
        // Older carts stored bagels/bialys as single pieces (multiples of 12)
        if(item && (item.id === 'bagels' || item.id === 'bialys')){
          const q = parseInt(item.quantity, 10) || 0;
          if(q > 1 && q % 12 === 0) item.quantity = Math.max(1, Math.round(q / 12));
        }
        return item;
      }).filter(Boolean);
    }catch(e){ return []; }
  }
  function saveCart(cart){
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    try{ if(bc) bc.postMessage({ type: 'cart_update', cart }); }catch(e){}
    window.dispatchEvent(new Event('bk:cart-updated'));
  }

  function toast(message){
    if(typeof window.BK_showMiniToast === 'function') return window.BK_showMiniToast(message);
    alert(message);
  }

  // Only some items have a required choice (Bagels: type, Baking Pouch: color).
  // It lives on the card as <select class="product-option" data-option-name="...">.
  // Each choice becomes its own cart line: id "bagels-plain", name "Bagels (Plain)".
  const optionSelect = (card) => card.querySelector('.product-option');
  const optionValue = (card) => optionSelect(card)?.value || '';

  function cartIdFor(card){
    const id = slugify(card.dataset.productId);
    const value = optionValue(card);
    return value ? `${id}-${slugify(value)}` : id;
  }

  function selectedQty(card){
    const n = parseInt(card.querySelector('.stepper-val')?.textContent || '1', 10);
    return Number.isInteger(n) && n > 0 ? n : 1;
  }
  function setQty(card, n){
    const el = card.querySelector('.stepper-val');
    if(el) el.textContent = String(Math.min(99, Math.max(1, n)));
  }

  function addedMessage(item){
    if(isDozen(item.id)) return `Added ${item.quantity} dozen${item.quantity === 1 ? '' : 's'} of ${item.name} to cart.`;
    return `Added ${item.quantity} × ${item.name} to cart.`;
  }

  function addToCart(card){
    let id = slugify(card.dataset.productId);
    let name = card.dataset.name || card.querySelector('.menu-name')?.textContent.trim() || 'Item';
    const price = parseFloat(card.dataset.price) || 0;
    const image = card.querySelector('img')?.getAttribute('src') || '';
    const select = optionSelect(card);
    if(select){
      const value = select.value;
      if(!value){
        select.focus();
        select.setAttribute('aria-invalid', 'true');
        toast(`Please choose a ${select.dataset.optionName || 'option'} for ${name}.`);
        return;
      }
      id = `${id}-${slugify(value)}`;
      name = `${name} (${value})`;
    }
    const quantity = selectedQty(card);
    const cart = loadCart();
    const existing = cart.find(i => i.id === id);
    if(existing) existing.quantity = (parseInt(existing.quantity, 10) || 0) + quantity;
    else cart.push({ id, name, price, image, quantity });
    saveCart(cart);
    setQty(card, 1);
    renderInCart(card);
    toast(addedMessage({ id: slugify(card.dataset.productId), name, quantity }));
  }

  function renderInCart(card){
    const label = card.querySelector('.added-count');
    if(!label) return;
    const item = loadCart().find(i => i.id === cartIdFor(card));
    const q = item ? (parseInt(item.quantity, 10) || 0) : 0;
    label.hidden = q === 0;
    label.textContent = q ? `${q}${isDozen(item.id) ? ' dozen' : ''} already in your basket` : '';
  }
  function renderAll(){ document.querySelectorAll('[data-product-id]').forEach(renderInCart); }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.add-to-cart, .qty-decrease, .qty-increase');
    if(!btn) return;
    const card = btn.closest('[data-product-id]');
    if(!card) return;
    e.preventDefault();
    if(btn.classList.contains('qty-decrease')) return setQty(card, selectedQty(card) - 1);
    if(btn.classList.contains('qty-increase')) return setQty(card, selectedQty(card) + 1);
    addToCart(card);
  });

  document.addEventListener('change', (e) => {
    if(!e.target.classList || !e.target.classList.contains('product-option')) return;
    e.target.removeAttribute('aria-invalid');
    const card = e.target.closest('[data-product-id]');
    if(card) renderInCart(card);
  });

  // ─── Menu page: category chips + search ────────────────────────
  function initMenuFilters(){
    const list = document.getElementById('menu-list');
    if(!list) return;
    const products = Array.from(list.querySelectorAll('.product'));
    const chips = Array.from(document.querySelectorAll('[data-filter]'));
    const search = document.getElementById('menu-search');
    const empty = document.getElementById('menu-empty');
    let filter = 'all';

    const apply = () => {
      const q = (search?.value || '').trim().toLowerCase();
      let shown = 0;
      products.forEach(p => {
        const inCat = filter === 'all' || p.dataset.category === filter;
        const inText = !q || p.textContent.toLowerCase().includes(q);
        p.hidden = !(inCat && inText);
        if(!p.hidden) shown++;
      });
      if(empty) empty.classList.toggle('show', shown === 0);
    };

    chips.forEach(chip => chip.addEventListener('click', () => {
      filter = chip.dataset.filter;
      chips.forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
      apply();
    }));
    search?.addEventListener('input', apply);
    search?.addEventListener('keydown', (e) => {
      if(e.key === 'Escape'){ search.value = ''; apply(); }
      if(e.key === 'Enter'){
        const first = products.find(p => !p.hidden);
        if(first){ first.scrollIntoView({ behavior: 'smooth', block: 'start' }); flash(first); }
      }
    });

    const params = new URLSearchParams(location.search);
    if(params.get('q') && search){ search.value = params.get('q'); }
    apply();

    const hash = decodeURIComponent(location.hash.slice(1));
    if(hash === 'search' && search){
      setTimeout(() => { search.scrollIntoView({ block: 'center' }); search.focus({ preventScroll: true }); }, 100);
    } else if(hash){
      const target = document.getElementById(hash);
      if(target && target.classList.contains('product')) setTimeout(() => flash(target), 300);
    }
  }

  function flash(el){
    el.classList.add('is-flash');
    setTimeout(() => el.classList.remove('is-flash'), 1600);
  }

  function init(){ initMenuFilters(); renderAll(); }
  if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.addEventListener('storage', (e) => { if(e.key === STORAGE_KEY) renderAll(); });
  if(bc) bc.addEventListener('message', renderAll);
  window.addEventListener('pageshow', renderAll);
})();
