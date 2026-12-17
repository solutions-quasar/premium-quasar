const test = require('node:test');
const assert = require('node:assert/strict');

const { classifyCarrier, formatE164, markPhoneUndeliverable } = require('./phone-validator-service');
const smsSeq = require('./sms-sequence-service');
const twilioSvc = require('./twilio-service');

test('classifyCarrier detects Canadian mobile carriers accurately', () => {
    assert.equal(classifyCarrier({ type: 'mobile', name: 'Bell Mobility' }), 'mobile');
    assert.equal(classifyCarrier({ type: 'wireless', name: 'Rogers Communications' }), 'mobile');
    assert.equal(classifyCarrier({ type: '', name: 'Fido Solutions (Rogers Wireless)' }), 'mobile');
    assert.equal(classifyCarrier({ type: '', name: 'Telus Mobility' }), 'mobile');
    assert.equal(classifyCarrier({ type: '', name: 'Fizz' }), 'mobile');
    assert.equal(classifyCarrier({ type: '', name: 'Koodo Mobile' }), 'mobile');
});

test('classifyCarrier detects Canadian landlines, wirelines, VoIP and toll-free', () => {
    assert.equal(classifyCarrier({ type: 'landline', name: 'Unknown' }), 'landline');
    assert.equal(classifyCarrier({ type: 'wireline', name: 'Bell Canada' }), 'landline');
    assert.equal(classifyCarrier({ type: 'fixed line', name: 'Bell & Virgin' }), 'landline');
    assert.equal(classifyCarrier({ type: '', name: 'Telus Communications' }), 'landline');
    assert.equal(classifyCarrier({ type: '', name: 'Rogers Communications' }), 'landline');
    assert.equal(classifyCarrier({ type: '', name: 'Shaw Telecom' }), 'landline');
    assert.equal(classifyCarrier({ type: '', name: 'FibreNoire' }), 'landline');
    assert.equal(classifyCarrier({ type: 'fixedVoip', name: 'Comwave' }), 'voip');
    assert.equal(classifyCarrier({ type: 'nonFixedVoip', name: 'RingCentral' }), 'voip');
    assert.equal(classifyCarrier({ type: '', name: 'Iristel Inc.' }), 'voip');
    assert.equal(classifyCarrier({ type: 'tollFree', name: 'Toll Free' }), 'toll_free');
    assert.equal(classifyCarrier({ type: '', name: '' }), 'unknown');
});

test('formatE164 normalizes North American numbers', () => {
    assert.equal(formatE164('(819) 300-2831'), '+18193002831');
    assert.equal(formatE164('1-514-555-1234'), '+15145551234');
    assert.equal(formatE164('+14509561234'), '+14509561234');
});

test('deliverability handlers and opt-out helpers are exported', () => {
    assert.equal(typeof markPhoneUndeliverable, 'function');
    assert.equal(typeof smsSeq.handleSmsDeliveryFailure, 'function');
    assert.equal(typeof twilioSvc.registerSmsOptOut, 'function');
    assert.equal(typeof twilioSvc.isPhoneOptedOut, 'function');
    assert.equal(twilioSvc._isOptOutKeyword('STOP'), true);
    assert.equal(twilioSvc._isOptOutKeyword('ARRET'), true);
});
