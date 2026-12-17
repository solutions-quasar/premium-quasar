// Animated sections of the industry landing pages (between the hero and the offer), used by build-seo-site.mjs.
// Pure HTML + CSS (classes im-*, styles.css) driven by /industry-motion.js, which starts a scene when it scrolls into
// view and pauses it when it leaves. Without JS or with reduced motion, every element is shown in its final state.
// The mock-ups show the client's future site ("Your company"), never numbers or results we can't prove.

export function renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall }) {
  const isFr = lang === 'fr';
  const t = (o) => esc(tr(o, lang));
  const m = ind.motion;
  const list = (o) => (o?.[lang] || o?.en || []).map(esc);
  const company = isFr ? 'Votre entreprise' : 'Your company';
  const stars = '<span class="im-stars" aria-hidden="true">★★★★★</span>';
  const pin = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
  const check = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const services = list(m.servicePages);

  // 1. Before they call: a phone showing the client's site; each check lights up the part of the screen that answers it
  const checks = `
    <section class="ind-section ind-alt im-scene im-checks" data-im>
      <div class="container im-split">
        <div class="im-copy">
          <div class="ind-head">
            <span class="uppercase text-gold">${t(ind.checks.tag)}</span>
            <h2>${t(ind.checks.title)}</h2>
          </div>
          <ol class="im-list im-cycle3">
            ${ind.checks.items.map(i => `<li><h3>${t(i.t)}</h3><p>${t(i.d)}</p></li>`).join('')}
          </ol>
        </div>
        <div class="im-stage" aria-hidden="true">
          <div class="im-phone">
            <div class="im-screen">
              <div class="im-bar"><span class="im-logo"></span><span class="im-name">${company}</span></div>
              <div class="im-photo" style="background-image:url('${heroSmall}')"></div>
              <div class="im-body">
                <span class="im-l w90 big"></span><span class="im-l w70"></span>
                <div class="im-chips im-hl2">${services.slice(0, 2).map(s => `<span class="im-chip">${s}</span>`).join('')}<span class="im-chip im-area">${pin} ${t(m.area)}</span></div>
                <div class="im-trust im-hl3"><span class="im-badge">${check} ${t(m.licence)}</span><span class="im-review">${stars} Google</span></div>
              </div>
              <div class="im-call im-hl1">${ICONS.phone}<span>${isFr ? 'Appeler' : 'Call now'}</span><i class="im-tap"></i></div>
            </div>
          </div>
        </div>
      </div>
    </section>`;

  // 2. Page by page: the site map builds itself (home → main page → one page per service), then the form, Google, GA4
  const build = `
    <section class="ind-section im-scene" data-im>
      <div class="container im-split im-rev">
        <div class="im-copy">
          <div class="ind-head">
            <span class="uppercase text-gold">${t(ind.build.tag)}</span>
            <h2>${t(ind.build.title)}</h2>
            <p>${t(ind.build.intro)}</p>
          </div>
          <ul class="im-list im-plain">
            ${ind.build.items.map(i => `<li><h3>${t(i.t)}</h3><p>${t(i.d)}</p></li>`).join('')}
          </ul>
        </div>
        <div class="im-stage" aria-hidden="true">
          <div class="im-map">
            <div class="im-tree">
              <div class="im-node im-root" style="--d:0">${isFr ? 'Accueil' : 'Home'}</div>
              <div class="im-kids">
                <div class="im-node im-main" style="--d:1">${t(m.mainPage)}</div>
                ${services.map((s, n) => `<div class="im-node im-sub" style="--d:${n + 2}"><b>+</b> ${s}</div>`).join('')}
                <div class="im-node" style="--d:${services.length + 2}">Contact</div>
              </div>
            </div>
            <div class="im-cards">
              <div class="im-card im-form" style="--d:${services.length + 3}">
                <span class="im-field"></span><span class="im-field"></span><span class="im-field tall"></span>
                <span class="im-send">${isFr ? 'Envoyer la demande' : 'Send request'}</span>
              </div>
              <div class="im-card im-gbp" style="--d:${services.length + 4}">
                <span class="im-g">G</span><div><strong>${company}</strong>${stars}</div>
              </div>
              <div class="im-card im-ga" style="--d:${services.length + 5}">
                <div class="im-bars"><i></i><i></i><i></i><i></i><i></i><i></i></div>
                <span>${isFr ? 'Appels et demandes' : 'Calls and requests'}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>`;

  // 3. From search to call: four screens play in turn along a progress line
  const journey = `
    <section class="ind-section ind-alt im-scene" data-im>
      <div class="container">
        <div class="ind-head">
          <span class="uppercase text-gold">${t(ind.journey.tag)}</span>
          <h2>${t(ind.journey.title)}</h2>
        </div>
        <div class="im-track" aria-hidden="true"><i></i></div>
        <ol class="im-journey im-cycle4">
          <li>
            <div class="im-mini" aria-hidden="true">
              <div class="im-search"><span class="im-typed">${t(m.query)}</span><i class="im-caret"></i></div>
              <span class="im-l w90"></span><span class="im-l w70"></span><span class="im-l w80"></span>
            </div>
            <h3>${t(ind.journey.steps[0].t)}</h3><p>${t(ind.journey.steps[0].d)}</p>
          </li>
          <li>
            <div class="im-mini" aria-hidden="true">
              <span class="im-l w50 faint"></span>
              <div class="im-result"><span class="im-url">${company.toLowerCase().replace(/\s+/g, '')}.com</span><strong>${t(m.resultTitle)}</strong><span class="im-l w90"></span><i class="im-tap"></i></div>
              <span class="im-l w80 faint"></span><span class="im-l w60 faint"></span>
            </div>
            <h3>${t(ind.journey.steps[1].t)}</h3><p>${t(ind.journey.steps[1].d)}</p>
          </li>
          <li>
            <div class="im-mini" aria-hidden="true">
              <div class="im-photo sm" style="background-image:url('${heroSmall}')"></div>
              <span class="im-l w80 big"></span>
              <div class="im-trust"><span class="im-badge">${check} ${t(m.licence)}</span></div>
              <div class="im-trust"><span class="im-review">${stars} Google</span></div>
            </div>
            <h3>${t(ind.journey.steps[2].t)}</h3><p>${t(ind.journey.steps[2].d)}</p>
          </li>
          <li>
            <div class="im-mini im-calling" aria-hidden="true">
              <div class="im-ring">${ICONS.phone}</div>
              <strong>${company}</strong>
              <span>${isFr ? 'Appel en cours…' : 'Calling…'}</span>
            </div>
            <h3>${t(ind.journey.steps[3].t)}</h3><p>${t(ind.journey.steps[3].d)}</p>
          </li>
        </ol>
      </div>
    </section>`;

  // 4. Option: the chat assistant answers and books an estimate
  const slots = list(m.slots);
  const assistant = ind.assistant ? `
    <section class="ind-section im-scene" data-im>
      <div class="container im-split">
        <div class="im-copy">
          <div class="ind-head">
            <span class="uppercase text-gold">${t(ind.assistant.tag)}</span>
            <h2>${t(ind.assistant.title)}</h2>
            <p>${t(ind.assistant.text)}</p>
          </div>
        </div>
        <div class="im-stage" aria-hidden="true">
          <div class="im-chat">
            <div class="im-chat-head"><span class="im-dot"></span>${isFr ? 'Assistant' : 'Assistant'} · ${company}</div>
            <div class="im-msgs">
              <p class="im-msg me">${t(m.chatQ)}</p>
              <div class="im-reply"><p class="im-msg typing"><i></i><i></i><i></i></p><p class="im-msg bot">${t(m.chatA)}</p></div>
              <div class="im-slots">${slots.map((s, n) => `<span class="im-slot${n ? ' pick' : ''}">${s}</span>`).join('')}</div>
              <p class="im-msg bot ok">${check} ${t(m.booked)}</p>
            </div>
          </div>
        </div>
      </div>
    </section>` : '';

  return checks + build + journey + assistant;
}
