/* Navigation, motion and local email copying. No delivery, storage, tracking or external calls. */
(() => {
  const menu = document.querySelector('.menu-toggle');
  const nav = document.querySelector('#nav');
  const header = document.querySelector('.site-header');
  if (!menu || !nav || !header) return;
  header.classList.add('js');
  const compact = matchMedia('(max-width: 960px)');
  const setOpen = (open, returnFocus = false) => {
    nav.classList.toggle('open', open);
    header.classList.toggle('menu-open', open);
    menu.setAttribute('aria-expanded', String(open));
    if (returnFocus) menu.focus();
  };
  menu.addEventListener('click', () => setOpen(menu.getAttribute('aria-expanded') !== 'true'));
  header.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || (!nav.contains(link) && !link.matches('.nav-contact'))) return;
    setOpen(false);
    const href = link.getAttribute('href');
    const destination = href?.startsWith('#') ? document.getElementById(href.slice(1)) : null;
    if (destination) {
      destination.setAttribute('tabindex', '-1');
      destination.focus({ preventScroll: true });
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') setOpen(false, true);
  });
  compact.addEventListener('change', () => {
    const focusWasInMenu = nav.contains(document.activeElement);
    const focusWasOnToggle = document.activeElement === menu;
    setOpen(false, compact.matches && focusWasInMenu);
    if (!compact.matches && focusWasOnToggle) nav.querySelector('a')?.focus();
  });
})();

// Start animations only after entry. No setup classes hide content.
(() => {
  if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const once = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      once.unobserve(target);
      target.classList.add('just-entered');
    }
  });
  document.querySelectorAll('main > section:not(.hero), .case-section, .contact-mark').forEach(el => once.observe(el));
})();

(() => {
  const link = document.getElementById('contact-email');
  const button = document.getElementById('copy-email');
  if (!button || !link) return;
  const help = document.querySelector('.email-help');
  let reset;
  button.hidden = false;
  button.addEventListener('click', async () => {
    clearTimeout(reset);
    help.hidden = true;
    button.textContent = 'Copy email';
    try {
      await navigator.clipboard.writeText(link.textContent.trim());
      button.textContent = 'Copied';
      reset = setTimeout(() => { button.textContent = 'Copy email'; }, 2200);
    } catch {
      help.textContent = 'Automatic copying is blocked. Select the email address above and choose Copy.';
      help.hidden = false;
      window.getSelection()?.selectAllChildren(link);
    }
  });
})();
