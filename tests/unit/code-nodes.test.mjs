// Unit tests of the Code nodes, taken straight from the exported workflows and run without n8n.
// Other nodes are replaced by canned outputs, e.g. a HubSpot search response.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Runs the code of one Code node. `nodes` maps a node name to its fake output json;
// a node missing from the map counts as not executed.
const run = (workflow, node, nodes, input = {}) => {
  const file = new URL(`../../workflows/${workflow}.json`, import.meta.url);
  const { jsCode } = JSON.parse(readFileSync(file)).nodes.find((n) => n.name === node).parameters;
  const $ = (name) => ({ isExecuted: name in nodes, first: () => ({ json: nodes[name] }) });
  const $input = { first: () => ({ json: input }) };
  return new Function('$', '$input', jsCode)($, $input)[0].json;
};

const daysAgo = (days) => new Date(Date.now() - days * 86400000).toISOString();

const duplicateCheck = ({ contacts = [], deals, order_id }) => run('duplicate-check', 'Result', {
  'When Executed by Another Workflow': { email: 'max@example.com', phone: '+49151000', duplicate_days: 30, order_id },
  'Find contact': { total: contacts.length, results: contacts },
  ...(deals && { 'Find latest deal': { results: deals } }),
});
const contact = (id, email) => ({ id, properties: { email } });
const deal = (id, days, order_number = '1') => ({ id, properties: { createdate: daysAgo(days), order_number } });

// name -> [canned HubSpot responses, expected duplicate kind: 0 none, 1 good, 2 bad]
const duplicates = {
  'no contact': [{}, 0],
  'contact without deals': [{ contacts: [contact('1', 'max@example.com')], deals: [] }, 0],
  'deal older than the threshold': [{ contacts: [contact('1', 'max@example.com')], deals: [deal('9', 31)] }, 1],
  'deal younger than the threshold': [{ contacts: [contact('1', 'max@example.com')], deals: [deal('9', 29)] }, 2],
};

for (const [name, [responses, expected]] of Object.entries(duplicates)) {
  test(`duplicate check: ${name}`, () => {
    const result = duplicateCheck(responses);
    assert.equal(result.duplicate, expected);
    assert.equal(result.is_bad_duplicate, expected === 2);
    assert.equal(result.is_good_duplicate, expected === 1);
  });
}

test('duplicate check: prefers the contact that owns the order email', () => {
  const result = duplicateCheck({ contacts: [contact('1', 'other@example.com'), contact('2', 'Max@Example.com')], deals: [] });
  assert.equal(result.contact_id, '2');
});

test('duplicate check: falls back to a phone-only match', () => {
  const result = duplicateCheck({ contacts: [contact('1', 'other@example.com')], deals: [] });
  assert.equal(result.contact_id, '1');
});

test('duplicate check: a retry recognizes the deal of its own order', () => {
  const result = duplicateCheck({ order_id: '1000050', contacts: [contact('1', 'max@example.com')], deals: [deal('9', 0, '1000050')] });
  assert.equal(result.own_deal_id, '9');
  assert.equal(result.duplicate, 0);
  assert.equal(result.last_deal_id, null);
});

test('duplicate check: the own deal does not hide a previous one', () => {
  const result = duplicateCheck({ order_id: '1000050', contacts: [contact('1', 'max@example.com')], deals: [deal('9', 0, '1000050'), deal('8', 40)] });
  assert.equal(result.own_deal_id, '9');
  assert.equal(result.duplicate, 1);
  assert.equal(result.last_deal_id, '8');
});

test('duplicate check: without an order id every deal counts', () => {
  const result = duplicateCheck({ contacts: [contact('1', 'max@example.com')], deals: [deal('9', 0, '1000050')] });
  assert.equal(result.own_deal_id, null);
  assert.equal(result.duplicate, 2);
});

const payload = JSON.parse(readFileSync(new URL('../../test-payloads/valid-new.json', import.meta.url)));
const validate = (body, row = { site_id: 1, product_id: 1, required_fields: ['birth_place', 'id_number', 'id_valid_until'] }) =>
  run('order-intake', 'Validate', { Webhook: { body, headers: { 'x-real-ip': '198.51.100.1', 'user-agent': 'header-agent' } } }, row);

test('validate: normalizes a valid order', () => {
  const { valid, order } = validate({ ...payload, email: ' Max@Example.COM ', phone: '+49 (151) 000-0000' });
  assert.equal(valid, true);
  assert.equal(order.email, 'max@example.com');
  assert.equal(order.phone, '+491510000000');
  assert.equal(order.payload.iban, 'DE00000000000000000000');
  assert.equal(order.payload.birth_date, '1990-01-01');
  assert.equal(order.source, 'facebook');
  assert.equal(order.blocked, false);
  assert.equal(order.meta.ip, '203.0.113.7'); // the explicit field wins over the header
  assert.equal('token' in order.payload, false);
});

test('validate: falls back to request headers and direct source', () => {
  const { order } = validate({ ...payload, client_ip: '', user_agent: '', fbc: '', original_url: 'https://landing.example/' });
  assert.equal(order.meta.ip, '198.51.100.1');
  assert.equal(order.meta.user_agent, 'header-agent');
  assert.equal(order.source, 'direct');
});

test('validate: blocks an underage customer without an error', () => {
  const year = new Date().getUTCFullYear() - 17;
  const { valid, order } = validate({ ...payload, birth_date: `01.01.${year}` });
  assert.equal(valid, true);
  assert.equal(order.blocked, true);
});

test('validate: reports every broken field at once', () => {
  const { valid, errors } = validate({ ...payload, email: 'nope', iban: 'XX', birth_date: '31.02.1990', phone: '0151 000 0000', special_terms: 'x' });
  assert.equal(valid, false);
  assert.deepEqual(Object.keys(errors).sort(), ['birth_date', 'email', 'iban', 'phone', 'special_terms']);
});

const hubspotData = (order, check = {}, spam) => run('step-hubspot', 'HubSpot data', {
  Start: {
    order: { id: '1000001', email: 'max@example.com', phone: '+49151000', price: '9.99', product_name: 'Mobile 10 GB',
      hubspot_pipeline: 'default', hubspot_stage: 'new', hubspot_duplicate_stage: 'dup', hubspot_spam_stage: 'review', meta: { ip: '203.0.113.7' }, ...order },
    check: { contact_id: null, is_good_duplicate: false, last_deal_id: null, ...check },
    spam,
  },
});
const form = { first_name: 'Max', last_name: 'Mustermann', street: 'Musterstr.', house_number: '1', postal_code: '10115',
  city: 'Berlin', birth_date: '1990-01-01', iban: 'DE00', original_url: 'https://landing.example/order?x=1' };

test('hubspot data: keeps only identity on the contact', () => {
  const { contact } = hubspotData({ payload: { ...form, birth_place: 'Berlin' } });
  assert.deepEqual(contact, {
    firstname: 'Max', lastname: 'Mustermann', phone: '+49151000', date_of_birth: '1990-01-01', birth_place: 'Berlin',
  });
});

test('hubspot data: puts the order snapshot on the deal', () => {
  const { deal } = hubspotData({ payload: { ...form, id_number: 'L01', id_valid_until: '01.01.2030' } });
  assert.equal(deal.dealname, 'Max Mustermann');
  assert.equal(deal.dealstage, 'new');
  assert.equal(deal.source_domain, 'landing.example');
  assert.equal(deal.order_email, 'max@example.com');
  assert.equal(deal.order_phone, '+49151000');
  assert.equal(deal.address, 'Musterstr. 1');
  assert.equal(deal.postal_code, '10115');
  assert.equal(deal.city, 'Berlin');
  assert.equal(deal.iban, 'DE00');
  assert.equal(deal.id_number, 'L01');
  assert.equal(deal.id_valid_until, '2030-01-01');
});

test('hubspot data: sends a good duplicate to the duplicate stage', () => {
  const { deal } = hubspotData({ payload: form }, { is_good_duplicate: true, last_deal_id: '77' });
  assert.equal(deal.dealstage, 'dup');
  assert.equal(deal.description, 'Previous deal: 77');
  assert.equal(deal.id_valid_until, undefined); // product without id document fields
});

const failedSteps = (outputs) => run('order-processing', 'Failed steps', outputs).failed;

test('failed steps: empty when every step returned its result', () => {
  assert.deepEqual(failedSteps({ 'Order email': { step: 'email_order_received' }, 'Meta event': { step: 'meta_purchase' } }), []);
});

test('failed steps: names each failed step with its error', () => {
  assert.deepEqual(
    failedSteps({ 'Order email': { step: 'email_order_received' }, 'Meta event': { error: 'Bad request' } }),
    ['Meta event: Bad request'],
  );
});

test('failed steps: lists every step the orchestrator calls', () => {
  const workflow = JSON.parse(readFileSync(new URL('../../workflows/order-processing.json', import.meta.url)));
  const called = workflow.nodes
    // Independent steps only: the spam check also tolerates errors, but its failure must not fail the order.
    .filter((n) => n.onError === 'continueRegularOutput' && n.parameters.workflowId?.cachedResultName?.startsWith('Step:'))
    .map((n) => n.name);
  const listed = workflow.nodes.find((n) => n.name === 'Failed steps').parameters.jsCode.match(/steps = (\[.*?\])/)[1];
  assert.deepEqual(JSON.parse(listed.replaceAll("'", '"')).sort(), called.sort());
});

const flagged = { verdict: 'spam', confidence: 0.92, threshold: 0.8, flagged: true };
const unflagged = { verdict: 'spam', confidence: 0.45, threshold: 0.8, flagged: false };

// name -> [spam check result, order overrides, expected stage]
const spamStages = {
  'flagged order goes to the review stage': [flagged, {}, 'review'],
  'spam verdict below the threshold stays in the normal stage': [unflagged, {}, 'new'],
  'suspicious verdict stays in the normal stage': [{ verdict: 'suspicious', confidence: 0.6 }, {}, 'new'],
  'ok verdict stays in the normal stage': [{ verdict: 'ok', confidence: 0.9 }, {}, 'new'],
  'disabled check stays in the normal stage': [{ checked: false }, {}, 'new'],
  'failed check stays in the normal stage': [{ error: 'Overloaded' }, {}, 'new'],
  'flagged order without a configured stage stays in the normal stage': [flagged, { hubspot_spam_stage: null }, 'new'],
};

for (const [name, [spam, order, stage]] of Object.entries(spamStages)) {
  test(`hubspot data: ${name}`, () => {
    assert.equal(hubspotData({ payload: form, ...order }, {}, spam).deal.dealstage, stage);
  });
}

test('hubspot data: a spam verdict below the threshold on a good duplicate goes to the duplicate stage', () => {
  assert.equal(hubspotData({ payload: form }, { is_good_duplicate: true }, unflagged).deal.dealstage, 'dup');
});

test('hubspot data: a flagged order wins over the duplicate stage and is noted on the deal', () => {
  const { deal } = hubspotData({ payload: form }, { is_good_duplicate: true, last_deal_id: '77' }, flagged);
  assert.equal(deal.dealstage, 'review');
  assert.equal(deal.description, 'Previous deal: 77\nSpam check: spam (confidence 0.92, flagged at threshold 0.8)');
});

test('hubspot data: a spam verdict below the threshold is noted with the threshold', () => {
  const { deal } = hubspotData({ payload: form }, {}, unflagged);
  assert.equal(deal.description, 'Previous deal: none\nSpam check: spam (confidence 0.45, below threshold 0.8)');
});

test('hubspot data: a failed spam check is noted as unavailable and keeps the normal stage', () => {
  // A sub-workflow that fails under continueRegularOutput hands over an item with only the error.
  const { deal } = hubspotData({ payload: form }, {}, { error: 'The service is receiving too many requests from you' });
  assert.equal(deal.dealstage, 'new');
  assert.equal(deal.description, 'Previous deal: none\nSpam check: unavailable');
});

test('hubspot data: a switched-off spam check leaves no note', () => {
  const { deal } = hubspotData({ payload: form }, {}, { checked: false });
  assert.equal(deal.description, 'Previous deal: none');
});

test('hubspot data: an ok verdict is noted without the threshold', () => {
  const { deal } = hubspotData({ payload: form }, {}, { verdict: 'ok', confidence: 0.93, threshold: null, flagged: false });
  assert.equal(deal.description, 'Previous deal: none\nSpam check: ok (confidence 0.93)');
});

const spamVerdict = (choice, confidence, settings = {}) => run('spam-check', 'Verdict', {
  Start: { order: { providers: { typesafe: { id: 4, settings } } } },
  Classify: { answers: { verdict: { type: 'choice', choice, confidence, probabilities: {} } } },
});

// name -> [choice, confidence, typesafe settings, expected threshold, expected flagged]
const spamFlags = {
  'spam above the threshold is flagged': ['spam', 0.92, {}, 0.8, true],
  'spam exactly at the threshold is flagged': ['spam', 0.8, {}, 0.8, true],
  'spam below the threshold is not flagged': ['spam', 0.45, {}, 0.8, false],
  'ok is never flagged and gets no threshold': ['ok', 0.99, {}, null, false],
  'suspicious is never flagged and gets no threshold': ['suspicious', 0.99, {}, null, false],
  'a configured threshold is used': ['spam', 0.65, { spam_threshold: 0.6 }, 0.6, true],
  'a text threshold falls back to the default': ['spam', 0.65, { spam_threshold: 'high' }, 0.8, false],
  'a numeric string threshold falls back to the default': ['spam', 0.75, { spam_threshold: '0.7' }, 0.8, false],
  'a negative threshold falls back to the default': ['spam', 0.65, { spam_threshold: -0.1 }, 0.8, false],
  'a threshold above 1 falls back to the default': ['spam', 0.99, { spam_threshold: 1.5 }, 0.8, true],
  'a null threshold falls back to the default': ['spam', 0.65, { spam_threshold: null }, 0.8, false],
  'spam without a numeric confidence is flagged': ['spam', undefined, {}, 0.8, true],
};

for (const [name, [choice, confidence, settings, threshold, flagged]] of Object.entries(spamFlags)) {
  test(`spam check: ${name}`, () => {
    assert.deepEqual(spamVerdict(choice, confidence, settings), { verdict: choice, confidence, threshold, flagged });
  });
}
