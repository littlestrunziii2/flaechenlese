/* =====================================================================
   zugang-gate.js – Freigabe für Silas' Webseiten (Spezifikation: Zugang-Admin/ZUGANG.md)
   Master-Datei: Zugang-Admin/gate/zugang-gate.js – in Seiten nur KOPIEREN, nicht dort ändern.

   Einbinden (am Ende von <body>):
     <script src="zugang-gate.js"></script>
     <script>ZugangGate.start({ site: 'flaechenlese', title: 'Flächenlese' });</script>

   Optionen: site (Pflicht, wie in firestore.rules), title, onApproved({name, role, uid}),
             blockUntilApproved (Standard true: beim allerersten Mal wartet die Seite),
             accent / bg / text (Farben des Bildschirms).
   Verhalten: anonyme Anmeldung je Gerät → einmal Namen eingeben → sofort drin (status 'approved').
   Silas sieht das Gerät in der Zugang-App: Kicken = Eintrag löschen (Name neu eingeben), Sperren = dauerhaft draußen.
   Ein schon freigegebenes Gerät startet sofort (auch offline); eine Sperre wirkt beim nächsten Kontakt.
   ===================================================================== */
(function () {
  const CONFIG = {
    apiKey: "AIzaSyAFSQNZVyjeJ1XNen4s8xCcMW_11YoSpn0",
    authDomain: "silvester-2627.firebaseapp.com",
    projectId: "silvester-2627",
    storageBucket: "silvester-2627.firebasestorage.app",
    messagingSenderId: "308909621953",
    appId: "1:308909621953:web:a74514d932cc6d7c25ca40"
  };
  const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
  const NTFY = 'zugang-1590385e8d6f5f29';
  const LOG_EVERY = 30 * 60e3;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ls = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
               set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };

  function deviceLabel() {
    const u = navigator.userAgent;
    const os = /iPhone/.test(u) ? 'iPhone' : /iPad|Macintosh.*Mobile/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android'
      : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Gerät';
    const br = /; wv\)/.test(u) ? 'App' : /SamsungBrowser/.test(u) ? 'Samsung Internet' : /Edg\//.test(u) ? 'Edge'
      : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Chrome|CriOS/.test(u) ? 'Chrome' : /Safari/.test(u) ? 'Safari' : 'Browser';
    return os + ' · ' + br;
  }

  let el, box, opt;
  function ui() {
    if (el) return;
    const a = opt.accent || '#17161a', bg = opt.bg || '#f4f1ec', tx = opt.text || '#17161a';
    const st = document.createElement('style');
    st.textContent = `#zg{position:fixed;inset:0;z-index:2147483000;display:none;align-items:center;justify-content:center;padding:18px;background:${bg};color:${tx};font:500 16px/1.45 system-ui,Roboto,"Segoe UI",sans-serif}
#zg.on{display:flex}#zg .b{max-width:420px;width:100%}#zg h2{font-size:24px;margin:0 0 8px;letter-spacing:-.01em}
#zg .m{opacity:.8}#zg input{width:100%;box-sizing:border-box;font:inherit;padding:13px 14px;border-radius:14px;border:1.5px solid ${tx}33;background:transparent;color:inherit;margin:14px 0 10px}
#zg button{font:inherit;font-weight:650;border:0;border-radius:99px;padding:13px 18px;cursor:pointer}
#zg .p{width:100%;background:${a};color:${bg}}#zg .s{background:${tx}14;color:inherit;margin-top:12px}
#zg .f{font-size:12.5px;opacity:.65;margin-top:16px;line-height:1.4}`;
    document.head.appendChild(st);
    el = document.createElement('div'); el.id = 'zg'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="b"></div>'; box = el.firstChild;
    document.body.appendChild(el);
  }
  const show = html => { ui(); box.innerHTML = html; el.classList.add('on'); };
  const hide = () => { if (el) el.classList.remove('on'); };
  const NOTE = () => `<div class="f">Gespeichert werden nur dein Name, dein Gerätetyp (z.&nbsp;B. „Android · Chrome“) und wann du die Seite öffnest – damit Silas sieht, wer die Seite nutzt. Die Anmeldezeiten werden nach 90 Tagen gelöscht. Speicherort: Google Firebase (EU). Löschen: jederzeit bei Silas.</div>`;

  async function start(o) {
    opt = Object.assign({ blockUntilApproved: true, title: document.title }, o);
    const K = 'zugang_ok_' + opt.site;
    const known = ls.get(K) === '1';
    if (!known && opt.blockUntilApproved) show(`<h2>${esc(opt.title)}</h2><div class="m">Verbinde …</div>`);

    let appM, authM, fs;
    try {
      [appM, authM, fs] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')]);
    } catch (e) {
      if (known) return;   // offline, aber schon freigegeben: Seite normal nutzen
      return show(`<h2>Keine Verbindung</h2><div class="m">Bitte Internet prüfen und die Seite neu laden.</div>`);
    }
    const app = appM.getApps().find(a => a.name === 'zugang') || appM.initializeApp(CONFIG, 'zugang');
    const auth = authM.getAuth(app);
    let db; try { db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache() }); } catch (e) { db = fs.getFirestore(app); }
    try { if (!auth.currentUser) await new Promise(r => { const u = authM.onAuthStateChanged(auth, x => { u(); r(x); }); });
          if (!auth.currentUser) await authM.signInAnonymously(auth); }
    catch (e) { if (!known) show(`<h2>Keine Verbindung</h2><div class="m">Bitte Internet prüfen und die Seite neu laden.</div>`); return; }

    const uid = auth.currentUser.uid, ref = fs.doc(db, 'zugang', uid);
    let fired = false;
    fs.onSnapshot(ref, snap => {
      const z = snap.exists() ? snap.data() : null;
      if (z && z.status === 'approved' && z.site === opt.site) {
        ls.set(K, '1'); hide();
        const last = +ls.get(K + '_log') || 0;
        if (Date.now() - last > LOG_EVERY) {
          ls.set(K + '_log', String(Date.now()));
          fs.addDoc(fs.collection(db, 'nutzung'), { uid, name: z.name, site: opt.site, device: deviceLabel(), at: fs.serverTimestamp() }).catch(() => {});
        }
        if (!fired) { fired = true; opt.onApproved && opt.onApproved({ name: z.name, role: z.role || '', uid }); }
        return;
      }
      if (snap.metadata.fromCache && !z && known) return;   // offline ohne Daten: nicht aussperren
      ls.set(K, '');
      if (!z) {
        show(`<h2>${esc(opt.title)}</h2><div class="m">Gib einmal deinen Namen ein, danach kommst du auf diesem Gerät immer direkt rein.</div>
          <form id="zgf"><input name="n" maxlength="40" placeholder="Dein Name" required autocomplete="name"><button class="p">Weiter</button></form>${NOTE()}`);
        const f = box.querySelector('#zgf');
        f.onsubmit = async e => {
          e.preventDefault(); const n = f.n.value.trim(); if (!n) return;
          f.querySelector('button').disabled = true;
          try {
            // Automatisch frei (seit 16.12.2026). Silas sieht das Gerät in der Zugang-App und kann es kicken oder sperren.
            await fs.setDoc(ref, { name: n, site: opt.site, status: 'approved', device: deviceLabel(), at: fs.serverTimestamp() });
            fetch('https://ntfy.sh/' + NTFY, { method: 'POST', body: 'Neues Gerät: ' + opt.title + ' (automatisch drin)',
              headers: { Title: 'Zugang', Tags: 'key', Click: 'zugangadmin://open' } }).catch(() => {});
          } catch (err) { f.querySelector('button').disabled = false; alert('Hat nicht geklappt. Bitte nochmal versuchen.'); }
        };
      } else if (z.status === 'pending' && z.site === opt.site) {
        show(`<h2>Anfrage gesendet ✓</h2><div class="m">Hallo ${esc(z.name)}! Silas schaut sich deine Anfrage an. Sobald du freigegeben bist, geht die Seite hier von selbst auf – du kannst sie auch schließen und später wieder öffnen.</div>
          <button class="s" id="zgd">Anfrage zurückziehen</button>${NOTE()}`);
        box.querySelector('#zgd').onclick = () => fs.deleteDoc(ref).catch(() => {});
      } else {
        show(`<h2>Kein Zugang</h2><div class="m">Für dieses Gerät ist die Seite nicht freigegeben. Wenn das ein Versehen ist, melde dich bei Silas.</div>`);
        opt.onBlocked && opt.onBlocked();
      }
    }, err => {
      if (known) return;
      show(err.code === 'permission-denied'
        ? `<h2>Gleich wieder da</h2><div class="m">Der Zugang wird gerade eingerichtet. Bitte später noch einmal öffnen.</div>`
        : `<h2>Keine Verbindung</h2><div class="m">Bitte Internet prüfen und die Seite neu laden.</div>`);
    });
  }

  window.ZugangGate = { start, deviceLabel };
})();
