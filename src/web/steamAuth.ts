import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import { db } from '../db';
import { grantRole, removeRole, sendMessage } from '..';

const app = express();
const BASE_URL = process.env.BASE_URL!;

const pendingAuth = new Map<string, { discordId: string; expiresAt: number; }>();

export function createSteamAuthUrl(discordId: string, guildId: string, trading: boolean): string {
    const state = crypto.randomBytes(16).toString('hex');
    pendingAuth.set(state, { discordId, expiresAt: Date.now() + 10 * 60 * 1000 });
    return `${BASE_URL}/auth/steam?state=${state}&guildId=${guildId}&t=${trading ? 1 : 0}`;
}

app.get('/auth/steam', (req, res) => {
    const state = String(req.query.state ?? '');
    const guildId = String(req.query.guildId ?? '');
    const trading = String(req.query.t ?? '');
    if (!pendingAuth.has(state)) {
        return res.status(400).send('Invalid or expired link. Click the button in Discord again.');
    }

    const params = new URLSearchParams({
        'openid.ns': 'http://specs.openid.net/auth/2.0',
        'openid.mode': 'checkid_setup',
        'openid.return_to': `${BASE_URL}/auth/steam/callback?state=${state}&guildId=${guildId}&t=${trading}`,
        'openid.realm': BASE_URL,
        'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
        'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
    });

    res.redirect(`https://steamcommunity.com/openid/login?${params}`);
});

app.get('/auth/steam/callback', async (req, res) => {
    const state = String(req.query.state ?? '');
    const guildId = String(req.query.guildId ?? '');
    const trading = String(req.query.t ?? '');
    const session = pendingAuth.get(state);
    pendingAuth.delete(state);

    if (!session || Date.now() > session.expiresAt) {
        return res.status(400).send('Link expired. Please try again in Discord.');
    }

    const verifyParams = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query)) {
        if (key.startsWith('openid.') && typeof value === 'string') {
            verifyParams.set(key, value);
        }
    }
    verifyParams.set('openid.mode', 'check_authentication');

    const verifyRes = await fetch('https://steamcommunity.com/openid/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: verifyParams,
    });

    const verifyText = await verifyRes.text();
    if (!verifyText.includes('is_valid:true')) {
        return res.status(401).send('Steam authentication failed. :(')
    }

    const claimedId = String(req.query['openid.claimed_id'] ?? '');
    const match = claimedId.match(/^https:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/);
    if (!match) {
        return res.status(400).send('Could not read Steam ID. :(')
    }

    const steamId = match[1];

    try {
        db.prepare(
            'INSERT OR REPLACE INTO linked_accounts (discord_id, steam_id, linked_at) VALUES (?, ?, ?)'
        ).run(session.discordId, steamId, Date.now());

        grantRole(session.discordId, guildId, String(process.env.VERIFIED_ROLE_ID));
        removeRole(session.discordId, guildId, String(process.env.UNVERIFIED_ROLE_ID));
        if (trading === "1") {
            grantRole(session.discordId, guildId, String(process.env.VERIFIED_TRADING_ROLE_ID));
            removeRole(session.discordId, guildId, String(process.env.UNVERIFIED_TRADING_ROLE_ID));
        }

        sendMessage(session.discordId, `Your Steam account has successfully been linked!`);

        res.send('Steam account linked! You can now close this tab.');
    } catch {
        res.status(409).send('This Steam account is already linked to another Discord user.')
    }
});

export function startAuthServer() {
    const port = process.env.PORT || 3000;
    app.listen(port, () => console.log(`Auth server listening on port ${port}`))
}