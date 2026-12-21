// Industry type + colour guide shared by the demo generator (index.js) and the demo assistant (assistant.js):
// both pick the heading font and the two brand colours from the same rules, so a demo always looks like its industry.

// Fonts of demo/template-loader.js (FONTS): what each one feels like
const FONT_GUIDE = `FONTS (headingFont; the body text is always a plain, highly readable sans):
- "intertight": neutral, professional, all-purpose. Safe default for anything.
- "geist": clean, modern, precise: medical, dental, clinics, tech, modern offices.
- "manrope": friendly, rounded, approachable: home services, trades, cleaning, landscaping, family businesses.
- "newsreader": classic serif, trustworthy, calm: law, notary, accounting, finance, insurance, funeral homes, heritage brands, spas and massage that want a reassuring, established feel.
- "fraunces": warm, soft serif, elegant and premium: spas, med spas, massage, esthetics, beauty, wellness, restaurants, cafés, boutiques, real estate, weddings. THE default serif for these.
- "instrument": tall, narrow editorial serif. ONLY when the team asks for it by name (the team does not like it as a default).
- "outfit": soft geometric, light and upbeat: fitness, yoga, kids, daycare, pets.
- "bricolage": bold and quirky. ONLY for playful brands (food trucks, events, youth, entertainment) or when the team asks for it; never for health, care, law, finance, funeral or trades.
- "spacegrotesk": technical, angular. ONLY for IT, engineering, electronics, auto performance; never for health, care, spa, food or family services.
READABILITY FIRST: never pick a font because it is unusual. When unsure, use "intertight" (sans) or "fraunces" (serif).`;

// Industry → font + palette. Brand colours from the logo/site always win; the palette fills the gaps (no clear brand
// colour, a black/grey/white logo, or the team asks to "adapt the palette to the industry").
const INDUSTRY_GUIDE = `INDUSTRY STYLE (font → palette; primary = buttons, deep enough for white text; secondary = small accents and the dark closing section):
- Spa, med spa, massage, esthetics, wellness, beauty: fraunces → warm and reassuring: terracotta #A0583C, clay #9A5B45, sage #5F7357, deep taupe #6E5A4B, plum #6B3F55; secondary warm sand #C9A98A, deep espresso #2E2420 or olive #4C5A3E. Never neon, never cold electric blue.
- Medical, dental, physio, chiro, optometry, clinics: geist or intertight → calm and clean: teal #0F766E, deep blue #1D4E89, petrol #155E75; secondary soft aqua #7CC6C2 or navy #0F2A44.
- Law, notary, accounting, finance, insurance: newsreader or intertight → serious and stable: navy #1E3A5F, deep green #1F4D3A, burgundy #7A1F2B; secondary slate #2B3440 or muted gold #9C7A3C.
- Funeral homes: newsreader → quiet and dignified: bronze #8A6C43, slate #3F4A55; secondary charcoal #1C232B. No bright colour.
- Restaurants, cafés, bakeries, catering: fraunces or manrope → appetizing and warm: tomato red #B23A2E, paprika #B4532A, olive #5B6B2F, espresso #4A2F25; secondary cream-gold #D9A441 or deep green #24372B.
- Trades, construction, roofing, plumbing, electrical, HVAC, mold/water remediation, renovation: intertight or manrope → strong and trustworthy: deep blue #1D4ED8 or #1E40AF, safety orange #C2410C, forest green #166534; secondary charcoal #1F2933 or steel #475569.
- Cleaning, landscaping, pest control: manrope or outfit → fresh and clean: green #2F7D32, teal #0E7C7B, sky blue #0369A1; secondary leaf #8BC34A or deep green #14361F.
- Auto, garages, towing, IT, engineering: geist or spacegrotesk → technical and bold: racing red #B91C1C, deep blue #1E3A8A, graphite #374151; secondary steel #64748B or black #111827.
- Real estate, boutiques, interior design, weddings, photography: fraunces → refined: charcoal #2B2B2B, deep champagne #8C6A3F, forest #2F4A3A; secondary stone #BFB2A3.
- Fitness, yoga, sports: outfit or manrope → energetic but solid: deep coral #C2412D, strong blue #2563EB, emerald #047857; secondary near-black #111827.
- Kids, daycare, schools, pets: outfit or manrope → friendly: warm orange #C2410C, teal #0F766E, berry #9D174D; secondary sunny yellow #F2B705 (accents only).
Palette rules: 2 harmonious colours that fit the industry's mood, never neon or fluorescent, never two clashing saturated hues, never pure #000000 buttons, never a pastel, beige, mustard or grey button. Keep the business's own brand hue when it has one (deepen or soften it to fit), and use the list above to complete or replace it only when the brand gives nothing usable or the team asks.`;

// Fonts the team may name in customCss without breaking the catalogue: anything else (Comic Sans, Papyrus, scripts…) is removed
const SAFE_FONT = /^\s*(var\(--font-(head|body)\)|inherit|initial|unset)\s*(!important)?\s*$/i;
/** Drops font-family declarations and @import/@font-face from the assistant's custom CSS: fonts come from headingFont only. */
function cleanFonts(css) {
    return String(css || '')
        .replace(/@import[^;]*;?/gi, '')
        .replace(/@font-face\s*\{[^}]*\}/gi, '')
        .replace(/font-family\s*:\s*([^;}]*)(;?)/gi, (m, v) => (SAFE_FONT.test(v) ? m : ''))
        .replace(/(^|[;{\s])font\s*:\s*([^;}]*)(;?)/gi, (m, pre, v) => (/var\(--font-(head|body)\)|^\s*inherit/i.test(v) ? m : pre));
}

module.exports = { FONT_GUIDE, INDUSTRY_GUIDE, cleanFonts };
