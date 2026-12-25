'use strict';

const { test, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const Module = require('node:module');
const { CompactEncrypt } = require('jose');
const { SecretClient } = require('@azure/keyvault-secrets');

const providers = require('../src/functions/providers');
const jwe = require('../src/functions/jwe');
const { OtpDelivery } = require('../src/functions/delivery');
const { CredentialTokenService, credentialTokenService } = require('../src/functions/credentials');

const build = providers.selectProvider('sinch-build');
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ENDPOINT = build.regionMarkerEndpoint;
const PROJECT_ID = 'f72c669e-0000-4000-8000-000000000001';
const APP_ID = '01HBZAPP000000000000000001';
const US_URL = `https://us.conversation.api.sinch.com/v1/projects/${PROJECT_ID}/messages:send`;
const KEY_ID = 'PRIVATE-BUILD-KEY-ID';
const KEY_SECRET = 'PRIVATE-BUILD-KEY-SECRET';

let handler;
const originalLoad = Module._load;
const registration = mock.method(Module, '_load', function (name, ...args) {
    if (name === './providers') return { selectProvider: (...a) => providers.selectProvider(...a) };
    if (name === './jwe') return { decryptDeliveryContext: (...a) => jwe.decryptDeliveryContext(...a) };
    if (name === '@azure/functions') {
        return { app: { hook: { appTerminate() {} }, http: (_n, options) => { handler = options.handler; } } };
    }
    return originalLoad.call(this, name, ...args);
});
try {
    delete require.cache[require.resolve('../src/functions/SendOtp')];
    require('../src/functions/SendOtp');
} finally {
    registration.mock.restore();
    delete require.cache[require.resolve('../src/functions/SendOtp')];
}

const envKeys = [
    'SINCH_BUILD_REGION', 'SINCH_BUILD_PROJECT_ID', 'SINCH_BUILD_APP_ID',
    'EPP_PROVIDER_NAME', 'EPP_PROVIDER_SMS_ENDPOINT', 'EPP_PROVIDER_VOICE_ENDPOINT',
    'EPP_PROVIDER_AUTH_MODE', 'EPP_PROVIDER_TIMEOUT_MS', 'EPP_DECRYPTION_KEY_PEM', 'KEY_VAULT_URL',
];
const baseDelivery = {
    nonce: 'PRIVATE-NONCE',
    phoneNumber: '+15551234567',
    message: 'PRIVATE-MESSAGE use 007391 to sign in.',
    otp: '007391',
    locale: 'en-US',
};
const acceptedBody = {
    accepted_time: '2026-12-22T04:00:00.000Z',
    message_id: '01HBZMSG000000000000000001',
};

let savedEnv;
let service;
let fetchMock;
let getSecret;
let records;

const reply = (status, body, text) => async () => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => text ?? JSON.stringify(body),
});

beforeEach(() => {
    savedEnv = Object.fromEntries(envKeys.map((key) => [key, process.env[key]]));
    Object.assign(process.env, {
        EPP_DECRYPTION_KEY_PEM: privateKey.export({ type: 'pkcs8', format: 'pem' }),
        KEY_VAULT_URL: 'https://unit-test.vault.azure.net',
        EPP_PROVIDER_NAME: 'sinch-build',
        EPP_PROVIDER_AUTH_MODE: 'apiKey',
        EPP_PROVIDER_SMS_ENDPOINT: ENDPOINT,
        EPP_PROVIDER_VOICE_ENDPOINT: ENDPOINT,
        EPP_PROVIDER_TIMEOUT_MS: '2000',
        SINCH_BUILD_REGION: 'us',
        SINCH_BUILD_PROJECT_ID: PROJECT_ID,
        SINCH_BUILD_APP_ID: APP_ID,
    });
    service = new CredentialTokenService();
    mock.method(credentialTokenService, 'getCredentials', (...args) => service.getCredentials(...args));
    getSecret = mock.method(SecretClient.prototype, 'getSecret', async (name) => ({
        value: name === 'sinch-build-key-id' ? KEY_ID : KEY_SECRET,
    }));
    fetchMock = mock.method(global, 'fetch', reply(200, acceptedBody));
});

afterEach(() => {
    service.close();
    mock.restoreAll();
    for (const [key, value] of Object.entries(savedEnv)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
});

async function envelope(overrides = {}, delivery = baseDelivery) {
    const encryptedDeliveryContext = await new CompactEncrypt(Buffer.from(JSON.stringify(delivery)))
        .setProtectedHeader({ alg: 'RSA-OAEP-256', enc: 'A256GCM', kid: 'PRIVATE-KID' })
        .encrypt(publicKey);
    return {
        type: 'microsoft.mfa.otpDeliver.v1', channel: 1, mode: 1, ttlSeconds: 60,
        correlationId: 'correlation-id', encryptedDeliveryContext, ...overrides,
    };
}

async function invoke(body) {
    records = [];
    const capture = (value) => records.push(JSON.parse(value));
    const result = await handler({
        headers: { get: () => null },
        text: async () => JSON.stringify(body),
    }, { invocationId: 'invocation-id', log: capture, warn: capture, error: capture });

    const logs = JSON.stringify(records);
    const credentialB64 = Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
    assert.doesNotMatch(logs, /PRIVATE|007391|15551234567/);
    assert.ok(!logs.includes(credentialB64));
    const response = JSON.stringify(result);
    assert.doesNotMatch(response, /PRIVATE-(?!NONCE)|007391|15551234567/);
    assert.ok(!response.includes(credentialB64));
    if (result.status !== 200) assert.equal(result.jsonBody.nonce, undefined);
    return result;
}

function sent() {
    assert.equal(fetchMock.mock.callCount(), 1);
    const [url, init] = fetchMock.mock.calls[0].arguments;
    return { url, init, body: JSON.parse(init.body) };
}

test('selection: sinch-build is registered, uses apiKey and the two Key Vault secret names', () => {
    assert.equal(build.name, 'sinch-build');
    assert.equal(build.authenticationMode, 'apiKey');
    assert.deepEqual({ ...build.credentialSpec }, {
        mode: 'apiKey',
        identityKeyVaultSecretName: 'sinch-build-key-id',
        keyVaultSecretName: 'sinch-build-key-secret',
    });
    assert.equal(providers.selectProvider(' Sinch-Build '), build);
});

test('sms: sends unchanged OTP (leading zeros kept), app_id, correlationId, Basic auth, and app default sender', async () => {
    const result = await invoke(await envelope({ channel: 'sms' }));
    assert.equal(result.status, 200);
    assert.deepEqual(result.jsonBody, {
        nonce: 'PRIVATE-NONCE', correlationId: 'correlation-id', providerStatus: 'accepted',
    });
    const { url, init, body } = sent();
    assert.equal(url, US_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual');
    assert.equal(init.headers.Authorization,
        `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`);
    assert.equal(init.headers['X-Interface-Platform'], 'microsoft-byot');
    assert.equal(init.headers['X-Interface-Via'], 'microsoft-byot');
    assert.equal(init.headers['X-Interface-Trace-Id'], 'correlation-id');
    assert.deepEqual(getSecret.mock.calls.map((c) => c.arguments[0]).sort(),
        ['sinch-build-key-id', 'sinch-build-key-secret']);
    assert.deepEqual(body, {
        app_id: APP_ID,
        recipient: {
            identified_by: {
                channel_identities: [{ channel: 'SMS', identity: '+15551234567' }],
            },
        },
        message: { text_message: { text: baseDelivery.message } },
        channel_priority_order: ['SMS'],
        processing_strategy: 'DISPATCH_ONLY',
        message_metadata: JSON.stringify({ source: 'microsoft-byot', correlation_id: 'correlation-id' }),
    });
    assert.equal('channel_properties' in body, false, 'must use app default SMS sender (no global sender override)');
    assert.equal(records.find((r) => r.eventName === 'provider_response_processed')?.providerMessageId, acceptedBody.message_id);
});

test('voice: rejected with HTTP 502 and zero outbound HTTP calls (SMS-only)', async () => {
    const result = await invoke(await envelope({ channel: 'voice' }));
    assert.equal(result.status, 502);
    assert.equal(result.jsonBody.error, 'provider_delivery_failed');
    assert.equal(fetchMock.mock.callCount(), 0);
});

test('evaluation returns without reading credentials or calling Sinch Build', async () => {
    const result = await invoke(await envelope({ mode: 2 }));
    assert.equal(result.status, 200);
    assert.equal(result.jsonBody.providerStatus, 'accepted');
    assert.equal(getSecret.mock.callCount(), 0);
    assert.equal(fetchMock.mock.callCount(), 0);
});

for (const [region, host] of [
    ['us', 'us.conversation.api.sinch.com'],
    ['eu', 'eu.conversation.api.sinch.com'],
    ['br', 'br.conversation.api.sinch.com'],
]) {
    test(`region ${region} routes to ${host}/v1/projects/{projectId}/messages:send`, async () => {
        process.env.SINCH_BUILD_REGION = region;
        assert.equal((await invoke(await envelope())).status, 200);
        assert.equal(sent().url, `https://${host}/v1/projects/${PROJECT_ID}/messages:send`);
    });
}

for (const [name, region] of [
    ['missing', undefined], ['empty', ''], ['au (Engage-only)', 'au'], ['uppercase', 'US'],
    ['padded', ' us'], ['prototype', '__proto__'], ['evil host', 'evil.example'],
]) {
    test(`${name} region fails closed (502) with zero outbound HTTP calls`, async () => {
        if (region === undefined) delete process.env.SINCH_BUILD_REGION;
        else process.env.SINCH_BUILD_REGION = region;
        assert.equal((await invoke(await envelope())).status, 502);
        assert.equal(fetchMock.mock.callCount(), 0);
    });
}

for (const [envVar, badValues] of [
    ['SINCH_BUILD_PROJECT_ID', [undefined, '', '../other', 'a/b', 'id?x=1', ' id']],
    ['SINCH_BUILD_APP_ID', [undefined, '', '../other', 'a/b', 'id#frag', ' id']],
]) {
    for (const bad of badValues) {
        test(`invalid ${envVar} (${JSON.stringify(bad)}) fails closed (502) with zero outbound calls`, async () => {
            if (bad === undefined) delete process.env[envVar];
            else process.env[envVar] = bad;
            assert.equal((await invoke(await envelope())).status, 502);
            assert.equal(fetchMock.mock.callCount(), 0);
        });
    }
}

for (const [name, status, body] of [
    ['missing message_id', 200, { accepted_time: '2026-12-22T04:00:00Z' }],
    ['empty message_id', 200, { message_id: '  ', accepted_time: '2026-12-22T04:00:00Z' }],
    ['missing accepted_time', 200, { message_id: '01HBZ1' }],
    ['empty accepted_time', 200, { message_id: '01HBZ1', accepted_time: '' }],
    ['empty object', 200, {}],
    ['array root', 200, [acceptedBody]],
    ['null root', 200, null],
]) {
    test(`incomplete 200 body (${name}) maps to 502`, async () => {
        fetchMock.mock.mockImplementation(reply(status, body));
        assert.equal((await invoke(await envelope())).status, 502);
    });
}

test('malformed JSON on 200 maps to 502', async () => {
    fetchMock.mock.mockImplementation(reply(200, null, '<html>PRIVATE</html>'));
    assert.equal((await invoke(await envelope())).status, 502);
});

for (const [http, expected] of [
    [400, 400], [401, 400], [403, 400], [404, 400], [422, 400], [429, 429],
    [500, 502], [502, 502], [503, 502],
]) {
    test(`provider HTTP ${http} maps to ${expected} and never returns 422 Block`, async () => {
        fetchMock.mock.mockImplementation(reply(http, { error: { code: http, message: 'PRIVATE detail' } }));
        const result = await invoke(await envelope());
        assert.notEqual(result.status, 422);
        assert.equal(result.status, expected);
        assert.equal(result.jsonBody.error, 'provider_delivery_failed');
    });
}

test('network error maps to 502 and timeout maps to 504', async () => {
    fetchMock.mock.mockImplementation(async () => { throw new Error('ECONNRESET PRIVATE'); });
    assert.equal((await invoke(await envelope())).status, 502);

    process.env.EPP_PROVIDER_TIMEOUT_MS = '20';
    fetchMock.mock.mockImplementation((_url, init) => new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    assert.equal((await invoke(await envelope())).status, 504);
});

for (const [name, impl] of [
    ['Key Vault error', async () => { throw new Error('PRIVATE vault error'); }],
    ['empty secret', async () => ({ value: '   ' })],
    ['disabled secret', async () => ({ value: 'x', properties: { enabled: false } })],
    ['expired secret', async () => ({ value: 'x', properties: { expiresOn: new Date(Date.now() - 1000) } })],
]) {
    test(`${name} fails closed with 502 and zero outbound calls`, async () => {
        getSecret.mock.mockImplementation(impl);
        assert.equal((await invoke(await envelope())).status, 502);
        assert.equal(fetchMock.mock.callCount(), 0);
    });
}

test('request build trims pasted secrets and rejects unusable inputs', () => {
    const req = build.createRequest({
        channel: 'sms',
        endpoint: ENDPOINT,
        delivery: new OtpDelivery({
            phoneNumber: '+15551234567', message: 'code 000123', otp: '000123', channel: 'sms',
            messageId: 'm1', correlationId: 'c1',
        }),
        credential: { mode: 'apiKey', identity: ` ${KEY_ID}\n`, secret: `${KEY_SECRET} \r\n` },
        env: { SINCH_BUILD_REGION: 'eu', SINCH_BUILD_PROJECT_ID: PROJECT_ID, SINCH_BUILD_APP_ID: APP_ID },
    });
    assert.equal(req.headers.Authorization, `Basic ${Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64')}`);
    assert.equal(req.url, `https://eu.conversation.api.sinch.com/v1/projects/${PROJECT_ID}/messages:send`);
});

test('host allow-list is strictly us, eu, and br Conversation API hosts', () => {
    assert.deepEqual({ ...build.regionHosts }, {
        us: 'us.conversation.api.sinch.com',
        eu: 'eu.conversation.api.sinch.com',
        br: 'br.conversation.api.sinch.com',
    });
    assert.ok(Object.isFrozen(build.regionHosts));
});
