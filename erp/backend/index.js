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
// Timeout set to 120s and Memory to 1GiB to support AI / Puppeteer / Stripe operations
exports.api = onRequest({
    timeoutSeconds: 120,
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
    await leadAuditService.runAuditBatch(5).catch(err => console.error("[Cron Audit Error]", err.message));
    await followupService.processDueFollowups().catch(err => console.error("[Cron Followup Error]", err.message));
    await stalledRecoveryService.processStalledConversations().catch(err => console.error("[Cron Stalled Error]", err.message));
    await calendarReminderService.reconcileActiveAppointments().catch(err => console.error("[Cron Calendar Reconcile Error]", err.message));
    await gmailInbox.syncInbox().catch(err => console.error("[Cron Gmail Inbox Error]", err.message));
    // Client Messaging Platform: Gmail channels of client projects (separate from the Quasar Gmail inbox above)
    await messagingPlatform.syncAllEmailChannels().catch(err => console.error("[Cron MP Gmail Error]", err.message));
    // Appointment reminders of client projects (SMS, email or WhatsApp)
    await require("./reminders").processDue().catch(err => console.error("[Cron Reminders Error]", err.message));
    await require("./quotes").processFollowups().catch(err => console.error("[Cron Quote Follow-ups Error]", err.message));
    // Demo videos stuck after a server crash: marked failed so the team can start them again
    await require("./demos/video-job").sweepStale().catch(err => console.error("[Cron Demo Videos Error]", err.message));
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
