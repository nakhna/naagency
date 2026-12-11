/* N.A. Agency cinematic film — consultation form, v1
   "REQUEST A PRIVATE CONSULTATION" opens the form. Sending opens WhatsApp
   with the details filled in, the same way the current N.A. Agency site works. */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const dlg = $('consult'), form = $('consultForm'), note = $('cNote');
  const openBtn = $('openConsult'), closeBtn = $('closeConsult');
  const defaultNote = note.textContent;

  function open() {
    note.textContent = defaultNote;
    document.documentElement.style.overflow = 'hidden';
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    setTimeout(() => $('fName').focus(), 50);
  }
  function close() {
    if (typeof dlg.close === 'function') dlg.close(); else dlg.removeAttribute('open');
  }
  dlg.addEventListener('close', () => { document.documentElement.style.overflow = ''; openBtn.focus(); });

  openBtn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); }); // click on the dark backdrop

  ['fName', 'fPhone'].forEach((id) => $(id).addEventListener('input', () => $(id).removeAttribute('aria-invalid')));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = $('fName'), phone = $('fPhone');
    name.removeAttribute('aria-invalid'); phone.removeAttribute('aria-invalid');
    if (!name.value.trim()) { name.setAttribute('aria-invalid', 'true'); note.textContent = 'Please enter your name.'; name.focus(); return; }
    if (phone.value.replace(/\D/g, '').length < 7) { phone.setAttribute('aria-invalid', 'true'); note.textContent = 'Please enter a phone or WhatsApp number.'; phone.focus(); return; }

    const lines = [
      'Hello N.A. Agency, I would like a private consultation.',
      'Name: ' + name.value.trim(),
      'Phone: ' + phone.value.trim(),
      'Business: ' + ($('fBiz').value.trim() || '-'),
      'Need: ' + $('fNeed').value
    ];
    const msg = $('fMsg').value.trim();
    if (msg) lines.push('Vision: ' + msg);
    const url = 'https://wa.me/' + window.NAA.whatsapp + '?text=' + encodeURIComponent(lines.join('\n'));
    note.textContent = 'Opening WhatsApp…';
    const w = window.open(url, '_blank', 'noopener');
    if (!w) location.href = url;
    setTimeout(() => { note.textContent = 'Thank you. Press send in WhatsApp and we will reply soon.'; }, 1200);
  });
})();
