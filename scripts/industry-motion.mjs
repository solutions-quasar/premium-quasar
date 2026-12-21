// Animated sections of the industry landing pages (between the hero and the offer), used by build-seo-site.mjs.
// Pure HTML + CSS (classes im-*, styles.css) driven by /industry-motion.js, which starts a scene when it scrolls into
// view and pauses it when it leaves. Without JS or with reduced motion, every element is shown in its final state.
// The mock-ups show the client's future site ("Your company"), never numbers or results we can't prove.

// without: scene names to leave out (e.g. ['assistant'] when the page already has its own AI receptionist section)
export function renderIndustryMotion(ind, lang, { esc, tr, ICONS, heroSmall, without = [] }) {
  const isFr = lang === 'fr';
  const t = (o) => esc(tr(o, lang));
  const m = ind.motion;
  const list = (o) => (o?.[lang] || o?.en || []).map(esc);
  const company = isFr ? 'Votre entreprise' : 'Your company';
  const stars = '<span class="im-stars" aria-hidden="true">★★★★★</span>';
  const pin = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>';
  const check = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';
  const services = list(m.servicePages);

  // 1. Before they call: a realistic lightweight mini-website inside a modern phone frame;
  // each checklist item lights up the exact part of the mini-website that answers it.
  const DEMO_PRESETS = {
    law_firms: {
      brand: isFr ? 'Mercier & Associés' : 'Mercier & Partners',
      mono: 'M',
      url: isFr ? 'mercieravocats.ca' : 'mercierlaw.ca',
      heroImg: '/img/law_credibility-800.webp',
      tag: isFr ? 'DROIT DES AFFAIRES & LITIGE' : 'CORPORATE & CIVIL LAW',
      headline: isFr ? 'Un conseil juridique clair et rigoureux' : 'Clear Counsel for Complex Matters',
      sub: isFr ? 'Cabinet bilingue • Consultation initiale structurée' : 'Bilingual firm • Structured initial consultation',
      ctaPrimary: isFr ? 'Consultation' : 'Consultation',
      ctaCall: isFr ? 'Appeler' : 'Call now',
      people: isFr ? ['Me C. Mercier · Affaires', 'Me D. Laurent · Litige'] : ['C. Mercier · Corporate', 'D. Laurent · Litigation'],
      hl: { services: 'im-hl1', trust: 'im-hl2', cta: 'im-hl3' }
    },
    dentists: {
      brand: isFr ? 'Clinique Lumière' : 'Lumiere Dental',
      mono: 'L',
      url: isFr ? 'cliniquelumiere.ca' : 'lumieredental.ca',
      heroImg: '/img/hero-dentists-poster.webp',
      tag: isFr ? 'SOINS DENTAIRES MODERNES' : 'MODERN FAMILY DENTISTRY',
      headline: isFr ? 'Des soins doux pour toute la famille' : 'Gentle Care. Confident Smiles.',
      sub: isFr ? 'Nouveaux patients bienvenus • Bilingue' : 'Accepting new patients • Bilingual team',
      ctaPrimary: isFr ? 'Rendez-vous' : 'Book online',
      ctaCall: isFr ? 'Appeler' : 'Call clinic',
      people: isFr ? ['Dre M. Tremblay · Implants', 'Dr A. Roy · Orthodontie'] : ['Dr. M. Tremblay · Implants', 'Dr. A. Roy · Ortho'],
      hl: { services: 'im-hl1', trust: 'im-hl2', cta: 'im-hl3' }
    },
    realtors: {
      brand: isFr ? 'Vanguard Immobilier' : 'Vanguard Realty',
      mono: 'V',
      url: isFr ? 'vanguardimmo.ca' : 'vanguardrealty.ca',
      heroImg: '/img/hero-realtors-poster.webp',
      tag: isFr ? 'RÉSIDENTIEL & PRESTIGE' : 'RESIDENTIAL & LUXURY',
      headline: isFr ? 'Vendez et achetez en toute confiance' : 'Buy & Sell With Confidence',
      sub: isFr ? 'Mise en marché stratégique • Bilingue' : 'Strategic marketing • Bilingual service',
      ctaPrimary: isFr ? 'Évaluation' : 'Valuation',
      ctaCall: isFr ? 'Appeler' : 'Call now',
      people: isFr ? ['Courtier agréé · Bilingue'] : ['Licensed Broker · Bilingual'],
      hl: { cta: 'im-hl1', services: 'im-hl2', trust: 'im-hl3' }
    },
    plumbers: {
      brand: isFr ? 'Plomberie Apex' : 'Apex Plumbing Co.',
      mono: 'A',
      url: isFr ? 'plomberieapex.ca' : 'apexplumbing.ca',
      heroImg: heroSmall,
      tag: isFr ? 'SERVICE RAPIDE 24/7' : '24/7 LOCAL SERVICE',
      headline: isFr ? 'Plombiers certifiés, intervention rapide' : 'Licensed Local Plumbers, Fast',
      sub: isFr ? 'Soumission claire • Travail garanti' : 'Upfront quotes • Guaranteed work',
      ctaPrimary: isFr ? 'Soumission' : 'Get quote',
      ctaCall: isFr ? 'Appeler' : 'Call now',
      people: [],
      hl: { cta: 'im-hl1', services: 'im-hl2', trust: 'im-hl3' }
    },
    medspas: {
      brand: isFr ? 'Clinique Éclat' : 'Eclat MedSpa',
      mono: 'E',
      url: isFr ? 'cliniqueeclat.ca' : 'eclatmedspa.ca',
      heroImg: heroSmall,
      tag: isFr ? 'MÉDICO-ESTHÉTIQUE' : 'AESTHETIC CLINIC',
      headline: isFr ? 'Soins esthétiques naturels et sur mesure' : 'Refined, Natural Aesthetic Care',
      sub: isFr ? 'Consultation personnalisée • Bilingue' : 'Personalized consultations • Bilingual',
      ctaPrimary: isFr ? 'Consultation' : 'Book visit',
      ctaCall: isFr ? 'Appeler' : 'Call clinic',
      people: isFr ? ['Inf. S. Gagnon · Injections', 'Dre L. Chen · Laser'] : ['S. Gagnon, RN · Injectables', 'Dr. L. Chen · Laser'],
      hl: { services: 'im-hl1', trust: 'im-hl2', cta: 'im-hl3' }
    },
    accountants: {
      brand: isFr ? 'Bélanger CPA' : 'Belanger CPA LLP',
      mono: 'B',
      url: isFr ? 'belangercpa.ca' : 'belangercpa.ca',
      heroImg: '/img/law_credibility-800.webp',
      tag: isFr ? 'FISCALITÉ & CONSEIL PME' : 'CORPORATE TAX & ADVISORY',
      headline: isFr ? 'Une comptabilité claire pour croître' : 'Clear Accounting for Growing Businesses',
      sub: isFr ? 'PME & particuliers • Cabinet bilingue' : 'Businesses & individuals • Bilingual firm',
      ctaPrimary: isFr ? 'Consultation' : 'Consultation',
      ctaCall: isFr ? 'Appeler' : 'Call firm',
      people: isFr ? ['M. Bélanger, CPA · PME', 'N. Patel, CPA · Fiscalité'] : ['M. Belanger, CPA · Tax', 'N. Patel, CPA · Advisory'],
      hl: { services: 'im-hl1', trust: 'im-hl2', cta: 'im-hl3' }
    },
    contractors: {
      brand: isFr ? 'Construction Nordik' : 'Nordik Contracting',
      mono: 'N',
      url: isFr ? 'constructionnordik.ca' : 'nordikcontracting.ca',
      heroImg: heroSmall,
      tag: isFr ? 'RÉNOVATION & CONSTRUCTION' : 'CUSTOM REMODELING',
      headline: isFr ? 'Rénovations clés en main soignées' : 'Turnkey Renovations Built to Last',
      sub: isFr ? 'Licencié & assuré • Soumission structurée' : 'Licensed & insured • Clear estimates',
      ctaPrimary: isFr ? 'Soumission' : 'Get estimate',
      ctaCall: isFr ? 'Appeler' : 'Call now',
      people: [],
      hl: { services: 'im-hl1', trust: 'im-hl2', cta: 'im-hl3' }
    },
    hvac: {
      brand: isFr ? 'Confort Boréal CVAC' : 'Boreal Comfort HVAC',
      mono: 'C',
      url: isFr ? 'confortboreal.ca' : 'borealhvac.ca',
      heroImg: heroSmall,
      tag: isFr ? 'THERMOPOMPES & CVAC' : 'HEATING, AC & HEAT PUMPS',
      headline: isFr ? 'Installation & réparation rapides' : 'Fast HVAC Service & Heat Pumps',
      sub: isFr ? 'Techniciens certifiés • Service bilingue' : 'Certified techs • Bilingual service',
      ctaPrimary: isFr ? 'Soumission' : 'Free quote',
      ctaCall: isFr ? 'Appeler' : 'Call now',
      people: [],
      hl: { cta: 'im-hl1', services: 'im-hl2', trust: 'im-hl3' }
    }
  };
  const dp = DEMO_PRESETS[ind.key] || DEMO_PRESETS.plumbers;
  const chev = '<svg viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>';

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
              <div class="im-status">
                <span>9:41</span>
                <span class="im-island"></span>
                <span class="im-sig"><i></i><i></i><i></i></span>
              </div>
              <div class="im-urlbar"><span class="im-lock"></span>${esc(dp.url)}</div>
              <div class="im-mini-nav">
                <div class="im-mini-brand"><span class="im-logo">${dp.mono}</span><span class="im-name">${esc(dp.brand)}</span></div>
                <div class="im-mini-nav-r"><span class="im-mini-lang">EN·FR</span><span class="im-mini-burger"><i></i><i></i></span></div>
              </div>
              <div class="im-mini-hero" style="background-image:url('${dp.heroImg}')">
                <div class="im-mini-hero-ov"></div>
                <div class="im-mini-hero-in">
                  <span class="im-mini-tag">${esc(dp.tag)}</span>
                  <strong class="im-mini-h">${esc(dp.headline)}</strong>
                  <span class="im-mini-sub">${esc(dp.sub)}</span>
                </div>
              </div>
              <div class="im-body">
                <div class="im-mini-sec ${dp.hl.services}">
                  <div class="im-mini-sec-h"><span>${isFr ? 'Services' : 'Services'}</span><span class="im-area-pill">${pin} ${t(m.area)}</span></div>
                  <div class="im-mini-grid">
                    ${services.slice(0, 4).map(s => `<span class="im-mini-card"><span>${s}</span>${chev}</span>`).join('')}
                  </div>
                </div>
                <div class="im-trust ${dp.hl.trust}">
                  <div class="im-trust-top">
                    <span class="im-badge">${check} ${t(m.licence)}</span>
                    <span class="im-review">${stars} Google</span>
                  </div>
                  ${dp.people.length ? `<div class="im-people">${dp.people.map(p => `<span class="im-person"><i></i>${esc(p)}</span>`).join('')}</div>` : ''}
                </div>
              </div>
              <div class="im-cta-dock ${dp.hl.cta}">
                <span class="im-cta-sec">${esc(dp.ctaPrimary)}</span>
                <span class="im-call-btn">${ICONS.phone}<span>${esc(dp.ctaCall)}</span><i class="im-tap"></i></span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>`;

  // 2. Page by page: the site map builds itself (home → main page → one page per service), then the form, Google, GA4
  const build = ind.build && !without.includes('build') ? `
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
    </section>` : '';

  // 3. From search to call: four screens play in turn along a progress line
  const journey = ind.journey && !without.includes('journey') ? `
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
    </section>` : '';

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

  const scenes = { checks, build, journey, assistant };
  return Object.keys(scenes).filter(k => !without.includes(k)).map(k => scenes[k]).join('');
}
