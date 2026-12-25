// Test/CI fallback values when secrets are not configured.
// When a defaultValue is supplied the result is always a string, so callers
// that pass a fallback get a `string` (not `string | undefined`).
// Browser bundles only inline literal `process.env.NEXT_PUBLIC_X`, so callers on
// the client pass that literal as `literalValue`; `process.env[key]` is empty there.
function getTestFallback(
	key: string,
	defaultValue: string,
	literalValue?: string,
): string;
function getTestFallback(
	key: string,
	defaultValue?: string,
	literalValue?: string,
): string | undefined;
function getTestFallback(
	key: string,
	defaultValue?: string,
	literalValue?: string,
): string | undefined {
	if (process.env.CI || process.env.NODE_ENV === "test") {
		// In CI/test, use test values if env var is not set
		return (
			literalValue ||
			process.env[key] ||
			defaultValue ||
			`test-${key
				.toLowerCase()
				.replace(/next_public_/g, "")
				.replace(/_/g, "-")}`
		);
	}
	return literalValue || process.env[key] || defaultValue;
}

export const appwriteConfig = {
	endpointUrl:
		process.env.NEXT_PUBLIC_APPWRITE_ENDPOINT ||
		(process.env.CI || process.env.NODE_ENV === "test"
			? "https://cloud.appwrite.io/v1"
			: "https://nyc.cloud.appwrite.io/v1"),

	projectId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROJECT",
		"test-project-id",
		process.env.NEXT_PUBLIC_APPWRITE_PROJECT,
	),

	databaseId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DATABASE",
		"test-database-id",
		process.env.NEXT_PUBLIC_APPWRITE_DATABASE,
	),

	usersCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_USERS_COLLECTION",
		"test-users",
	),

	filesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_FILES_COLLECTION",
		"test-files",
	),

	contractsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACTS_COLLECTION",
		"test-contracts",
		process.env.NEXT_PUBLIC_APPWRITE_CONTRACTS_COLLECTION,
	),

	contractsEnterpriseMetadataCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACTS_ENTERPRISE_METADATA_COLLECTION",
		"test-contracts-enterprise-metadata",
	),

	/** AI-generated contract/license document summaries, captured once at upload. */
	documentAiSummariesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DOCUMENT_AI_SUMMARIES_COLLECTION",
		"test-document-ai-summaries",
	),

	contractExtensionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_EXTENSIONS_COLLECTION",
		"test-contract-extensions",
	),

	contractDraftsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_DRAFTS_COLLECTION",
		"test-contract-drafts",
	),

	calendarEventsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_EVENTS_COLLECTION",
		"test-calendar-events",
	),

	recentActivityCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RECENT_ACTIVITIES_COLLECTION",
		"test-recent-activities",
	),

	invitationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_INVITATIONS_COLLECTION",
		"test-invitations",
	),

	reportsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REPORTS_COLLECTION",
		"test-reports",
	),

	/** User-saved search filters, shared by Advanced Search and contract search (name: Saved Searches) */
	savedSearchesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SAVED_SEARCHES_COLLECTION",
		"test-saved-searches",
	),

	licensesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_LICENSES_COLLECTION",
		"test-licenses",
		process.env.NEXT_PUBLIC_APPWRITE_LICENSES_COLLECTION,
	),

	licenseDraftsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_LICENSE_DRAFTS_COLLECTION",
		"test-license-drafts",
	),

	/** Unfinished custom roles (name: Role Drafts) */
	roleDraftsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ROLE_DRAFTS_COLLECTION",
		"test-role-drafts",
	),

	/** Org clause library (name: clauses) */
	clausesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CLAUSES_COLLECTION",
		"test-clauses",
	),

	/** Contract recipes that reference clause families (name: contract_templates) */
	contractTemplatesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_TEMPLATES_COLLECTION",
		"test-contract-templates",
	),

	/** Guided create-from-template wizard drafts (name: contract_wizard_sessions) */
	contractWizardSessionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_WIZARD_SESSIONS_COLLECTION",
		"test-contract-wizard-sessions",
	),

	/** Contract document snapshots for negotiation diffs (name: contract_document_versions) */
	contractDocumentVersionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_DOCUMENT_VERSIONS_COLLECTION",
		"test-contract-document-versions",
	),

	/** Inline comments / redlines on a draft (name: contract_negotiation_comments) */
	contractNegotiationCommentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_NEGOTIATION_COMMENTS_COLLECTION",
		"test-contract-negotiation-comments",
	),

	/** Hashed counterparty invite tokens (name: contract_negotiation_access) */
	contractNegotiationAccessCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_NEGOTIATION_ACCESS_COLLECTION",
		"test-contract-negotiation-access",
	),

	tasksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_TASKS_COLLECTION",
		"test-tasks",
	),

	permissionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PERMISSIONS_COLLECTION",
		"test-permissions",
	),

	otpTokensCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_OTPTOKENS_COLLECTION",
		"test-otp-tokens",
	),

	notificationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NOTIFICATIONS_COLLECTION",
		"test-notifications",
	),

	notificationTypesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NOTIFICATION_TYPES_COLLECTION",
		"test-notification-types",
	),

	notificationSettingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NOTIFICATION_SETTINGS_COLLECTION",
		"test-notification-settings",
		process.env.NEXT_PUBLIC_APPWRITE_NOTIFICATION_SETTINGS_COLLECTION,
	),

	pushSubscriptionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PUSH_SUBSCRIPTIONS_COLLECTION",
		"test-push-subscriptions",
	),

	smsFormSubmissionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SMS_FORM_SUBMISSIONS_COLLECTION",
		"test-sms-form-submissions",
	),

	notificationDigestQueueCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NOTIFICATION_DIGEST_QUEUE_COLLECTION",
		"test-notification-digest-queue",
	),

	notesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NOTES_COLLECTION",
		"test-notes",
	),

	assistantConversationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ASSISTANT_CONVERSATIONS_COLLECTION",
		"test-assistant-conversations",
	),

	assistantMessagesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ASSISTANT_MESSAGES_COLLECTION",
		"test-assistant-messages",
	),

	calendarApprovalRequestsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_APPROVALS_COLLECTION",
		"test-calendar-approvals",
	),

	calendarPermissionOverridesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_PERMISSION_OVERRIDES_COLLECTION",
		"test-calendar-permission-overrides",
	),

	bucketId: getTestFallback("NEXT_PUBLIC_APPWRITE_BUCKET", "test-bucket"),

	/** Agreement blueprints + wizard draft artifacts (name: contract_blueprints) */
	contractBlueprintsBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_BLUEPRINTS_BUCKET",
		"test-contract-blueprints-bucket",
	),

	profilePicturesBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROFILE_PICTURES_BUCKET",
		"test-profile-pictures-bucket",
	),

	/** Optional company logos for agreement letterheads (name: organization_logos) */
	organizationLogosBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ORGANIZATION_LOGOS_BUCKET",
		"test-organization-logos-bucket",
		process.env.NEXT_PUBLIC_APPWRITE_ORGANIZATION_LOGOS_BUCKET,
	),

	/** Audit readiness public-site crawl screenshots (name: screenshots) */
	screenshotsBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SCREENSHOTS_BUCKET",
		"test-screenshots-bucket",
	),

	auditLogsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_LOGS_COLLECTION",
		"test-audit-logs",
	),

	auditsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDITS_COLLECTION",
		"test-audits",
	),

	/** Customer-facing audit readiness snapshots (name: audit_readiness_snapshots) */
	auditReadinessSnapshotsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_READINESS_SNAPSHOTS_COLLECTION",
	),

	/** Evidence map rows for audit prep (name: audit_evidence_map) */
	auditEvidenceMapCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_EVIDENCE_MAP_COLLECTION",
	),

	/** Which contract/license satisfies which evidence-map requirement (name: audit_evidence_record_tags) */
	auditEvidenceRecordTagsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_EVIDENCE_RECORD_TAGS_COLLECTION",
		"69f8e3a2001d4e8c2b10",
	),

	/** Uploaded audit result documents (name: audit_documents) */
	auditDocumentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_DOCUMENTS_COLLECTION",
		"69a1c0d10001a8d1e001",
	),

	/** Extracted findings from uploaded audits (name: audit_findings) */
	auditFindingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_FINDINGS_COLLECTION",
		"69a1c0d10001a8d1e002",
	),

	/** Corrective action plans (name: audit_corrective_actions) */
	auditCorrectiveActionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_CORRECTIVE_ACTIONS_COLLECTION",
		"69a1c0d10001a8d1e003",
	),

	/** Per-audit professional feedback (name: audit_feedback) */
	auditFeedbackCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_FEEDBACK_COLLECTION",
		"69a1c0d10001a8d1e004",
	),

	/** Audit Lab mock-audit simulations (table name: review_simulations) */
	reviewSessionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_SESSIONS_COLLECTION",
		"69c4b201001f4e8c2101",
	),

	/** Audit Lab question bank (name: review_questions) */
	reviewQuestionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_QUESTIONS_COLLECTION",
		"69c4b201001f4e8c2102",
	),

	/** Audit Lab interview scripts (name: review_scripts) */
	reviewScriptsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_SCRIPTS_COLLECTION",
		"69c4b201001f4e8c2103",
	),

	/** Audit Lab practice/live attempts (name: review_attempts) */
	reviewAttemptsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_ATTEMPTS_COLLECTION",
		"69c4b201001f4e8c2104",
	),

	/** Practice interview recordings (name: audit_lab_practice_recordings) */
	auditLabPracticeRecordingsBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_LAB_RECORDINGS_BUCKET",
		"69c4b208001f4e8c2110",
	),

	/** Audit Lab captured rehearsal gaps (name: review_gaps) */
	reviewGapsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_GAPS_COLLECTION",
		"69c4b201001f4e8c2105",
	),

	/** Audit Lab PBC evidence requests (name: evidence_requests) */
	evidenceRequestsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_EVIDENCE_REQUESTS_COLLECTION",
		"69c4b201001f4e8c2106",
	),

	/** Audit Lab evidence status trail (name: evidence_status_log) */
	evidenceStatusLogCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_EVIDENCE_STATUS_LOG_COLLECTION",
		"69c4b201001f4e8c2107",
	),

	/** Audit Lab session/department reports (name: review_reports) */
	reviewReportsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_REPORTS_COLLECTION",
		"69c4b201001f4e8c2108",
	),

	/** Audit Lab live-session roster (name: review_session_participants) */
	reviewSessionParticipantsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_SESSION_PARTICIPANTS_COLLECTION",
		"69c4b201001f4e8c2109",
	),

	/** Audit Lab per-turn transcript rows (name: review_transcript_turns) */
	reviewTranscriptTurnsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_REVIEW_TRANSCRIPT_TURNS_COLLECTION",
		"69c4b201001f4e8c210a",
	),

	/** Audit Lab evidence files/records, independent of which requirement they support (name: audit_lab_evidence_items) */
	auditLabEvidenceItemsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_LAB_EVIDENCE_ITEMS_COLLECTION",
		"69c4b201001f4e8c210b",
	),

	/** Audit Lab evidence-item-to-requirement joins (name: audit_lab_evidence_links) */
	auditLabEvidenceLinksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_LAB_EVIDENCE_LINKS_COLLECTION",
		"69c4b201001f4e8c210c",
	),

	/** Audit report files (name: caalm-audit-documents) */
	auditDocumentsBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_AUDIT_DOCUMENTS_BUCKET",
		"69a1c0d10001a8d1e00b",
	),

	/** Government RFP proposal workspace (name: proposals) */
	proposalsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROPOSALS_COLLECTION",
		"69f8f1a0001d4e8c2b20",
	),

	/** Compliance-matrix rows for a proposal (name: proposal_requirements) */
	proposalRequirementsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROPOSAL_REQUIREMENTS_COLLECTION",
		"69f8f1a0001d4e8c2b21",
	),

	/** Draft sections for a proposal (name: proposal_sections) */
	proposalSectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROPOSAL_SECTIONS_COLLECTION",
		"69f8f1a0001d4e8c2b22",
	),

	/** Reusable proposal content library (name: proposal_content_library) */
	proposalContentLibraryCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PROPOSAL_CONTENT_LIBRARY_COLLECTION",
		"69f8f1a0001d4e8c2b23",
	),

	/** RBAC user groups (name: rbac_groups) */
	rbacGroupsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RBAC_GROUPS_COLLECTION",
		"rbacgroups",
	),
	/** RBAC group membership, optional expiry (name: rbac_group_members) */
	rbacGroupMembersCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RBAC_GROUP_MEMBERS_COLLECTION",
		"rbacgroupmembers",
	),
	/** Roles granted to an RBAC group (name: rbac_group_roles) */
	rbacGroupRolesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RBAC_GROUP_ROLES_COLLECTION",
		"rbacgrouproles",
	),
	/** Contract visibility rules on roles and groups (name: rbac_scope_rules) */
	rbacScopeRulesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RBAC_SCOPE_RULES_COLLECTION",
		"rbacscoperules",
	),
	/** Access review campaigns (name: access_reviews) */
	accessReviewsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ACCESS_REVIEWS_COLLECTION",
		"accessreviews",
	),
	/** One row per user and role under review (name: access_review_items) */
	accessReviewItemsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ACCESS_REVIEW_ITEMS_COLLECTION",
		"accessreviewitems",
	),
	/** Enterprise SSO and SCIM settings per org (name: sso_connections) */
	ssoConnectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SSO_CONNECTIONS_COLLECTION",
		"ssoconnections",
	),

	secretKey: getTestFallback("NEXT_APPWRITE_API_KEY", "test-api-key-for-ci"),

	govApiKey: process.env.GOV_API_KEY,

	// Twilio SMS configuration
	twilioAccountSid: process.env.TWILIO_ACCOUNT_SID,
	twilioAuthToken: process.env.TWILIO_AUTH_TOKEN,
	twilioPhoneNumber: process.env.TWILIO_PHONE_NUMBER,

	// Microsoft Calendar Integration
	microsoftClientId: process.env.MICROSOFT_CLIENT_ID,
	microsoftClientSecret: process.env.MICROSOFT_CLIENT_SECRET,
	microsoftTenantId: process.env.MICROSOFT_TENANT_ID,
	microsoftRedirectUri: process.env.NEXT_PUBLIC_REDIRECT_URI,

	// Calendar Integrations Collection
	calendarIntegrationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_INTEGRATIONS_COLLECTION",
		"test-calendar-integrations",
	),

	gmailIntegrationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GMAIL_INTEGRATIONS_COLLECTION",
		"69f3c901001f4e8c2a02",
	),

	outlookMailIntegrationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_OUTLOOK_MAIL_INTEGRATIONS_COLLECTION",
		"69f4a101001f4e8c2a03",
	),

	/** CAALM-side deleted mailbox rows (name: mail_deleted_items); purged after 30 days */
	mailDeletedItemsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_MAIL_DELETED_ITEMS_COLLECTION",
		"69f8e401001f4e8c2d10",
	),

	googleClientId: process.env.GOOGLE_CLIENT_ID,
	googleClientSecret: process.env.GOOGLE_CLIENT_SECRET,
	googleGmailRedirectUri: process.env.GOOGLE_GMAIL_REDIRECT_URI,

	// Shared Calendars
	sharedCalendarsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SHARED_CALENDARS_COLLECTION",
		"test-shared-calendars",
	),

	// Resource Management
	calendarResourcesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_RESOURCES_COLLECTION",
		"test-calendar-resources",
	),
	resourceBookingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RESOURCE_BOOKINGS_COLLECTION",
		"test-resource-bookings",
	),

	calendarRemindersCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CALENDAR_REMINDERS_COLLECTION",
		"test-calendar-reminders",
	),
	escalationRulesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ESCALATION_RULES_COLLECTION",
		"test-escalation-rules",
	),
	escalationJobsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ESCALATION_JOBS_COLLECTION",
		"test-escalation-jobs",
	),

	// News Articles
	newsArticlesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_ARTICLES_COLLECTION",
		"test-news-articles",
	),
	newsVersionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_VERSIONS_COLLECTION",
		"test-news-versions",
	),
	newsFeedsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_FEEDS_COLLECTION",
		"69d8f10100a1b2c3d4e1",
	),
	newsFeedDismissalsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_FEED_DISMISSALS_COLLECTION",
		"69d8f10200a1b2c3d4e2",
	),
	newsSocialConnectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_SOCIAL_CONNECTIONS_COLLECTION",
		"69d8f10300a1b2c3d4e3",
	),
	newsAcknowledgmentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_ACKNOWLEDGMENTS_COLLECTION",
		"69d8f10400a1b2c3d4e4",
	),
	newsReadReceiptsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_READ_RECEIPTS_COLLECTION",
		"69d8f10500a1b2c3d4e5",
	),
	newsSystemSettingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NEWS_SYSTEM_SETTINGS_COLLECTION",
		"69d8f10600a1b2c3d4e6",
	),

	// IT Runbooks
	runbooksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RUNBOOKS_COLLECTION",
		"test-runbooks",
	),

	ticketsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_TICKETS_COLLECTION",
		"test-tickets",
	),

	ticketEventsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_TICKET_EVENTS_COLLECTION",
		"test-ticket-events",
	),

	/** Per-org year counters for TKT-YYYY-#### numbers (name: ticket_sequences). */
	ticketSequencesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_TICKET_SEQUENCES_COLLECTION",
		"test-ticket-sequences",
	),

	/** "Unable to load" incidents — one row per distinct failure (name: ui_load_incidents). */
	uiLoadIncidentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_UI_LOAD_INCIDENTS_COLLECTION",
		"test-ui-load-incidents",
	),

	/** One row per occurrence of a load incident (name: ui_load_incident_events). */
	uiLoadIncidentEventsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_UI_LOAD_INCIDENT_EVENTS_COLLECTION",
		"test-ui-load-incident-events",
	),

	webhookDeliveriesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_WEBHOOK_DELIVERIES_COLLECTION",
		"test-webhook-deliveries",
	),

	ticketAttachmentsBucketId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_TICKET_ATTACHMENTS_BUCKET",
		"test-ticket-attachments-bucket",
	),

	orgUnitsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ORG_UNITS_COLLECTION",
		"test-org-units",
	),

	costCentersCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_COST_CENTERS_COLLECTION",
		"test-cost-centers",
	),

	orgUnitHistoryCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ORG_UNIT_HISTORY_COLLECTION",
		"test-org-unit-history",
	),

	/** CLM Completion Roadmap — IDs come from env; test fallbacks only for CI */
	roadmapSectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ROADMAP_SECTIONS_COLLECTION",
		"test-roadmap-sections",
		process.env.NEXT_PUBLIC_APPWRITE_ROADMAP_SECTIONS_COLLECTION,
	),
	roadmapTasksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ROADMAP_TASKS_COLLECTION",
		"test-roadmap-tasks",
		process.env.NEXT_PUBLIC_APPWRITE_ROADMAP_TASKS_COLLECTION,
	),
	roadmapTestRunsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ROADMAP_TEST_RUNS_COLLECTION",
		"test-roadmap-test-runs",
		process.env.NEXT_PUBLIC_APPWRITE_ROADMAP_TEST_RUNS_COLLECTION,
	),
	roadmapStatusLogCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ROADMAP_STATUS_LOG_COLLECTION",
		"test-roadmap-status-log",
	),

	/** Nonprofit roadmap — same schema as CLM roadmap_* tables */
	npoRoadmapSectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NPO_ROADMAP_SECTIONS_COLLECTION",
		"69d91a01001f4e8c2b19",
	),
	npoRoadmapTasksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NPO_ROADMAP_TASKS_COLLECTION",
		"69d91a02001f4e8c2b20",
	),
	npoRoadmapTestRunsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NPO_ROADMAP_TEST_RUNS_COLLECTION",
		"69d91a03001f4e8c2b21",
	),
	npoRoadmapStatusLogCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NPO_ROADMAP_STATUS_LOG_COLLECTION",
		"69d91a04001f4e8c2b22",
	),

	/** Platform Readiness roadmap — same schema as CLM / NPO roadmap_* tables */
	prdRoadmapSectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PRD_ROADMAP_SECTIONS_COLLECTION",
		"69e2b101001f4e8c2d01",
	),
	prdRoadmapTasksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PRD_ROADMAP_TASKS_COLLECTION",
		"69e2b102001f4e8c2d02",
	),
	prdRoadmapTestRunsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PRD_ROADMAP_TEST_RUNS_COLLECTION",
		"69e2b103001f4e8c2d03",
	),
	prdRoadmapStatusLogCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PRD_ROADMAP_STATUS_LOG_COLLECTION",
		"69e2b104001f4e8c2d04",
	),

	/** Production Tools roadmap — same schema; own tables (sectionNumber/taskCode unique) */
	ptoRoadmapSectionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PTO_ROADMAP_SECTIONS_COLLECTION",
		"69f3c201001f4e8c2e01",
	),
	ptoRoadmapTasksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PTO_ROADMAP_TASKS_COLLECTION",
		"69f3c202001f4e8c2e02",
	),
	ptoRoadmapTestRunsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PTO_ROADMAP_TEST_RUNS_COLLECTION",
		"69f3c203001f4e8c2e03",
	),
	ptoRoadmapStatusLogCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PTO_ROADMAP_STATUS_LOG_COLLECTION",
		"69f3c204001f4e8c2e04",
	),

	/** Legacy manual completions — merged into npo_roadmap_tasks on seed when present */
	npoRoadmapTaskOverridesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_NPO_ROADMAP_TASK_OVERRIDES_COLLECTION",
		"69d91903001f4e8c2b18",
	),

	/** Funding pursuits pipeline (name: funding_pursuits) */
	fundingPursuitsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_FUNDING_PURSUITS_COLLECTION",
		"test-funding-pursuits",
	),

	/** Constituent CRM people file (name: constituents) */
	constituentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENTS_COLLECTION",
		"69c8d4f100a8c4d1e2f0",
	),

	/** Household / relationship edges (name: constituent_relationships) */
	constituentRelationshipsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENT_RELATIONSHIPS_COLLECTION",
		"69c8e8a1001f4e8c2a10",
	),

	/** Timeline notes on a constituent (name: constituent_notes) */
	constituentNotesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENT_NOTES_COLLECTION",
		"69c8e8a2001f4e8c2a11",
	),

	/** Posted and draft gifts (name: gifts) */
	giftsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GIFTS_COLLECTION",
		"69d91201001f4e8c2b01",
	),

	/** Staged constituent CSV import batches (name: constituent_import_batches) */
	constituentImportBatchesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENT_IMPORT_BATCHES_COLLECTION",
		"69f9a301001f4e8c2b61",
	),

	/** Fundraising campaigns (name: campaigns) */
	campaignsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CAMPAIGNS_COLLECTION",
		"69d91202001f4e8c2b02",
	),

	/** Per-org receipt sequence (name: gift_receipt_counters) */
	giftReceiptCountersCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GIFT_RECEIPT_COUNTERS_COLLECTION",
		"69d91203001f4e8c2b03",
	),

	/** Gift designations → fundCode (name: gift_designations) */
	giftDesignationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GIFT_DESIGNATIONS_COLLECTION",
		"69d91401001f4e8c2b04",
	),

	/** Donation page config drafts (name: donation_page_config_drafts) */
	donationPageConfigDraftsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DONATION_PAGE_CONFIG_DRAFTS_COLLECTION",
		"69fb1a01001f4e8c2b80",
	),

	/** Donation page published config (name: donation_page_config_published) */
	donationPageConfigPublishedCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DONATION_PAGE_CONFIG_PUBLISHED_COLLECTION",
		"69fb1a02001f4e8c2b81",
	),

	/** Donation page config version history (name: donation_page_config_versions) */
	donationPageConfigVersionsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DONATION_PAGE_CONFIG_VERSIONS_COLLECTION",
		"69fb1a03001f4e8c2b82",
	),

	/** Stripe price replacements when amounts change (name: donation_page_config_price_replacements) */
	donationPageConfigPriceReplacementsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DONATION_PAGE_CONFIG_PRICE_REPLACEMENTS_COLLECTION",
		"69fb1a04001f4e8c2b83",
	),

	/** Public give-page share visit events (name: give_share_events) */
	giveShareEventsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GIVE_SHARE_EVENTS_COLLECTION",
		"69fc2a01001f4e8c2c01",
	),

	/** Recurring sustainer schedules (name: recurring_gift_schedules) */
	recurringGiftSchedulesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RECURRING_GIFT_SCHEDULES_COLLECTION",
		"69d91402001f4e8c2b05",
	),

	/** Pledges (name: pledges) */
	pledgesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PLEDGES_COLLECTION",
		"69d91403001f4e8c2b06",
	),

	/** Pledge installment rows (name: pledge_installments) */
	pledgeInstallmentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_PLEDGE_INSTALLMENTS_COLLECTION",
		"69d91404001f4e8c2b07",
	),

	/** Soft-credit recognition rows (name: gift_soft_credits) */
	giftSoftCreditsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GIFT_SOFT_CREDITS_COLLECTION",
		"69d91405001f4e8c2b08",
	),

	/** Stored RFM lifecycle segment per constituent (name: constituent_segments) */
	constituentSegmentsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENT_SEGMENTS_COLLECTION",
		"69d91501001f4e8c2b09",
	),

	/** NBA dismissals with cooldown (name: stewardship_nba_dismissals) */
	stewardshipNbaDismissalsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_STEWARDSHIP_NBA_DISMISSALS_COLLECTION",
		"69f7b301001f4e8c2b50",
	),

	/** Imported wealth-screen rows (name: constituent_wealth_screens) */
	constituentWealthScreensCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONSTITUENT_WEALTH_SCREENS_COLLECTION",
		"69d91601001f4e8c2b10",
	),

	/** Org fund records (name: org_funds) */
	orgFundsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_ORG_FUNDS_COLLECTION",
		"69d91701001f4e8c2b11",
	),

	/** Grant budget lines (name: grant_budget_lines) */
	grantBudgetLinesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_GRANT_BUDGET_LINES_COLLECTION",
		"69d91702001f4e8c2b12",
	),

	/** Grant contract → fundId (name: contract_grant_funds; Contracts table is at column cap) */
	contractGrantFundsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_GRANT_FUNDS_COLLECTION",
		"69d91703001f4e8c2b13",
	),

	/** 990 Part IX category mappings (name: form_990_expense_mappings) */
	form990ExpenseMappingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_FORM_990_EXPENSE_MAPPINGS_COLLECTION",
		"69d91801001f4e8c2b14",
	),

	/** ASC 958 restriction release events (name: restriction_releases) */
	restrictionReleasesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_RESTRICTION_RELEASES_COLLECTION",
		"69d91802001f4e8c2b15",
	),

	/** Volunteer shift templates (name: volunteer_shift_templates) */
	volunteerShiftTemplatesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_VOLUNTEER_SHIFT_TEMPLATES_COLLECTION",
		"69d92301001f4e8c2b23",
	),

	/** Volunteer shift registrations (name: volunteer_shift_bookings) */
	volunteerShiftBookingsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_VOLUNTEER_SHIFT_BOOKINGS_COLLECTION",
		"69d92302001f4e8c2b24",
	),

	/** Volunteer hour logs (name: volunteer_hours) */
	volunteerHoursCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_VOLUNTEER_HOURS_COLLECTION",
		"69f0b801001f4e8c2b27",
	),

	/** Volunteer waiver records (name: volunteer_waivers) */
	volunteerWaiversCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_VOLUNTEER_WAIVERS_COLLECTION",
		"69f0b802001f4e8c2b28",
	),

	/** Public event ticket types (name: event_ticket_types) */
	eventTicketTypesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_EVENT_TICKET_TYPES_COLLECTION",
		"69f2a001001f4e8c2b33",
	),

	/** Public event registrations (name: event_registrations) */
	eventRegistrationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_EVENT_REGISTRATIONS_COLLECTION",
		"69f2a002001f4e8c2b34",
	),

	/** Contract obligations for retention (name: contract_obligations) */
	contractObligationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CONTRACT_OBLIGATIONS_COLLECTION",
		"test-contract-obligations",
	),

	/** Org-level CRM connections (name: crm_integrations) */
	crmIntegrationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CRM_INTEGRATIONS_COLLECTION",
		"test-crm-integrations",
	),

	/** CRM deal → contract idempotency (name: crm_origin_links) */
	crmOriginLinksCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_CRM_ORIGIN_LINKS_COLLECTION",
		"test-crm-origin-links",
	),

	/** Per-org approval step SLA policies (name: approval_sla_policies) */
	approvalSlaPoliciesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_APPROVAL_SLA_POLICIES_COLLECTION",
		"test-approval-sla-policies",
	),

	/** Org approval routing templates (name: approval_workflow_templates) */
	approvalWorkflowTemplatesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_APPROVAL_WORKFLOW_TEMPLATES_COLLECTION",
		"test-approval-workflow-templates",
	),

	/** Out-of-office approval delegates (name: approval_delegations) */
	approvalDelegationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_APPROVAL_DELEGATIONS_COLLECTION",
		"test-approval-delegations",
	),

	/** Email/Slack approval action tokens (name: approval_action_tokens) */
	approvalActionTokensCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_APPROVAL_ACTION_TOKENS_COLLECTION",
		"test-approval-action-tokens",
	),

	/** Expiration accountability records (name: document_expiration_attestations) */
	documentExpirationAttestationsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_DOCUMENT_EXPIRATION_ATTESTATIONS_COLLECTION",
		"test-document-expiration-attestations",
	),

	/** CAALM Execute envelopes (name: signature_envelopes) */
	signatureEnvelopesCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_SIGNATURE_ENVELOPES_COLLECTION",
		"test-signature-envelopes",
	),

	/** Third-party API usage/credit events (name: third_party_usage_events) */
	thirdPartyUsageEventsCollectionId: getTestFallback(
		"NEXT_PUBLIC_APPWRITE_THIRD_PARTY_USAGE_EVENTS_COLLECTION",
		"test-third-party-usage-events",
	),

	// Imagine Art API (AI Image Generation)
	imagineArtApiKey: process.env.IMAGINE_ART_API_KEY,

	// Legacy: Stable Diffusion API (deprecated - kept for reference)
	stableDiffusionApiUrl:
		process.env.STABLE_DIFFUSION_API_URL || "http://localhost:8000",

	// Legacy: Replicate API (deprecated - kept for reference)
	replicateApiToken: process.env.REPLICATE_API_TOKEN,
	replicateModel: process.env.REPLICATE_MODEL || "stability-ai/sdxl",
};

/**
 * Check if Appwrite configuration is complete
 */
export const isAppwriteConfigured = (): boolean => {
	return !!(
		appwriteConfig.endpointUrl &&
		appwriteConfig.projectId &&
		appwriteConfig.secretKey
	);
};

function looksLikeCiPlaceholder(value: string | undefined): boolean {
	if (!value) return true;
	return (
		value === "test-project-id" ||
		value === "test-api-key-for-ci" ||
		value.startsWith("test-")
	);
}

/**
 * Check if using test/CI Appwrite configuration values
 */
export const isTestAppwriteConfig = (): boolean => {
	if (!(process.env.CI || process.env.NODE_ENV === "test")) {
		return false;
	}

	return (
		looksLikeCiPlaceholder(appwriteConfig.projectId) ||
		looksLikeCiPlaceholder(appwriteConfig.secretKey)
	);
};

/** Safe diagnostics when CI is stuck on placeholder Appwrite secrets (no secret values). */
export const describeTestAppwriteConfig = (): string => {
	const project = appwriteConfig.projectId || "";
	const key = appwriteConfig.secretKey || "";
	return [
		`projectLen=${project.length}`,
		`projectPrefix=${project.slice(0, 12) || "(empty)"}`,
		`projectIsPlaceholder=${looksLikeCiPlaceholder(project)}`,
		`keyLen=${key.length}`,
		`keyPrefix=${key.slice(0, 12) || "(empty)"}`,
		`keyIsPlaceholder=${looksLikeCiPlaceholder(key)}`,
		`endpoint=${appwriteConfig.endpointUrl || "(empty)"}`,
	].join(" ");
};
