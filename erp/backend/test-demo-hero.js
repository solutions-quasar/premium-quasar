// Demo hero defaults: city badge hidden unless turned on, short hero text (service + where, one short sentence).
// Run: node --test --test-force-exit erp/backend/test-demo-hero.js
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const catalog = () => import(pathToFileURL(path.join(__dirname, '../../demo/heroes/catalog.js')).href);

test('city badge: hidden by default, shown when turned on, other parts still shown', async () => {
    const C = await catalog();
    assert.equal(C.settings('classic-immersive', {}).showPlace, false);
    assert.equal(C.settings('classic-immersive', {}).showRating, true);
    assert.equal(C.settings('classic-immersive', { showPlace: true }).showPlace, true);
    assert.match(C.partsCss('classic-immersive', {}), /\.badge-place\{display:none!important\}/);
    assert.doesNotMatch(C.partsCss('classic-immersive', {}), /badge-rating\{display:none/);
    assert.doesNotMatch(C.partsCss('classic-immersive', { showPlace: true }), /badge-place/);
});

test('hero text: long AI copy becomes service + where and one sentence', () => {
    const { _clean: clean } = require('./demos/index');
    const d = clean({
        clinicName: 'Timeless Beauty', lang: 'en', lang2: 'es', address: '1000 Main St, Suite 200, Franklin, TN 37064',
        heroHeadline: 'Refresh Your Look, Naturally With Expert Care You Can Trust Today', heroHeadline_fr: 'Renueve su imagen de forma natural con atención experta y confiable',
        heroSubhead: 'Personalized medical aesthetics in Franklin, Tennessee, with treatments designed to help you look rested. We care about you.',
        heroSubhead_fr: 'Estética médica personalizada en Franklin, Tennessee, con tratamientos pensados para que luzca descansado. Nos importa usted.',
        services: [{ title: 'Medical Aesthetics', title_fr: 'Estética médica', description: 'x' }]
    }, null);
    assert.equal(d.heroHeadline, 'Medical Aesthetics in Franklin, TN');
    assert.equal(d.heroHeadline_fr, 'Estética médica en Franklin, TN');
    assert.equal(d.heroSubhead, 'Personalized medical aesthetics in Franklin, Tennessee, with treatments designed to help you look rested.');
    assert.equal(d.heroSubhead_fr.split('. ').length, 1);
});

test('hero text: short AI copy is kept as is', () => {
    const { _clean: clean } = require('./demos/index');
    const d = clean({ address: '12 Rue Principale, Laval, QC H7N 1A1', heroHeadline: 'Dental Clinic in Laval, QC', heroHeadline_fr: 'Clinique dentaire à Laval, QC', heroSubhead: 'Cleanings, implants and emergencies, by Dr. Roy.', heroSubhead_fr: 'Nettoyages, implants et urgences.', services: [{ title: 'Dentistry' }] }, null);
    assert.equal(d.heroHeadline, 'Dental Clinic in Laval, QC');
    assert.equal(d.heroHeadline_fr, 'Clinique dentaire à Laval, QC');
    assert.equal(d.heroSubhead, 'Cleanings, implants and emergencies, by Dr. Roy.');
});
