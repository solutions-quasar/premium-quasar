const { onRequest } = require("firebase-functions/v2/https");
const { onSchedule } = require("firebase-functions/v2/scheduler");
const app = require("./server");
const smsSequenceService = require("./sms-sequence-service");
const followupService = require("./followup-service");
const stalledRecoveryService = require("./stalled-recovery-service");
const leadAuditService = require("./lead-audit-service");
const calendarReminderService = require("./calendar-reminder-service");
const gmailInbox = require("./gmail-inbox-service");
const messagingPlatform = require("./messaging-platform");

// Export the Express app as a Firebase Cloud Function (2nd Gen) v1.0.2
// Timeout set to 300s and Memory to 1GiB to support AI web-search / Puppeteer / Stripe operations
exports.api = onRequest({
    timeoutSeconds: 300,
    memory: "1GiB",
    cors: true
}, app);

// Scheduled Worker (Every 2 minutes) to guarantee SMS Sequence Steps, Follow-ups & Stalled Recovery execute on time
exports.sequenceWorker = onSchedule({
    schedule: "every 2 minutes",
    timeZone: "America/Moncton",
    timeoutSeconds: 120,
    memory: "512MiB"
}, async () => {
    await smsSequenceService.enrollApprovedUnsequencedLeads(15).catch(err => console.error("[Cron Enroll Error]", err.message));
    await smsSequenceService.processDueSequenceSteps().catch(err => console.error("[Cron Sequence Error]", err.message));
    // Email queue: emails that stepped aside so the SMS after them keep going (sent while the daily cap leaves room)
    await smsSequenceService.processDeferredEmails().catch(err => console.error("[Cron Email Queue Error]", err.message));
    await leadAuditService.runAuditBatch(5).catch(err => console.error("[Cron Audit Error]", err.message));
    await followupService.processDueFollowups().catch(err => console.error("[Cron Followup Error]", err.message));
    await stalledRecoveryService.processStalledConversations().catch(err => console.error("[Cron Stalled Error]", err.message));
    await calendarReminderService.reconcileActiveAppointments().catch(err => console.error("[Cron Calendar Reconcile Error]", err.message));
    await gmailInbox.syncInbox().catch(err => console.error("[Cron Gmail Inbox Error]", err.message));
    // Replies / bounces to the email steps of Quasar's own sequences (stops the sequence on reply)
    await smsSequenceService.checkEmailSequenceReplies({ limit: 15 }).catch(err => console.error("[Cron Sequence Email Replies Error]", err.message));
    // Client Messaging Platform: Gmail channels of client projects (separate from the Quasar Gmail inbox above)
    await messagingPlatform.syncAllEmailChannels().catch(err => console.error("[Cron MP Gmail Error]", err.message));
    // Appointment reminders of client projects (SMS, email or WhatsApp)
    await require("./reminders").processDue().catch(err => console.error("[Cron Reminders Error]", err.message));
    await require("./quotes").processFollowups().catch(err => console.error("[Cron Quote Follow-ups Error]", err.message));
    // Client prospecting campaigns: replies, emails due, qualification, searches (isolated collection campaigns/*)
    await require("./campaigns").tick({ deadlineMs: 35000 }).catch(err => console.error("[Cron Campaigns Error]", err.message));
    // Demo videos stuck after a server crash: marked failed so the team can start them again
    await require("./demos/video-job").sweepStale().catch(err => console.error("[Cron Demo Videos Error]", err.message));
    // Project prompt of the quotes just accepted (last: one AI call of up to a minute)
    await require("./quotes").processPlans().catch(err => console.error("[Cron Quote Plans Error]", err.message));
});

// Presentation video of a demo (requested from the ERP, never automatic): headless Chromium + ffmpeg, ~3–5 min.
// Cloud Tasks queue: videos asked at the same time wait their turn instead of sharing one server (and timing out).
// One video per instance (concurrency 1), two at a time at most, 30 min each, one retry when an instance dies.
exports.renderDemoVideoQueue = require("firebase-functions/v2/tasks").onTaskDispatched({
    region: "northamerica-northeast1",
    timeoutSeconds: 1800,
    memory: "8GiB",
    cpu: 4,
    concurrency: 1,
    maxInstances: 2,
    rateLimits: { maxConcurrentDispatches: 2 },
    retryConfig: { maxAttempts: 2, minBackoffSeconds: 60 }
}, async (req) => {
    // Errors are written on the job by runJob: only a crash or a timeout makes Cloud Tasks retry
    await require("./demos/video-job").runJob(req.data?.jobId, { retry: req.retryCount > 0 }).catch(err => console.error("[Demo video job]", err.message));
});

// Complete audit of a lead (asked from the ERP): browser + PageSpeed + Google positions, ~1-4 min. Sends nothing to the lead.
exports.leadAuditQueue = require("firebase-functions/v2/tasks").onTaskDispatched({
    region: "northamerica-northeast1",
    timeoutSeconds: 540,
    memory: "4GiB",
    cpu: 2,
    concurrency: 1,
    maxInstances: 3,
    rateLimits: { maxConcurrentDispatches: 3 },
    retryConfig: { maxAttempts: 2, minBackoffSeconds: 60 }
}, async (req) => {
    await require("./audit").runJob(req.data?.auditId, { retry: req.retryCount > 0 }).catch(err => console.error("[Lead audit]", err.message));
});

// Draft demo for a prospect who asked for it by SMS (agent got their email): generate + offer pages + Spanish for the USA, ~2-4 min.
// Nothing is sent to the prospect; Ben reviews the draft then sends it. Never makes the video.
exports.smsDemoQueue = require("firebase-functions/v2/tasks").onTaskDispatched({
    region: "northamerica-northeast1",
    timeoutSeconds: 540,
    memory: "1GiB",
    concurrency: 1,
    maxInstances: 3,
    rateLimits: { maxConcurrentDispatches: 3 },
    retryConfig: { maxAttempts: 1 }
}, async (req) => {
    await require("./demos/sms-demo-job").runJob(req.data?.jobId).catch(err => console.error("[SMS demo job]", err.message));
});

// Batch of draft demos (spreadsheet of leads imported in the ERP): same job as smsDemoQueue, on its own queue so a
// big batch never delays a prospect waiting for their SMS demo. 3 at a time; one retry if an instance dies.
exports.demoBatchQueue = require("firebase-functions/v2/tasks").onTaskDispatched({
    region: "northamerica-northeast1",
    timeoutSeconds: 540,
    memory: "1GiB",
    concurrency: 1,
    maxInstances: 3,
    rateLimits: { maxConcurrentDispatches: 3 },
    retryConfig: { maxAttempts: 2, minBackoffSeconds: 120 }
}, async (req) => {
    await require("./demos/sms-demo-job").runJob(req.data?.jobId).catch(err => console.error("[Demo batch job]", err.message));
});

// Logo tone of a demo (light logos are shown dark on the white menu bar): measured when its logo URL changes.
// PNG / SVG here; WebP logos (cut out in the ERP) are measured by the ERP editor. See demos/logo-tone.js.
exports.demoLogoTone = require("firebase-functions/v2/firestore").onDocumentWritten({
    document: "demos/{id}",
    region: "northamerica-northeast1",
    timeoutSeconds: 60,
    memory: "512MiB"
}, async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    await require("./demos/logo-tone").onDemoWrite(after.data(), after.ref);
});

// Queue fields of a sequence (when it is next due, email reply checks, email queue): kept in step with every write
// so the 2-minute worker reads only the sequences it has something to do on (see sms-sequence-service computeQueueFields).
// Writes only when a field changes, so its own write does not loop.
exports.sequenceQueueFields = require("firebase-functions/v2/firestore").onDocumentWritten({
    document: "sequence_instances/{id}",
    region: "northamerica-northeast1",
    timeoutSeconds: 60,
    memory: "256MiB"
}, async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    await smsSequenceService.syncQueueFields(after.ref, after.data());
});

// Lead Hunter Auto-Pilot (Google Maps): every 15 min it checks whether a cycle is due (frequency, cycle quota and
// daily target set in the ERP) and runs it; the lease keeps the local server and this function from hunting at once
exports.leadHunterWorker = onSchedule({
    schedule: "every 15 minutes",
    timeZone: "America/Moncton",
    timeoutSeconds: 540,
    memory: "1GiB"
}, async () => {
    // ~3 min of searches, then audits of the waiting leads until ~7 min (function limit: 9 min)
    await require("./lead-hunter-service").runScheduledTick({ budgetMs: 3 * 60 * 1000, totalMs: 7 * 60 * 1000 })
        .catch(err => console.error("[Cron Lead Hunter Error]", err.message));
});

// Every night: complete audits of new leads of the call list, within the daily limit (only when turned on in the ERP)
exports.leadAuditDaily = onSchedule({ schedule: "every day 02:30", timeZone: "America/Toronto", timeoutSeconds: 300, memory: "512MiB" }, async () => {
    await require("./audit").autoDaily().catch(err => console.error("[Cron Lead Audits Error]", err.message));
});

// Daily check of client channels (Messenger, Instagram, WhatsApp, Gmail): tells the client and the team
// when an access stops working, and again when it works again
exports.channelHealth = onSchedule({
    schedule: "every day 07:00",
    timeZone: "America/Toronto",
    timeoutSeconds: 300,
    memory: "512MiB"
}, async () => {
    await require("./messaging-platform/health").checkAllChannels().catch(err => console.error("[Cron Channel Health Error]", err.message));
});
