'use strict';

const {
    buildAttributionHeaders,
    buildOriginMetadata,
    buildBasicAuthHeader,
    assertSmsOnlyChannel,
    assertValidRecipient,
    assertValidMessage,
    resolveCorrelationId,
    assertSafePathIdentifier,
    resolveAllowlistedRegionUrl,
    mapSinchResponse,
} = require('./sinch');

// Sinch Build Conversation API: POST /v1/projects/{project_id}/messages:send
// Authenticated with HTTP Basic (Access Key ID : Access Key Secret).
// Uses the Conversation API app's configured default SMS sender (no fixed global sender override).
const ACCEPTED_STATUSES = new Set(['accepted']);
const MAX_CONTENT_LENGTH = 5000;

const BUILD_HOSTS = Object.freeze({
    us: 'us.conversation.api.sinch.com',
    eu: 'eu.conversation.api.sinch.com',
    br: 'br.conversation.api.sinch.com',
});
const REGION_SETTING = 'SINCH_BUILD_REGION';
const PROJECT_ID_SETTING = 'SINCH_BUILD_PROJECT_ID';
const APP_ID_SETTING = 'SINCH_BUILD_APP_ID';
// Setup requires a static HTTPS URL in the profile route. This marker (never called) means
// "resolve URL from SINCH_BUILD_REGION and SINCH_BUILD_PROJECT_ID".
const REGION_MARKER_ENDPOINT = 'https://developers.sinch.com/docs/conversation/api-reference/conversation/tag/Messages';

function extractBuildMessage(json) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
        return { status: null, messageId: null };
    }
    const messageId = typeof json.message_id === 'string' && json.message_id.trim()
        ? json.message_id.trim()
        : null;
    const acceptedTime = typeof json.accepted_time === 'string' && json.accepted_time.trim()
        ? json.accepted_time.trim()
        : null;
    if (!messageId || !acceptedTime) {
        return { status: null, messageId: null };
    }
    return { status: 'accepted', messageId };
}

const provider = Object.freeze({
    name: 'sinch-build',
    authenticationMode: 'apiKey',
    regionHosts: BUILD_HOSTS,
    regionMarkerEndpoint: REGION_MARKER_ENDPOINT,
    credentialSpec: Object.freeze({
        mode: 'apiKey',
        identityKeyVaultSecretName: 'sinch-build-key-id',
        keyVaultSecretName: 'sinch-build-key-secret',
    }),

    createRequest({ channel, endpoint, delivery, credential, env }) {
        // SMS-only: rejects voice and other channels with zero outbound calls.
        assertSmsOnlyChannel(channel);
        const destinationNumber = assertValidRecipient(delivery.phoneNumber);
        const text = assertValidMessage(delivery.message, MAX_CONTENT_LENGTH);
        const authorization = buildBasicAuthHeader(credential);
        const projectId = assertSafePathIdentifier(env?.[PROJECT_ID_SETTING], 'project id');
        const appId = assertSafePathIdentifier(env?.[APP_ID_SETTING], 'app id');
        const url = resolveAllowlistedRegionUrl({
            env,
            envVar: REGION_SETTING,
            allowedHosts: BUILD_HOSTS,
            path: `/v1/projects/${projectId}/messages:send`,
            endpoint,
            allowedMarkers: [REGION_MARKER_ENDPOINT],
        });

        const payload = {
            app_id: appId,
            recipient: {
                identified_by: {
                    channel_identities: [
                        {
                            channel: 'SMS',
                            identity: destinationNumber,
                        },
                    ],
                },
            },
            message: {
                text_message: {
                    text,
                },
            },
            channel_priority_order: ['SMS'],
            // Passcodes must not create contacts or conversation history, whatever the app's own mode is.
            processing_strategy: 'DISPATCH_ONLY',
        };

        const correlationId = resolveCorrelationId(delivery);
        payload.message_metadata = JSON.stringify(buildOriginMetadata(correlationId));

        return {
            url,
            method: 'POST',
            headers: {
                Authorization: authorization,
                'Content-Type': 'application/json',
                Accept: 'application/json',
                ...buildAttributionHeaders(correlationId),
            },
            body: JSON.stringify(payload),
        };
    },

    interpretResponse(response) {
        return mapSinchResponse({
            response,
            acceptedStatuses: ACCEPTED_STATUSES,
            extractMessage: extractBuildMessage,
        });
    },
});

module.exports = provider;
