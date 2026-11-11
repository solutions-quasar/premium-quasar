/**
 * Grants or removes Quasar team access (custom claim staff: true) on Firebase Auth accounts.
 * Only accounts with this claim can open the ERP, call staff APIs and read/write Firestore/Storage.
 *
 *   node scripts/set-staff.js list                  accounts and their access
 *   node scripts/set-staff.js grant <email|uid>...   give team access
 *   node scripts/set-staff.js revoke <email|uid>...  remove team access (also signs the account out)
 *   node scripts/set-staff.js grant-all-non-clients  every password account that is not a portal client
 *
 * Run from erp/backend (uses the same credentials as the server). The user picks up the
 * change at the next token refresh (the ERP forces one on load).
 */
require('dotenv').config();
require('../firebase-admin');
const admin = require('firebase-admin');

const find = (ref) => (ref.includes('@') ? admin.auth().getUserByEmail(ref) : admin.auth().getUser(ref));
const label = (u) => `${u.email || '(no email)'}  uid=${u.uid}  provider=${u.providerData.map(p => p.providerId).join(',') || 'anonymous'}`;
const access = (u) => (u.customClaims?.staff ? 'TEAM' : u.customClaims?.role === 'client' ? `client (${u.customClaims.projectId})` : 'none');

async function setStaff(user, on) {
    const claims = { ...(user.customClaims || {}) };
    if (on) {
        if (claims.role === 'client') throw new Error(`${user.email} is a portal client account; refusing to make it team.`);
        claims.staff = true;
    } else {
        delete claims.staff;
    }
    await admin.auth().setCustomUserClaims(user.uid, claims);
    if (!on) await admin.auth().revokeRefreshTokens(user.uid);
    console.log(`${on ? 'granted' : 'revoked'}: ${label(user)}`);
}

(async () => {
    const [cmd, ...refs] = process.argv.slice(2);
    if (cmd === 'list') {
        const { users } = await admin.auth().listUsers(1000);
        users.forEach(u => console.log(`${access(u).padEnd(28)} ${label(u)}`));
    } else if (cmd === 'grant' || cmd === 'revoke') {
        if (!refs.length) throw new Error('Give at least one email or uid.');
        for (const r of refs) await setStaff(await find(r), cmd === 'grant');
    } else if (cmd === 'grant-all-non-clients') {
        const { users } = await admin.auth().listUsers(1000);
        for (const u of users) {
            const isPassword = u.providerData.some(p => p.providerId === 'password');
            if (isPassword && u.customClaims?.role !== 'client' && !u.customClaims?.staff) await setStaff(u, true);
        }
    } else {
        console.log('Usage: node scripts/set-staff.js list | grant <email|uid>... | revoke <email|uid>... | grant-all-non-clients');
    }
    process.exit(0);
})().catch(e => { console.error(e.message); process.exit(1); });
