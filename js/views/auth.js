import { html, useState, useEffect, sb, t, toast, Field, cls, getLang } from '../lib.js';
import { setLang } from '../i18n.js';

function AuthFrame({ children }) {
  const [, f] = useState(0);
  return html`<div class="auth">
    <div class="auth-hero">
      <img src="assets/escut.png" alt="Escut UFB Jabac i Terrassa" />
      <h1>JABAC<br/><span>PLAYER REPORT</span></h1>
      <p>${t('appTagline')}</p>
      <div class="auth-lines" aria-hidden="true"></div>
    </div>
    <div class="auth-panel">
      <div class="lang-sw auth-lang"><button class=${getLang() === 'ca' ? 'on' : ''} onClick=${() => { setLang('ca'); f((x) => x + 1); }}>CA</button><button class=${getLang() === 'es' ? 'on' : ''} onClick=${() => { setLang('es'); f((x) => x + 1); }}>ES</button></div>
      ${children}
      <p class="fine">${t('privacyNote')}</p>
    </div>
  </div>`;
}

export function AuthView() {
  const [mode, setMode] = useState('login'); // login | code | register | forgot
  const [email, setEmail] = useState(''); const [pw, setPw] = useState(''); const [name, setName] = useState('');
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg('');
    try {
      if (mode === 'login') {
        const { error } = await sb.auth.signInWithPassword({ email, password: pw });
        if (error) setMsg(error.message);
      } else if (mode === 'code') {
        if (code.trim().length < 6) { setMsg(t('codeInvalid')); } else { setMode('register'); }
      } else if (mode === 'register') {
        if (code) localStorage.setItem('jpr_pending_code', code.trim().toUpperCase());
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { data: { full_name: name, lang: getLang() }, emailRedirectTo: location.origin } });
        if (error) setMsg(error.message);
        else if (!data.session) { setMsg(t('checkEmail')); setMode('login'); }
      } else if (mode === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin });
        setMsg(error ? error.message : t('resetSent'));
      }
    } finally { setBusy(false); }
  };
  return html`<${AuthFrame}>
    <form class="auth-form" onSubmit=${submit}>
      <h2>${mode === 'login' ? t('login') : mode === 'forgot' ? t('forgot') : t('register')}</h2>
      ${mode === 'code' ? html`<p class="muted">${t('codeStep')}</p>
        <${Field} label=${t('accessCode')}><input class="code-input" value=${code} onInput=${(e) => setCode(e.target.value.toUpperCase())} maxlength="12" autocomplete="off" autofocus required /></${Field}>` : null}
      ${mode === 'register' ? html`
        ${code ? html`<div class="code-chip">${t('accessCode')}: <b>${code}</b></div>` : null}
        <${Field} label=${t('fullName')}><input value=${name} onInput=${(e) => setName(e.target.value)} required autocomplete="name" /></${Field}>` : null}
      ${mode !== 'code' ? html`<${Field} label=${t('email')}><input type="email" value=${email} onInput=${(e) => setEmail(e.target.value)} required autocomplete="email" /></${Field}>` : null}
      ${mode === 'login' || mode === 'register' ? html`<${Field} label=${t('password')}><input type="password" value=${pw} onInput=${(e) => setPw(e.target.value)} required minlength="8" autocomplete=${mode === 'login' ? 'current-password' : 'new-password'} /></${Field}>` : null}
      ${msg ? html`<p class="form-msg">${msg}</p>` : null}
      <button class="btn primary block" disabled=${busy}>${busy ? t('loading') : mode === 'login' ? t('login') : mode === 'code' ? t('start') : mode === 'forgot' ? t('save') : t('register')}</button>
      <div class="auth-links">
        ${mode === 'login' ? html`<button type="button" class="link" onClick=${() => setMode('code')}>${t('haveCode')} →</button>
          <button type="button" class="link" onClick=${() => { setCode(''); setMode('register'); }}>${t('register')}</button>
          <button type="button" class="link muted" onClick=${() => setMode('forgot')}>${t('forgot')}</button>`
        : html`<button type="button" class="link" onClick=${() => { setMode('login'); setMsg(''); }}>← ${t('haveAccount')}</button>`}
      </div>
    </form>
  </${AuthFrame}>`;
}

export function PendingView({ onDone }) {
  const [code, setCode] = useState(''); const [busy, setBusy] = useState(false); const [canBoot, setCanBoot] = useState(false);
  useEffect(() => { sb.rpc('has_superadmin').then(({ data }) => setCanBoot(data === false)); }, []);
  const redeem = async (e) => {
    e.preventDefault(); setBusy(true);
    const { data, error } = await sb.rpc('redeem_code', { p_code: code });
    setBusy(false);
    if (error || !data?.ok) toast(t('codeInvalid'), 'error'); else { toast(t('codeOk')); onDone(); }
  };
  const boot = async () => { const { data } = await sb.rpc('claim_superadmin'); if (data) onDone(); else toast(t('error'), 'error'); };
  return html`<${AuthFrame}>
    <form class="auth-form" onSubmit=${redeem}>
      <h2>${t('pendingTitle')}</h2>
      <p class="muted">${t('pendingText')}</p>
      <${Field} label=${t('accessCode')}><input class="code-input" value=${code} onInput=${(e) => setCode(e.target.value.toUpperCase())} required autofocus /></${Field}>
      <button class="btn primary block" disabled=${busy}>${t('start')}</button>
      ${canBoot ? html`<div class="boot"><h3>${t('bootstrapTitle')}</h3><p>${t('bootstrapText')}</p><button type="button" class="btn block" onClick=${boot}>${t('bootstrapBtn')}</button></div>` : null}
      <button type="button" class="link" onClick=${() => sb.auth.signOut()}>${t('logout')}</button>
    </form>
  </${AuthFrame}>`;
}

export function ResetPasswordView({ onDone }) {
  const [pw, setPw] = useState('');
  const save = async (e) => { e.preventDefault(); const { error } = await sb.auth.updateUser({ password: pw }); if (error) toast(error.message, 'error'); else { toast(t('saved')); onDone(); } };
  return html`<${AuthFrame}><form class="auth-form" onSubmit=${save}><h2>${t('setPassword')}</h2>
    <${Field} label=${t('newPassword')}><input type="password" minlength="8" value=${pw} onInput=${(e) => setPw(e.target.value)} required /></${Field}>
    <button class="btn primary block">${t('save')}</button></form></${AuthFrame}>`;
}
