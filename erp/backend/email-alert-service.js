const { Resend } = require('resend');

const resendApiKey = process.env.RESEND_API_KEY;
const resend = resendApiKey ? new Resend(resendApiKey) : null;

const FROM_EMAIL = process.env.EMAIL_FROM && !process.env.EMAIL_FROM.includes('resend.dev')
    ? process.env.EMAIL_FROM
    : 'info@solutionsquasar.ca';

const escText = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Minimal, mobile-first layout: one column, light card, short label, title, plain text,
 * details stacked (label above value), one full-width button. Reads well in Gmail, Apple Mail
 * and Outlook, light or dark mode. `title` and detail values may contain simple HTML (already
 * escaped by callers); `snippet` is plain text (escaped here, line breaks kept).
 */
function renderAlertHtml({ title, badgeText = 'Alerte Quasar', badgeColor = '#DFAB3A', details = [], snippet = '', ctaUrl, ctaText, image = null }) {
    // Optional picture above the text (e.g. a video thumbnail), linked
    const imageHtml = image?.src && /^https:\/\//.test(image.src)
        ? `<a href="${escText(image.href || ctaUrl || '')}" target="_blank" style="display:block; margin:0 0 20px; text-align:center;"><img src="${escText(image.src)}" alt="${escText(image.alt || '')}" width="240" style="display:inline-block; width:240px; max-width:100%; height:auto; border-radius:12px; border:1px solid #e7e7ea;"></a>`
        : '';
    const text = String(snippet || '').trim().replace(/^[ \t]+/gm, '');
    const preheader = escText(text.replace(/\s+/g, ' ').slice(0, 110));
    const snippetHtml = text
        ? `<p style="margin:0 0 20px; font-size:16px; line-height:1.6; color:#3f3f46;">${escText(text).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>')}</p>`
        : '';
    const detailsHtml = details.length ? `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px; border-top:1px solid #ececec;">
            ${details.map(d => `<tr><td style="padding:12px 0; border-bottom:1px solid #ececec;">
                <div style="font-size:12px; color:#8a8a93; margin-bottom:3px;">${d.label}</div>
                <div style="font-size:15px; color:#18181b; font-weight:600; line-height:1.4; word-break:break-word;">${d.value}</div>
            </td></tr>`).join('')}
        </table>` : '';
    const button = ctaUrl ? `
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr><td align="center">
            <a href="${ctaUrl}" target="_blank" style="display:block; max-width:320px; background:#18181b; color:#ffffff; font-size:15px; font-weight:600; text-decoration:none; padding:14px 20px; border-radius:10px; text-align:center;">${ctaText}</a>
        </td></tr></table>` : '';

    return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${escText(String(title).replace(/<[^>]+>/g, ''))}</title>
</head>
<body style="margin:0; padding:0; background:#f4f4f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-text-size-adjust:100%;">
<div style="display:none; max-height:0; overflow:hidden; opacity:0;">${preheader}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#f4f4f5;"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:520px;">
        <tr><td style="padding:0 4px 14px; font-size:13px; font-weight:700; letter-spacing:.4px; color:#18181b;">
            <span style="color:#c99a2e;">✦</span> Solutions Quasar
        </td></tr>
        <tr><td style="background:#ffffff; border-radius:14px; padding:28px 24px; border:1px solid #e7e7ea;">
            <div style="font-size:12px; font-weight:600; color:#71717a; margin-bottom:10px;">
                <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${badgeColor}; margin-right:6px; vertical-align:middle;"></span>${escText(badgeText)}
            </div>
            <h1 style="margin:0 0 14px; font-size:22px; line-height:1.3; font-weight:700; color:#18181b;">${title}</h1>
            ${imageHtml}
            ${snippetHtml}
            ${detailsHtml}
            ${button}
        </td></tr>
        <tr><td style="padding:16px 4px 0; text-align:center; font-size:12px; line-height:1.5; color:#a1a1aa;">
            Solutions Quasar · <a href="https://solutionsquasar.ca" style="color:#a1a1aa; text-decoration:underline;">solutionsquasar.ca</a>
        </td></tr>
    </table>
</td></tr></table>
</body>
</html>`;
}

/**
 * Sends a notification email (team alerts and client notifications share this layout).
 */
async function sendAdminAlertEmail({ to, cc = [], subject, title, badgeText = 'Alerte Quasar', badgeColor = '#DFAB3A', details = [], snippet = '', ctaUrl = 'https://solutionsquasar.ca/erp/#sms', ctaText = "Ouvrir l'ERP", image = null, attachments = [] }) {
    if (!resend) {
        console.warn("[EmailAlertService] RESEND_API_KEY is missing. Cannot send alert email.");
        return { success: false, error: 'Email service not configured.' };
    }

    const recipient = to || 'benjamin@solutionsquasar.ca';
    const htmlBody = renderAlertHtml({ title, badgeText, badgeColor, details, snippet, ctaUrl, ctaText, image });

    try {
        const result = await resend.emails.send({
            from: `Solutions Quasar <${FROM_EMAIL}>`,
            to: [recipient],
            ...(cc.length ? { cc } : {}),
            subject: subject || `[Quasar Alerte] ${title}`,
            html: htmlBody,
            ...(attachments.length ? { attachments } : {})
        });
        // Resend returns its refusals (bad address, quota, domain…) instead of throwing them
        if (result?.error || !result?.data?.id) throw new Error(result?.error?.message || 'Réponse invalide du service d\'envoi.');
        console.log(`[EmailAlertService] Alert email successfully sent to ${recipient} (ID: ${result?.data?.id || 'OK'})`);
        return { success: true, id: result?.data?.id };
    } catch (err) {
        console.error('[EmailAlertService] Failed to send alert email:', err.message);
        return { success: false, error: err.message };
    }
}

/** Delivery state of a sent email ('sent', 'delivered', 'bounced', 'delivery_delayed', 'complained', 'opened'…), null when unknown. */
async function emailStatus(id) {
    if (!resend || !id) return null;
    const r = await resend.emails.get(id).catch(() => null);
    return r?.data?.last_event || null;
}

module.exports = {
    sendAdminAlertEmail,
    emailStatus,
    renderAlertHtml,
    FROM_EMAIL
};
