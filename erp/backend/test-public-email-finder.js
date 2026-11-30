// node --test --test-force-exit test-public-email-finder.js
const test = require('node:test');
const assert = require('node:assert');
const { pickEmail, facebookPageOf } = require('./public-email-finder');

const biz = { businessName: 'Ovation Med Spa', websiteUrl: 'https://www.ovationmedspa.com/' };

test('garde seulement une adresse visible dans un résultat, classée par source', () => {
    const r = pickEmail([
        { title: 'Ovation Med Spa - Crunchbase', snippet: 'Contact Email staff@ovationmedspa.com', link: 'https://www.crunchbase.com/organization/ovation-med-spa' }
    ], biz);
    assert.equal(r.email, 'staff@ovationmedspa.com');
    assert.equal(r.source_type, 'directory');
    assert.equal(r.sameDomain, true);
});

test('le site ou la page Facebook de l\'entreprise passent avant un annuaire', () => {
    const r = pickEmail([
        { title: 'Ovation Med Spa | Yelp', snippet: 'email: other@gmail.com', link: 'https://yelp.com/biz/ovation' },
        { title: 'Ovation Med Spa | Houston TX', snippet: 'Write to us: staff@ovationmedspa.com', link: 'https://www.facebook.com/OvationMed/' }
    ], biz);
    assert.equal(r.email, 'staff@ovationmedspa.com');
    assert.equal(r.source_type, 'facebook');
});

test('ignore les adresses factices et celles d\'une autre entreprise dans un annuaire', () => {
    assert.equal(pickEmail([{ title: 'Ovation Med Spa', snippet: 'name@example.com', link: 'https://x.com/a' }], biz), null);
    assert.equal(pickEmail([{ title: 'Best med spas in Houston', snippet: 'info@otherspa.com', link: 'https://list.com/x' }], biz), null);
    assert.equal(pickEmail([{ title: 'Ovation Med Spa', snippet: 'jane.doe@ovationchain.com', link: 'https://x.com/a' }], biz), null);
    assert.equal(pickEmail([{ title: 'Ovation Med Spa - Québec', snippet: 'propriete.intellectuelle@msss.gouv.qc.ca', link: 'https://x.com/b' }], biz), null);
});

test('repère un avis « pas de sollicitation »', () => {
    const r = pickEmail([{ title: 'Contact - Ovation Med Spa', snippet: 'staff@ovationmedspa.com. No solicitations please.', link: 'https://www.ovationmedspa.com/contact' }], biz);
    assert.equal(r.source_type, 'website');
    assert.equal(r.no_solicitation_notice, true);
});

test('trouve la page Facebook officielle (racine), pas une vidéo d\'une autre page', () => {
    assert.equal(facebookPageOf([
        { title: 'Some group', link: 'https://www.facebook.com/groups/123/' },
        { title: 'Ovation Med Spa | Houston TX', link: 'https://www.facebook.com/OvationMed/videos/abc/1294628772003619/' }
    ], 'Ovation Med Spa'), 'https://www.facebook.com/OvationMed/');
    assert.equal(facebookPageOf([{ title: 'Other Spa', link: 'https://www.facebook.com/OtherSpa/' }], 'Ovation Med Spa'), null);
});
