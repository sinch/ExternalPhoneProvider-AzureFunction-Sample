'use strict';

const infobip = require('./infobip');
const sinchBuild = require('./sinch-build');
const sinchEngage = require('./sinch-engage');
const soprano = require('./soprano');
const telesign = require('./telesign');

function selectProvider(name) {
    switch (String(name || '').trim().toLowerCase()) {
        case 'infobip': return infobip;
        case 'sinch-build': return sinchBuild;
        case 'sinch-engage': return sinchEngage;
        case 'soprano': return soprano;
        case 'telesign': return telesign;
        default: return null;
    }
}

module.exports = { selectProvider, infobip, sinchBuild, sinchEngage, soprano, telesign };
