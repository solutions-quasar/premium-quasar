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
});

// Presentation video of a demo (requested from the ERP, never automatic): headless Chromium + ffmpeg, ~3–5 min.
// Its own function so the API stays light; 9 min is the maximum for an event-triggered function.
exports.renderDemoVideo = require("firebase-functions/v2/firestore").onDocumentCreated({
    document: "demo_videos/{jobId}",
    region: "northamerica-northeast1", // same location as the Firestore database (required for its triggers)
    timeoutSeconds: 540,
    memory: "8GiB",
    cpu: 4,
    retry: false
}, async (event) => {
    await require("./demos/video-job").runJob(event.params.jobId).catch(err => console.error("[Demo video job]", err.message));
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
